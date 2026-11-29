'use strict';

const crypto = require('node:crypto');
const { FintsError, BankError } = require('./errors');
const { withRedactedConsole } = require('./redact');
const { clean, toDateString, dayToDate, normalizeTransactions, lastBalance } = require('./normalize');

const STATE_VERSION = 1;

// Rückmeldecodes, die auf falsche Zugangsdaten oder einen gesperrten Zugang hindeuten.
const AUTH_CODES = new Set([3938, 9340, 9910, 9930, 9931, 9942]);
// Nach so vielen abgelehnten Anmeldungen in Folge ist Schluss, bis der Nutzer die Sperre aufhebt.
// Banken sperren den Zugang üblicherweise nach dem dritten Fehlversuch.
const MAX_AUTH_FAILURES = 2;

// Wartezeiten für die App-Freigabe, falls die Bank keine vorgibt.
const FIRST_WAIT_SECONDS = 5;
const NEXT_WAIT_SECONDS = 3;

const LABELS = {
	sync: 'Anmeldung/Synchronisation',
	statements: 'Umsatzabruf',
	balance: 'Saldenabruf',
};

function abortError() {
	return new FintsError('ABORTED', 'Abruf abgebrochen');
}

function listen(signals, onAbort) {
	const active = (signals || []).filter(Boolean);
	for (const signal of active) {
		signal.addEventListener('abort', onAbort, { once: true });
	}
	return () => {
		for (const signal of active) {
			signal.removeEventListener('abort', onAbort);
		}
	};
}

function isAborted(signals) {
	return (signals || []).some((signal) => signal && signal.aborted);
}

function sleep(ms, signals) {
	return new Promise((resolve, reject) => {
		if (isAborted(signals)) {
			reject(abortError());
			return;
		}
		let stopListening = () => {};
		const timer = setTimeout(() => {
			stopListening();
			resolve();
		}, ms);
		stopListening = listen(signals, () => {
			clearTimeout(timer);
			stopListening();
			reject(abortError());
		});
	});
}

/** Wartet auf promise, gibt aber bei Zeitüberschreitung oder Abbruch vorher auf. */
function race(promise, ms, signals, timeoutMessage) {
	return new Promise((resolve, reject) => {
		if (isAborted(signals)) {
			promise.catch(() => {});
			reject(abortError());
			return;
		}
		let stopListening = () => {};
		const finish = (fn, value) => {
			clearTimeout(timer);
			stopListening();
			fn(value);
		};
		const timer = setTimeout(() => finish(reject, new FintsError('TIMEOUT', timeoutMessage)), ms);
		stopListening = listen(signals, () => finish(reject, abortError()));
		promise.then(
			(value) => finish(resolve, value),
			(err) => finish(reject, err),
		);
	});
}

function accountKey(account) {
	if (account.iban) {
		return account.iban;
	}
	return account.subAccountId ? `${account.accountNumber}/${account.subAccountId}` : String(account.accountNumber);
}

function describeMethods(methods) {
	if (!methods || methods.length === 0) {
		return 'keine';
	}
	return methods.map((m) => `${m.id} „${m.name}“${m.isDecoupled ? ' (App-Freigabe)' : ''}`).join(', ');
}

function safe(fn) {
	try {
		return !!fn();
	} catch (_err) {
		return false;
	}
}

/**
 * Eine Verbindung zu genau einem Bankzugang (BLZ + Benutzerkennung).
 *
 * Kümmert sich um alles, was über einen einzelnen Aufruf hinaus Bestand haben muss:
 * die einmalige Synchronisation (Bankparameter, Konten, System-ID) samt dauerhafter Ablage,
 * die Wahl des TAN-Verfahrens, das Warten auf die Freigabe in der Banking-App und den
 * Schutz davor, den Zugang durch wiederholte Anmeldungen mit falscher PIN zu sperren.
 * Alle Aufrufe laufen nacheinander, nie gleichzeitig.
 */
class BankSession {
	/**
	 * @param {object} options
	 * @param {object} options.settings blz, url, productId, productVersion, userId, pin, customerId,
	 *   tanMethodId, tanMediaName, approvalTimeout (s), requestTimeout (s), debug
	 * @param {{load: Function, save: Function, remove: Function}} options.store
	 * @param {() => Promise<object>} options.loadLib liefert das Modul lib-fints
	 * @param {(level: string, text: string) => void} [options.log]
	 * @param {(ms: number, signals: AbortSignal[]) => Promise<void>} [options.sleep] für Tests
	 */
	constructor(options) {
		this.settings = {
			productVersion: '1.0',
			approvalTimeout: 300,
			requestTimeout: 60,
			...options.settings,
		};
		this.store = options.store;
		this.loadLib = options.loadLib;
		this.log = options.log || (() => {});
		this._sleep = options.sleep || sleep;
		this._queue = Promise.resolve();
		this._abort = new AbortController();
		this._blocked = null;
		this._state = null;
		this._savedJson = null;
		this._client = null;
		this._forgotten = false;
	}

	// ---------------------------------------------------------------- öffentliche Aufrufe

	/** Bank, Konten und TAN-Verfahren. Mit resync werden die gespeicherten Bankdaten verworfen. */
	accounts(ctx, options = {}) {
		return this._exclusive(async () => {
			if (options.resync) {
				this._forgetBankData();
			}
			const client = await this._ensureClient(this._ctx(ctx));
			return this._describe(client);
		});
	}

	/**
	 * Buchungen eines Kontos.
	 * @param {string} selector IBAN, Kontonummer oder der key aus accounts()
	 * @param {string} [fromDay] erster Tag als YYYY-MM-DD
	 * @param {string} [toDay] letzter Tag als YYYY-MM-DD
	 */
	statements(selector, fromDay, toDay, ctx) {
		return this._exclusive(async () => {
			const context = this._ctx(ctx);
			const client = await this._ensureClient(context);
			const account = this._resolveAccount(client, selector);
			if (!safe(() => client.canGetAccountStatements(account))) {
				throw new FintsError('ACCOUNT', `Für das Konto ${accountKey(account)} bietet die Bank keinen Umsatzabruf an`);
			}
			const from = fromDay ? dayToDate(fromDay) : undefined;
			const to = toDay ? dayToDate(toDay) : undefined;
			const response = await this._call(
				context,
				client,
				'statements',
				() => client.getAccountStatements(account, from, to),
				(reference, tan) => client.getAccountStatementsWithTan(reference, tan),
			);
			if (!Array.isArray(response.statements)) {
				throw new BankError(LABELS.statements, response.bankAnswers);
			}
			const publicAccount = this._publicAccount(client, account);
			return {
				account: publicAccount,
				transactions: normalizeTransactions(response.statements, publicAccount),
				balance: lastBalance(response.statements),
			};
		});
	}

	/** Aktueller Kontostand eines Kontos. */
	balance(selector, ctx) {
		return this._exclusive(async () => {
			const context = this._ctx(ctx);
			const client = await this._ensureClient(context);
			const account = this._resolveAccount(client, selector);
			if (!safe(() => client.canGetAccountBalance(account))) {
				throw new FintsError('ACCOUNT', `Für das Konto ${accountKey(account)} bietet die Bank keinen Saldenabruf an`);
			}
			const response = await this._call(
				context,
				client,
				'balance',
				() => client.getAccountBalance(account),
				(reference, tan) => client.getAccountBalanceWithTan(reference, tan),
			);
			if (!response.balance) {
				throw new BankError(LABELS.balance, response.bankAnswers);
			}
			const b = response.balance;
			return {
				account: this._publicAccount(client, account),
				balance: clean({
					amount: b.balance,
					currency: b.currency,
					date: toDateString(b.date),
					pending: b.notedBalance,
					creditLimit: b.creditLimit,
					available: b.availableAmount,
				}),
			};
		});
	}

	/** Hebt die Anmeldesperre auf (nach korrigierten Zugangsdaten). */
	resetAuthBlock() {
		this._blocked = null;
		const state = this._loadState();
		if (state.authFailures) {
			state.authFailures = 0;
			this._saveState();
		}
	}

	/** Bricht wartende Aufrufe ab; die Sitzung ist danach nicht mehr verwendbar. */
	close() {
		this._abort.abort();
	}

	/** Löscht die gespeicherten Bankdaten (wenn der Konfigurationsknoten gelöscht wird). */
	forget() {
		this._forgotten = true;
		this.store.remove();
		this._state = null;
		this._client = null;
	}

	// ---------------------------------------------------------------- Ablauf

	_ctx(ctx) {
		const given = ctx || {};
		return {
			notify: typeof given.notify === 'function' ? given.notify : () => {},
			waitForTan: typeof given.waitForTan === 'function' ? given.waitForTan : null,
			signal: given.signal,
		};
	}

	_exclusive(fn) {
		const run = this._queue.then(fn, fn);
		this._queue = run.catch(() => {});
		return run;
	}

	_checkSettings() {
		const s = this.settings;
		const missing = [];
		if (!s.productId) missing.push('Produkt-ID (FinTS-Registrierungsnummer)');
		if (!/^\d{8}$/.test(String(s.blz || ''))) missing.push('Bankleitzahl (8 Ziffern)');
		if (!/^https:\/\/\S+$/i.test(String(s.url || ''))) missing.push('FinTS-URL (https://…)');
		if (!s.userId) missing.push('Benutzerkennung');
		if (!s.pin) missing.push('PIN');
		if (missing.length > 0) {
			throw new FintsError('CONFIG', `Im Bankzugang fehlt oder ist ungültig: ${missing.join(', ')}`);
		}
	}

	_owner(salt) {
		const s = this.settings;
		const userHash = crypto.createHash('sha256').update(`${salt}\0${s.userId}`).digest('hex');
		return { blz: String(s.blz), url: String(s.url), userHash };
	}

	_loadState() {
		if (this._state) {
			return this._state;
		}
		let state = this.store.load();
		let usable = !!state && state.version === STATE_VERSION && typeof state.salt === 'string' && !!state.owner;
		if (usable) {
			const owner = this._owner(state.salt);
			usable =
				state.owner.blz === owner.blz && state.owner.url === owner.url && state.owner.userHash === owner.userHash;
		}
		if (!usable) {
			// Kein Stand oder ein Stand für einen anderen Zugang: von vorn beginnen.
			const salt = crypto.randomBytes(16).toString('hex');
			state = { version: STATE_VERSION, salt, owner: this._owner(salt), authFailures: 0 };
		}
		this._state = state;
		return state;
	}

	_saveState() {
		if (this._forgotten || !this._state) {
			return; // der Konfigurationsknoten wurde gelöscht, nichts mehr ablegen
		}
		const json = JSON.stringify(this._state);
		this.store.save(this._state);
		this._savedJson = json;
	}

	_saveStateIfChanged() {
		if (this._state && JSON.stringify(this._state) !== this._savedJson) {
			this._saveState();
		}
	}

	_forgetBankData() {
		const state = this._loadState();
		delete state.bankingInformation;
		delete state.tanMethodId;
		delete state.tanMediaName;
		delete state.syncedAt;
		this._client = null;
		this._saveState();
	}

	_checkBlocked(state) {
		if (this._blocked) {
			throw new FintsError(
				'AUTH_BLOCKED',
				`Keine weitere Anmeldung, damit die Bank den Zugang nicht sperrt. Letzter Fehler: ${this._blocked} ` +
					'– Zugangsdaten prüfen und den Bankzugang neu deployen, oder dem Node eine Nachricht mit msg.reset = true schicken.',
			);
		}
		if ((state.authFailures || 0) >= MAX_AUTH_FAILURES) {
			throw new FintsError(
				'AUTH_BLOCKED',
				`Die Bank hat ${state.authFailures} Anmeldungen in Folge abgelehnt. Damit der Zugang nicht gesperrt wird, ` +
					'gibt es keinen weiteren Versuch. Zugangsdaten prüfen (am besten einmal im Online-Banking der Bank anmelden) ' +
					'und danach dem Node eine Nachricht mit msg.reset = true schicken.',
			);
		}
	}

	async _ensureClient(ctx) {
		this._checkSettings();
		const state = this._loadState();
		this._checkBlocked(state);
		if (this._client) {
			return this._client;
		}
		const lib = await this.loadLib();
		const s = this.settings;
		const info = state.bankingInformation;
		const accounts = info && info.upd && info.upd.bankAccounts;
		if (info && info.bpd && Array.isArray(accounts) && accounts.length > 0 && state.tanMethodId) {
			const available = (info.bpd.supportedTanMethods || []).filter((m) =>
				(info.bpd.availableTanMethodIds || []).includes(m.id),
			);
			const methodId = s.tanMethodId || state.tanMethodId;
			const method = available.find((m) => m.id === methodId);
			if (!method) {
				throw new FintsError(
					'CONFIG',
					`Das TAN-Verfahren ${methodId} bietet die Bank für diesen Zugang nicht an. Verfügbar: ${describeMethods(available)}`,
				);
			}
			const mediaName = this._chooseTanMedia(method, s.tanMediaName || state.tanMediaName);
			const config = lib.FinTSConfig.fromBankingInformation(
				s.productId,
				s.productVersion,
				info,
				s.userId,
				s.pin,
				method.id,
				mediaName || undefined,
				s.customerId || undefined,
			);
			config.debugEnabled = !!s.debug;
			this._client = new lib.FinTSClient(config);
			this._savedJson = JSON.stringify(state);
			return this._client;
		}
		return this._initialSync(lib, state, ctx);
	}

	/**
	 * Erste Anmeldung: Die Bank nennt zuerst nur ihre Parameter und die erlaubten TAN-Verfahren.
	 * Erst die zweite Anmeldung mit gewähltem Verfahren liefert die Konten – und verlangt in der
	 * Regel eine Freigabe in der App.
	 */
	async _initialSync(lib, state, ctx) {
		const s = this.settings;
		ctx.notify({ state: 'synchronizing' });
		const config = lib.FinTSConfig.forFirstTimeUse(
			s.productId,
			s.productVersion,
			s.url,
			String(s.blz),
			s.userId,
			s.pin,
			s.customerId || undefined,
		);
		config.debugEnabled = !!s.debug;
		const client = new lib.FinTSClient(config);
		const synchronize = () => client.synchronize();
		const resume = (reference, tan) => client.synchronizeWithTan(reference, tan);

		await this._call(ctx, client, 'sync', synchronize, resume);
		const method = this._chooseTanMethod(config.availableTanMethods, s.tanMethodId);
		client.selectTanMethod(method.id);
		await this._call(ctx, client, 'sync', synchronize, resume);

		const mediaName = this._chooseTanMedia(config.selectedTanMethod || method, s.tanMediaName);
		if (mediaName) {
			client.selectTanMedia(mediaName);
		}
		const info = config.bankingInformation;
		if (!info.upd || !Array.isArray(info.upd.bankAccounts) || info.upd.bankAccounts.length === 0) {
			throw new FintsError('BANK', 'Die Bank hat nach der Anmeldung keine Konten gemeldet');
		}
		state.bankingInformation = info;
		state.tanMethodId = method.id;
		state.tanMediaName = mediaName || null;
		state.syncedAt = new Date().toISOString();
		this._saveState();
		this._client = client;
		this.log('log', `FinTS: mit ${info.bpd ? info.bpd.bankName : s.blz} synchronisiert, ${info.upd.bankAccounts.length} Konto/Konten`);
		return client;
	}

	_chooseTanMethod(methods, configuredId) {
		const available = methods || [];
		if (configuredId) {
			const method = available.find((m) => m.id === configuredId);
			if (!method) {
				throw new FintsError(
					'CONFIG',
					`Das eingestellte TAN-Verfahren ${configuredId} bietet die Bank für diesen Zugang nicht an. Verfügbar: ${describeMethods(available)}`,
				);
			}
			return method;
		}
		if (available.length === 0) {
			throw new FintsError('BANK', 'Die Bank hat für diesen Zugang kein TAN-Verfahren gemeldet');
		}
		if (available.length === 1) {
			return available[0];
		}
		const decoupled = available.filter((m) => m.isDecoupled);
		if (decoupled.length === 1) {
			return decoupled[0];
		}
		throw new FintsError(
			'CONFIG',
			`Die Bank bietet mehrere TAN-Verfahren an. Bitte die Nummer des gewünschten Verfahrens im Bankzugang eintragen: ${describeMethods(available)}`,
		);
	}

	_chooseTanMedia(method, configuredName) {
		const media = (method && method.activeTanMedia) || [];
		const requirement = method ? method.tanMediaRequirement || 0 : 0;
		if (requirement === 0) {
			return null; // Bank erlaubt für dieses Verfahren keine Angabe eines TAN-Mediums
		}
		if (configuredName) {
			if (media.length > 0 && !media.includes(configuredName)) {
				throw new FintsError(
					'CONFIG',
					`Das TAN-Medium „${configuredName}“ kennt die Bank nicht. Verfügbar: ${media.join(', ')}`,
				);
			}
			return media.length > 0 ? configuredName : null;
		}
		if (media.length === 1) {
			return media[0];
		}
		if (media.length > 1 && requirement === 2) {
			throw new FintsError(
				'CONFIG',
				`Die Bank verlangt die Angabe eines TAN-Mediums. Bitte eines im Bankzugang eintragen: ${media.join(', ')}`,
			);
		}
		return null;
	}

	/** Ein Auftrag an die Bank samt Freigabe, Erfolgsprüfung und Ablage geänderter Bankdaten. */
	async _call(ctx, client, operation, start, resume) {
		const state = this._loadState();
		let response;
		let challenged = false;
		try {
			response = await this._bankCall(start, ctx);
			({ response, challenged } = await this._awaitApproval(ctx, client, operation, response, resume));
		} catch (err) {
			if (err instanceof FintsError) {
				throw err;
			}
			// Netzwerkfehler oder ein Protokollproblem, das lib-fints als einfachen Error meldet
			const cause = err && err.cause && (err.cause.code || err.cause.message);
			throw new FintsError(
				'REQUEST',
				`${LABELS[operation]} fehlgeschlagen: ${err && err.message ? err.message : err}${cause ? ` (${cause})` : ''}`,
				{ cause: err },
			);
		} finally {
			if (this._client === client) {
				state.bankingInformation = client.config.bankingInformation;
				this._saveStateIfChanged();
			}
		}
		if (!response.success) {
			const error = new BankError(LABELS[operation], response.bankAnswers);
			if (this._looksLikeAuthFailure(response, client, challenged)) {
				this._registerAuthFailure(state, error);
			}
			throw error;
		}
		if (state.authFailures) {
			state.authFailures = 0;
			this._saveState();
		}
		return response;
	}

	_bankCall(fn, ctx) {
		const s = this.settings;
		const run = s.debug ? withRedactedConsole([s.pin], fn) : Promise.resolve().then(fn);
		return race(
			run,
			Math.max(1, Number(s.requestTimeout) || 60) * 1000,
			[this._abort.signal, ctx.signal],
			`Die Bank hat nicht innerhalb von ${s.requestTimeout} Sekunden geantwortet`,
		);
	}

	/**
	 * Wiederholt, solange die Bank eine Freigabe verlangt.
	 * App-Freigabe (entkoppelt): Status in den von der Bank genannten Abständen abfragen.
	 * Klassische TAN: auf die Eingabe warten und einreichen.
	 */
	async _awaitApproval(ctx, client, operation, firstResponse, resume) {
		let response = firstResponse;
		let challenged = false;
		let lastReference = null;
		let polls = 0;
		let waitedMs = 0;
		const timeoutMs = Math.max(10, Number(this.settings.approvalTimeout) || 300) * 1000;

		while (response.success && response.requiresTan) {
			challenged = true;
			const method = client.config.selectedTanMethod;
			const reference = response.tanReference;
			if (!reference) {
				throw new FintsError('BANK', 'Die Bank verlangt eine Freigabe, hat aber keine Auftragsreferenz geliefert');
			}
			const event = clean({
				operation,
				challenge: response.tanChallenge,
				tanMethod: method ? { id: method.id, name: method.name } : undefined,
				tanMedia: response.tanMediaName,
				timeoutSeconds: timeoutMs / 1000,
			});

			if (method && method.isDecoupled) {
				const d = method.decoupled || {};
				let waitSeconds;
				if (reference !== lastReference) {
					lastReference = reference;
					polls = 0;
					waitedMs = 0;
					ctx.notify({ state: 'approval-required', ...event });
					waitSeconds = d.waitingSecondsBeforeFirstStatusRequest > 0 ? d.waitingSecondsBeforeFirstStatusRequest : FIRST_WAIT_SECONDS;
				} else {
					waitSeconds = d.waitingSecondsBetweenStatusRequests > 0 ? d.waitingSecondsBetweenStatusRequests : NEXT_WAIT_SECONDS;
				}
				const outOfRequests = d.maxStatusRequests > 0 && polls >= d.maxStatusRequests;
				if (outOfRequests || waitedMs + waitSeconds * 1000 > timeoutMs) {
					throw new FintsError(
						'APPROVAL_TIMEOUT',
						`Der Auftrag wurde nicht rechtzeitig in der Banking-App freigegeben (${LABELS[operation]})`,
					);
				}
				await this._sleep(waitSeconds * 1000, [this._abort.signal, ctx.signal]);
				waitedMs += waitSeconds * 1000;
				polls += 1;
				response = await this._bankCall(() => resume(reference), ctx);
			} else {
				if (!ctx.waitForTan) {
					throw new FintsError('CONFIG', 'Die Bank verlangt eine TAN, eine Eingabe ist hier aber nicht möglich');
				}
				ctx.notify(
					clean({
						state: 'tan-required',
						...event,
						hhduc: response.tanChallengeHhdUc,
						photo: response.tanPhoto
							? { mimeType: response.tanPhoto.mimeType, data: Buffer.from(response.tanPhoto.image) }
							: undefined,
					}),
				);
				const tan = await ctx.waitForTan(timeoutMs);
				response = await this._bankCall(() => resume(reference, String(tan)), ctx);
			}
		}
		if (challenged && response.success) {
			ctx.notify({ state: 'approved', operation });
		}
		return { response, challenged };
	}

	_looksLikeAuthFailure(response, client, challenged) {
		const codes = (response.bankAnswers || []).map((a) => a.code);
		if (codes.some((code) => AUTH_CODES.has(code))) {
			return true;
		}
		if (challenged) {
			return false; // die Bank hatte die PIN bereits akzeptiert, sonst gäbe es keine Freigabe-Anfrage
		}
		// Schlägt schon die Anmeldung fehl, kann es an der PIN liegen – vorsichtshalber so behandeln.
		const dialog = client.currentDialog;
		const initFailed = dialog ? dialog.isInitialized === false : false;
		return initFailed && codes.some((code) => code >= 9000);
	}

	_registerAuthFailure(state, error) {
		this._blocked = error.message;
		state.authFailures = (state.authFailures || 0) + 1;
		this._saveState();
		error.authFailure = true;
		this.log('warn', `FinTS: Anmeldung von der Bank abgelehnt – weitere Versuche sind gesperrt. ${error.message}`);
	}

	// ---------------------------------------------------------------- Konten

	_resolveAccount(client, selector) {
		const info = client.config.bankingInformation;
		const accounts = (info.upd && info.upd.bankAccounts) || [];
		const wanted = String(selector || '').replace(/\s+/g, '').toUpperCase();
		if (!wanted) {
			throw new FintsError('ACCOUNT', 'Kein Konto angegeben');
		}
		let matches = accounts.filter(
			(a) => (a.iban || '').toUpperCase() === wanted || accountKey(a).toUpperCase() === wanted,
		);
		if (matches.length === 0) {
			const stripped = wanted.replace(/^0+/, '');
			matches = accounts.filter((a) => String(a.accountNumber || '').replace(/^0+/, '') === stripped);
		}
		if (matches.length === 1) {
			return matches[0];
		}
		const known = accounts.map(accountKey).join(', ') || 'keine';
		if (matches.length === 0) {
			throw new FintsError('ACCOUNT', `Das Konto „${selector}“ gehört nicht zu diesem Bankzugang. Bekannte Konten: ${known}`);
		}
		throw new FintsError('ACCOUNT', `Die Angabe „${selector}“ passt auf mehrere Konten. Bitte die IBAN verwenden: ${known}`);
	}

	_publicAccount(client, account) {
		return clean({
			key: accountKey(account),
			iban: account.iban,
			bic: account.bic,
			accountNumber: account.accountNumber,
			subAccountId: account.subAccountId,
			blz: account.bank ? account.bank.bankId : undefined,
			type: account.accountType,
			currency: account.currency,
			holder: [account.holder1, account.holder2].filter(Boolean).join(', '),
			product: account.product,
			canStatements: safe(() => client.canGetAccountStatements(account)),
			canBalance: safe(() => client.canGetAccountBalance(account)),
		});
	}

	_describe(client) {
		const config = client.config;
		const info = config.bankingInformation;
		const bpd = info.bpd || {};
		return {
			bank: clean({ name: bpd.bankName, blz: bpd.bankId, url: config.bankingUrl }),
			accounts: ((info.upd && info.upd.bankAccounts) || []).map((a) => this._publicAccount(client, a)),
			tanMethods: (config.availableTanMethods || []).map((m) => ({
				id: m.id,
				name: m.name,
				decoupled: !!m.isDecoupled,
				selected: m.id === config.tanMethodId,
				tanMedia: m.activeTanMedia || [],
			})),
			bankMessages: info.bankMessages || [],
		};
	}
}

module.exports = { BankSession, accountKey, sleep };
