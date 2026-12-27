'use strict';

module.exports = function (RED) {
	const os = require('node:os');
	const path = require('node:path');
	const { JsonFileStore, safeFileId } = require('../lib/store');
	const { SeenTracker, parseDay, daysAgo } = require('../lib/normalize');
	const { FintsError } = require('../lib/errors');
	const { stillConfigured } = require('../lib/red');

	function clock() {
		return new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
	}

	function shorten(text, max = 60) {
		const value = String(text || 'Fehler');
		return value.length > max ? `${value.slice(0, max - 1)}…` : value;
	}

	function isSet(value) {
		return value !== undefined && value !== null && String(value).trim() !== '';
	}

	/**
	 * Das Konto aus msg.account: IBAN oder Kontonummer als Text, die Kontonummer als Zahl oder ein Konto, wie der
	 * Node es selbst ausgibt (msg.account, Kontenliste). Führende Nullen darf die Kontonummer weglassen.
	 * @returns {string} leer, wenn die Nachricht kein Konto nennt
	 */
	function accountSelector(value) {
		if (!isSet(value)) {
			return '';
		}
		if (typeof value === 'string') {
			return value.trim();
		}
		if (Number.isSafeInteger(value) && value > 0) {
			return String(value);
		}
		const named = typeof value === 'object' && !Array.isArray(value) ? [value.key, value.iban, value.accountNumber].find(isSet) : undefined;
		if (typeof named === 'string' || Number.isSafeInteger(named)) {
			return String(named).trim();
		}
		// Nicht übergehen: Dann liefe der Abruf über das eingestellte oder über alle Konten.
		throw new FintsError(
			'CONFIG',
			'msg.account nennt kein Konto. Erwartet wird die IBAN oder Kontonummer als Text oder ein Konto aus der Kontenliste dieses Nodes',
		);
	}

	/**
	 * Die TAN aus msg.tan, oder warum sie sich nicht einreichen lässt. Eine falsche TAN zählt bei der Bank als
	 * Fehlversuch; was offensichtlich keine ist, geht deshalb nicht hinaus.
	 * @returns {{tan?: string, problem?: string}}
	 */
	function readTan(value) {
		if (!isSet(value)) {
			return { problem: 'msg.tan ist leer' };
		}
		if (typeof value === 'string') {
			return { tan: value.trim() };
		}
		if (!Number.isSafeInteger(value) || value < 0) {
			return { problem: 'msg.tan ist keine TAN; erwartet wird sie als Text' };
		}
		const tan = String(value);
		// TANs haben mindestens sechs Stellen. Mit weniger war sie als Text „012345“ und hat als Zahl die Null verloren.
		return tan.length < 6 ? { problem: 'msg.tan ist eine Zahl mit weniger als sechs Stellen; führende Nullen gehen dabei verloren. Bitte die TAN als Text senden' } : { tan };
	}

	function FintsRequestNode(n) {
		RED.nodes.createNode(this, n);
		const node = this;

		node.bank = RED.nodes.getNode(n.bank);
		node.operation = ['transactions', 'balance', 'accounts'].includes(n.operation) ? n.operation : 'transactions';
		node.account = String(n.account || '').trim();
		const days = Number(n.days);
		node.days = isSet(n.days) && Number.isFinite(days) && days >= 0 ? Math.floor(days) : 30;
		node.onlyNew = !!n.onlyNew;
		node.skipFirst = !!n.skipFirst;
		node.output = n.output === 'single' ? 'single' : 'array';
		node.sendEmpty = !!n.sendEmpty;

		const stateDir =
			(node.bank && node.bank.stateDir) || path.join(RED.settings.userDir || path.join(os.homedir(), '.node-red'), 'fints');
		const seenStore = new JsonFileStore(path.join(stateDir, `seen-${safeFileId(node.id)}.json`));
		const seen = new SeenTracker(seenStore);
		const abort = new AbortController();
		let busy = false;
		let pendingTan = null;

		/** Neue Nachricht auf Basis der Eingangsnachricht, damit eigene Eigenschaften des Flows erhalten bleiben. */
		function derive(msg, properties) {
			const out = RED.util.cloneMessage(msg);
			out._msgid = RED.util.generateId();
			// Steuerangaben gehören nicht ins Ergebnis – und auch kein fintsError eines früheren Fehlers, den die
			// Eingangsnachricht noch trägt, wenn ein Catch-Node den Abruf wiederholt.
			for (const key of ['tan', 'resetAuthBlock', 'resync', 'fintsError']) {
				delete out[key];
			}
			if (node.operation === 'transactions') {
				// Der Zeitraum steht in msg.range. Als msg.to bliebe er für Mail-Nodes der Empfänger. Bei den anderen
				// Abrufen sind from und to keine Angaben für diesen Node und bleiben, was sie sind.
				delete out.from;
				delete out.to;
			}
			for (const [key, value] of Object.entries(properties)) {
				if (value === undefined) {
					delete out[key];
				} else {
					out[key] = value;
				}
			}
			return out;
		}

		function cancelPendingTan(error) {
			if (pendingTan) {
				const pending = pendingTan;
				pendingTan = null;
				clearTimeout(pending.timer);
				pending.reject(error);
			}
		}

		function resolveRange(msg) {
			const from = isSet(msg.from) ? parseDay(msg.from, 'msg.from') : daysAgo(node.days);
			const to = isSet(msg.to) ? parseDay(msg.to, 'msg.to') : undefined;
			if (to && to < from) {
				throw new FintsError('CONFIG', `msg.to (${to}) liegt vor msg.from (${from})`);
			}
			return to ? { from, to } : { from };
		}

		async function run(msg, send) {
			const session = node.bank.session;
			const emitStatus = (event) => send([null, derive(msg, { topic: 'fints/status', payload: event })]);
			const ctx = {
				signal: abort.signal,
				notify(event) {
					// Anmeldung oder Auftrag: Der Text der Bank und ihre App sagen das nicht immer.
					const reason = { login: ' für die Anmeldung', order: ' für den Auftrag' }[event.step] || '';
					if (event.state === 'approval-required') {
						node.status({ fill: 'yellow', shape: 'ring', text: `Freigabe in der Banking-App nötig${reason}` });
					} else if (event.state === 'tan-required') {
						node.status({ fill: 'yellow', shape: 'ring', text: `TAN nötig${reason} (msg.tan senden)` });
					} else if (event.state === 'approved') {
						node.status({ fill: 'blue', shape: 'dot', text: 'freigegeben, rufe ab …' });
					} else if (event.state === 'synchronizing') {
						node.status({ fill: 'blue', shape: 'dot', text: 'erste Anmeldung …' });
					}
					emitStatus(event);
				},
				waitForTan(timeoutMs) {
					return new Promise((resolve, reject) => {
						const timer = setTimeout(() => {
							pendingTan = null;
							reject(new FintsError('TAN_TIMEOUT', 'Es wurde nicht rechtzeitig eine TAN geliefert'));
						}, timeoutMs);
						pendingTan = { resolve, reject, timer };
					});
				},
			};

			// Validieren, bevor die Bank kontaktiert wird.
			const range = node.operation === 'transactions' ? resolveRange(msg) : null;
			const selector = node.operation === 'accounts' ? '' : accountSelector(msg.account) || node.account;
			if (range && node.onlyNew) {
				// Auch das vor dem Kontakt zur Bank: Mit einer unlesbaren Liste gälten alle Buchungen wieder als
				// neu, oder sie würden mit „beim ersten Abruf nur merken“ verschluckt. Und wer in der App
				// freigeben muss, soll das nicht für einen Abruf tun, der dann doch scheitert.
				try {
					seen.verify();
				} catch (err) {
					throw new FintsError(
						'STORAGE',
						`Die Liste der bereits ausgegebenen Buchungen lässt sich nicht lesen (${err && err.message ? err.message : err}). ` +
							'Deshalb wird nichts abgerufen: Buchungen würden sonst doppelt ausgegeben oder verschluckt.',
						{ cause: err },
					);
				}
			}

			const info = await session.accounts(ctx, { resync: msg.resync === true });

			if (node.operation === 'accounts') {
				send([
					derive(msg, {
						topic: 'fints/accounts',
						payload: info.accounts,
						bank: info.bank,
						tanMethods: info.tanMethods,
						bankMessages: info.bankMessages,
					}),
					null,
				]);
				emitStatus({ state: 'done', operation: 'accounts', accounts: info.accounts.length });
				return `${info.accounts.length} ${info.accounts.length === 1 ? 'Konto' : 'Konten'}`;
			}

			const capability = node.operation === 'balance' ? 'canBalance' : 'canStatements';
			const targets = selector ? [selector] : info.accounts.filter((a) => a[capability]).map((a) => a.key);
			if (targets.length === 0) {
				throw new FintsError('ACCOUNT', 'Kein Konto dieses Bankzugangs unterstützt diesen Abruf');
			}
			const what = node.operation === 'balance' ? 'rufe Kontostand ab' : 'rufe Umsätze ab';
			ctx.progress = (finished) =>
				node.status({
					fill: 'blue',
					shape: 'dot',
					text: targets.length > 1 ? `${what} (${finished + 1}/${targets.length}) …` : `${what} …`,
				});
			ctx.progress(0);

			// Alle Konten in einer Anmeldung. Ausgegeben wird danach, auch wenn ein späteres Konto gescheitert ist:
			// Was die Bank bis dahin geliefert hat, kommt vor dem Fehler.
			if (node.operation === 'balance') {
				const summary = [];
				const { results, error } = await session.balancesOf(targets, ctx);
				for (const result of results) {
					send([
						derive(msg, {
							topic: result.account.iban || result.account.key,
							payload: { iban: result.account.iban, ...result.balance },
							account: result.account,
						}),
						null,
					]);
					summary.push({ account: result.account.key, ...result.balance });
				}
				if (error) {
					throw error;
				}
				emitStatus({ state: 'done', operation: 'balance', accounts: summary });
				return summary.length === 1
					? `${summary[0].amount.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${summary[0].currency || ''}`.trim()
					: `${summary.length} Kontostände`;
			}

			const summary = [];
			let sent = 0;
			const { results, error } = await session.statementsOf(targets, range.from, range.to, ctx);
			for (const result of results) {
				let list = result.transactions;
				let commit = null;
				if (node.onlyNew) {
					const check = seen.check(result.account.key, list, { skipFirst: node.skipFirst, from: range.from });
					list = check.fresh;
					commit = check.commit;
				}
				const common = {
					topic: result.account.iban || result.account.key,
					account: result.account,
					balance: result.balance,
					range,
				};
				if (node.output === 'single') {
					for (const transaction of list) {
						send([derive(msg, { ...common, payload: transaction }), null]);
					}
				} else if (list.length > 0 || node.sendEmpty) {
					send([derive(msg, { ...common, payload: list, count: list.length }), null]);
				}
				// Erst nach dem Senden merken: Bei einem Absturz dazwischen kommt eine Buchung lieber doppelt als gar nicht.
				if (commit) {
					commit();
				}
				summary.push({ account: result.account.key, fetched: result.transactions.length, sent: list.length });
				sent += list.length;
			}
			if (error) {
				throw error;
			}
			emitStatus({ state: 'done', operation: 'transactions', ...range, accounts: summary });
			if (node.onlyNew) {
				return `${sent} neu`;
			}
			return `${sent} ${sent === 1 ? 'Buchung' : 'Buchungen'}`;
		}

		node.on('input', function (msg, send, done) {
			send = send || function () { node.send.apply(node, arguments); };
			done = done || function (err) { if (err) { node.error(err, msg); } };

			// Antwort auf eine TAN-Anforderung (nur bei TAN-Verfahren ohne App-Freigabe). Auch mit einer leeren TAN ist
			// die Nachricht kein Auslöser: Sonst meldete sich der Node bei der Bank an, nur weil ein Feld leer blieb.
			if (msg.tan !== undefined) {
				const { tan, problem } = readTan(msg.tan);
				if (!pendingTan) {
					node.warn('TAN erhalten, aber es wartet kein Auftrag auf eine TAN');
				} else if (problem) {
					node.warn(`${problem}. An die Bank ging nichts; der Auftrag wartet weiter auf die TAN`);
				} else {
					const pending = pendingTan;
					pendingTan = null;
					clearTimeout(pending.timer);
					pending.resolve(tan);
				}
				done();
				return;
			}

			if (!node.bank || !node.bank.session) {
				node.status({ fill: 'red', shape: 'ring', text: 'kein Bankzugang' });
				msg.fintsError = { code: 'CONFIG' };
				done(new FintsError('CONFIG', 'Kein Bankzugang ausgewählt'));
				return;
			}

			// Hebt nur die Anmeldesperre auf; der nächste normale Auslöser ruft wieder ab.
			if (msg.resetAuthBlock === true) {
				try {
					node.bank.session.resetAuthBlock();
					node.status({ fill: 'grey', shape: 'dot', text: `Anmeldesperre aufgehoben · ${clock()}` });
					done();
				} catch (err) {
					// Lässt sich das Aufheben nicht speichern, bleibt die Sperre bestehen (Code STORAGE).
					node.status({ fill: 'red', shape: 'ring', text: shorten(err && err.message) });
					msg.fintsError = { code: err instanceof FintsError ? err.code : 'ERROR' };
					done(err instanceof Error ? err : new Error(String(err)));
				}
				return;
			}

			if (busy) {
				node.warn('Es läuft bereits ein Abruf – diese Nachricht wurde verworfen');
				done();
				return;
			}
			busy = true;
			node.status({ fill: 'blue', shape: 'dot', text: 'verbinde …' });

			run(msg, send)
				.then(
					(summary) => {
						node.status({ fill: 'green', shape: 'dot', text: `${summary} · ${clock()}` });
						done();
					},
					(err) => {
						if (err && err.code === 'ABORTED') {
							done(); // Node wurde gestoppt oder neu deployt
							return;
						}
						node.status({ fill: 'red', shape: 'ring', text: shorten(err && err.message) });
						// Nur die eigenen Codes: Ein Fehler des Dateisystems brächte sonst etwa „EACCES“ mit.
						msg.fintsError = { code: err instanceof FintsError ? err.code : 'ERROR' };
						if (err && err.bankAnswers) {
							msg.fintsError.bankAnswers = err.bankAnswers;
						}
						done(err instanceof Error ? err : new Error(String(err)));
					},
				)
				.finally(() => {
					busy = false;
					cancelPendingTan(new FintsError('ABORTED', 'Abruf beendet'));
				});
		});

		node.on('close', function (removed, done) {
			abort.abort();
			cancelPendingTan(new FintsError('ABORTED', 'Abruf abgebrochen'));
			// Nur wenn der Node wirklich gelöscht wurde. Node-RED meldet removed auch beim Deaktivieren; dann
			// muss die Liste bleiben, sonst gälten nach dem Wiedereinschalten alle Buchungen wieder als neu.
			if (removed && !stillConfigured(RED, node)) {
				try {
					seenStore.remove();
				} catch (err) {
					node.warn(`Liste der gesehenen Buchungen konnte nicht gelöscht werden: ${err.message}`);
				}
			}
			node.status({});
			done();
		});
	}

	RED.nodes.registerType('fints-request', FintsRequestNode);
};
