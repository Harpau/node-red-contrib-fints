'use strict';

const crypto = require('node:crypto');
const { FintsError, BankError } = require('./errors');
const { withRedactedConsole, redactValues } = require('./redact');
const { watchAnswers, unreadableAnswer, exchangeFailed, describeAnswer } = require('./answer');
const { standardEnvelope } = require('./envelope');
const { OrderBatch } = require('./orders');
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

// Bankaufrufe, auf deren Antwort niemand mehr wartet (Zeitüberschreitung, Abbruch). Die Anfrage wird
// nicht abgebrochen, sie läuft im Hintergrund zu Ende. Solange für einen Zugang ein Eintrag besteht,
// beginnt dort kein neuer Aufruf – auch nicht in einer neuen Sitzung nach einem Deploy. Sonst liefen
// zwei Dialoge gleichzeitig, und eine verspätet abgelehnte Anmeldung würde von der Anmeldesperre nicht
// mitgezählt. Aus demselben Grund bleibt die Frist von lib-fints (HttpClient.timeoutMs) ungenutzt: Sie
// bräche die Anfrage ab, und eine Ablehnung in der Antwort käme nie an. Sie gälte zudem für den ganzen
// Prozess.
const abandonedCalls = new Map(); // Kennung des Zugangs -> { done: Promise, shared: { forgotten: boolean } }

// Abgelehnte Anmeldungen, die sich noch nicht speichern ließen. Eine neue Sitzung desselben Zugangs
// übernimmt den Zähler, damit er nicht mit der alten Sitzung verloren geht, wenn zwischendurch deployt
// wird. Einen Neustart von Node-RED übersteht er nicht.
const unsavedAuthFailures = new Map(); // Kennung des Zugangs -> Zähler

/**
 * Fremde Fehlertexte können sehr lang sein, etwa wenn sie ein ganzes Dokument zitieren. In Statuszeile,
 * Log und Catch-Nachricht genügt der Anfang.
 */
function shorten(text, max = 300) {
	const value = String(text).replace(/\s+/g, ' ').trim();
	return value.length > max ? `${value.slice(0, max)}… (gekürzt, ${value.length} Zeichen)` : value;
}

/**
 * Meldung eines fremden Fehlers samt der Ursache darunter. Die sagt oft erst, was los ist: Unter
 * „fetch failed“ steht etwa ECONNREFUSED. Eine Ursache, die nur wiederholt, was die Meldung schon sagt,
 * bleibt weg.
 * @param {{message?: string, cause?: any}|any} err ein Error oder das error einer Antwort von lib-fints
 */
function describeFailure(err) {
	const message = err && err.message ? String(err.message) : String(err);
	let cause = err && err.cause;
	for (let depth = 0; cause && depth < 5; depth++) {
		const detail = String(cause.code || cause.message || '');
		if (detail && !message.includes(detail)) {
			return `${shorten(message)} (${shorten(detail, 100)})`;
		}
		cause = cause.cause;
	}
	return shorten(message);
}

function abortError() {
	return new FintsError('ABORTED', 'Abruf abgebrochen');
}

/**
 * FinTS erlaubt für die Produktversion höchstens fünf Zeichen (Segment HKVVB); mit einer längeren
 * Angabe lehnt lib-fints jede Anfrage ab. Aus „0.2.0-beta.1“ wird deshalb „0.2.0“, aus „0.10.0“ wird „0.10“.
 */
function finTsProductVersion(version) {
	const text = String(version === undefined || version === null ? '' : version).trim();
	const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(text);
	if (!match) {
		return text.slice(0, 5) || '1.0';
	}
	const numbers = match.slice(1).filter((part) => part !== undefined);
	for (let count = numbers.length; count > 0; count--) {
		const candidate = numbers.slice(0, count).join('.');
		if (candidate.length <= 5) {
			return candidate;
		}
	}
	return numbers[0].slice(0, 5);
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

/**
 * Wartet auf promise, gibt aber bei Zeitüberschreitung oder Abbruch vorher auf.
 * @param {OrderBatch} [batch] Die Frist beginnt mit jedem erledigten Auftrag von vorn: Mehrere Konten in einem
 *   Dialog brauchen zusammen länger, und jedes bekommt dieselbe Zeit wie bei einem eigenen Abruf.
 */
function race(promise, ms, signals, timeoutMessage, batch) {
	return new Promise((resolve, reject) => {
		if (isAborted(signals)) {
			promise.catch(() => {});
			reject(abortError());
			return;
		}
		let stopListening = () => {};
		let timer;
		const startTimer = () => {
			clearTimeout(timer);
			timer = setTimeout(() => finish(reject, new FintsError('TIMEOUT', timeoutMessage)), ms);
		};
		const finish = (fn, value) => {
			clearTimeout(timer);
			if (batch) {
				batch.off('finished', startTimer);
			}
			stopListening();
			fn(value);
		};
		startTimer();
		if (batch) {
			batch.on('finished', startTimer);
		}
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

// FinTS überträgt ISO 8859-1. Jedes andere Zeichen, etwa €, käme bei der Bank als ein falsches an.
const UNSENDABLE = /[^\x20-\x7e\xa0-\xff]/;
// So lässt Node-RED eine Angabe wie ${FINTS_PIN} stehen, wenn es die Umgebungsvariable nicht gibt.
const UNRESOLVED_VARIABLE = /^\$(?:\{\S+\}|\(\S+\))$/;

/**
 * Warum sich eine Angabe aus dem Bankzugang nicht für eine Anmeldung eignet; null, wenn nichts dagegen spricht.
 * Die Bank bekäme sonst etwas anderes als das Gemeinte und zählte bei der PIN einen Fehlversuch. Der Wert selbst
 * steht nicht in der Begründung, denn es kann die PIN sein.
 */
function unusableValue(value) {
	const text = String(value || '');
	if (UNRESOLVED_VARIABLE.test(text)) {
		return 'die eingetragene Umgebungsvariable gibt es nicht';
	}
	return UNSENDABLE.test(text) ? 'enthält Zeichen, die sich mit FinTS nicht übertragen lassen, etwa € oder typografische Anführungszeichen' : null;
}

/**
 * Warum sich eine Bezeichnung nicht als TAN-Medium schicken lässt; null, wenn nichts dagegen spricht. FinTS
 * überträgt ISO 8859-1, und das Feld im Segment HKTAN fasst 32 Zeichen. Ein anderes Zeichen käme bei der Bank
 * als ein falsches an, und die lehnte die Anmeldung ab.
 */
function unusableTanMediaName(name) {
	if (name.length > 32) {
		return 'ist länger als die 32 Zeichen, die FinTS dafür vorsieht';
	}
	if (UNSENDABLE.test(name)) {
		return 'enthält Zeichen, die sich mit FinTS nicht übertragen lassen (etwa typografische Anführungszeichen oder Gedankenstriche)';
	}
	return null;
}

function safe(fn) {
	try {
		return !!fn();
	} catch (_err) {
		return false;
	}
}

/**
 * Die Bankdaten einer abgeschlossenen Erstanmeldung aus dem Stand, sonst null: Bankparameter, mindestens ein
 * Konto und das TAN-Verfahren, mit dem die Anmeldung gelungen ist.
 */
function syncedInfo(state) {
	const info = state.bankingInformation;
	const accounts = info && info.upd && info.upd.bankAccounts;
	return info && info.bpd && Array.isArray(accounts) && accounts.length > 0 && state.tanMethodId ? info : null;
}

/** Die TAN-Verfahren aus den Bankparametern, die die Bank diesem Zugang erlaubt (Rückmeldung 3920). */
function allowedTanMethods(info) {
	const allowed = info.bpd.availableTanMethodIds || [];
	return (info.bpd.supportedTanMethods || []).filter((m) => allowed.includes(m.id));
}

/**
 * Was von einem TAN-Verfahren in den Stand kommt, solange die Erstanmeldung nicht abgeschlossen ist – mit
 * den Namen, unter denen lib-fints es führt, damit _chooseTanMethod damit umgehen kann wie mit dem Original.
 */
function briefTanMethod(method) {
	return {
		id: method.id,
		name: method.name,
		isDecoupled: !!method.isDecoupled,
		tanMediaRequirement: method.tanMediaRequirement || 0,
		activeTanMedia: [...(method.activeTanMedia || [])],
	};
}

// Ob ein TAN-Verfahren die Bezeichnung eines TAN-Mediums zulässt, so wie tanOptions() es nennt. Der Index ist
// die Angabe aus den Bankparametern: 0 nicht erlaubt, 1 freigestellt, 2 Pflicht.
const TAN_MEDIA_REQUIREMENTS = ['none', 'optional', 'required'];

/** Das Ergebnis eines Abrufs für ein einzelnes Konto (siehe BankSession._orders). */
function single({ results, error }) {
	if (error) {
		throw error;
	}
	return results[0];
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
	 * @param {string} [options.id] Kennung des Zugangs. Sitzungen mit derselben Kennung (vor und nach
	 *   einem Deploy) warten aufeinander, solange noch eine Anfrage an die Bank offen ist. Ohne Angabe
	 *   gilt der Speicher als Kennung.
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
		this.settings.productVersion = finTsProductVersion(this.settings.productVersion);
		this.store = options.store;
		this._key = options.id || options.store;
		this.loadLib = options.loadLib;
		this.log = options.log || (() => {});
		this._sleep = options.sleep || sleep;
		this._queue = Promise.resolve();
		this._abort = new AbortController();
		this._blocked = null;
		this._state = null;
		this._savedJson = null;
		this._unsaved = false; // der Stand im Arbeitsspeicher ist neuer als die Ablage
		this._client = null;
		this._forgotten = false;
		this._hide = null; // schwärzt während eines Aufrufs mit Debug-Ausgabe einen weiteren Wert
		this._otherAddressNoted = false; // die abweichende Adresse aus den Bankparametern steht schon im Log
	}

	// ---------------------------------------------------------------- öffentliche Aufrufe

	/** Bank, Konten und TAN-Verfahren. Mit resync werden die gespeicherten Bankdaten verworfen. */
	accounts(ctx, options = {}) {
		return this._exclusive(async () => {
			const client = await this._ensureClient(this._ctx(ctx), { resync: !!options.resync });
			return this._describe(client);
		});
	}

	/**
	 * Buchungen mehrerer Konten, abgerufen in einem einzigen Dialog mit der Bank, also mit einer Anmeldung.
	 * @param {string[]} selectors je Konto IBAN, Kontonummer oder der key aus accounts()
	 * @param {string} [fromDay] erster Tag als YYYY-MM-DD
	 * @param {string} [toDay] letzter Tag als YYYY-MM-DD
	 * @returns {Promise<{results: object[], error: Error|null}>} siehe _orders
	 */
	statementsOf(selectors, fromDay, toDay, ctx) {
		const from = fromDay ? dayToDate(fromDay) : undefined;
		const to = toDay ? dayToDate(toDay) : undefined;
		return this._orders(selectors, ctx, {
			operation: 'statements',
			supported: (client, account) => client.canGetAccountStatements(account),
			request: (client, account) => client.getAccountStatements(account, from, to),
			// Ein einziges Dokument, das sich nicht lesen lässt, genügt: Dann gibt es für das Konto nichts,
			// auch keine leere Liste, die aussähe wie ein Konto ohne Buchungen.
			unreadable: (account, reason) =>
				`Die Bank hat Umsätze für das Konto ${accountKey(account)} geliefert, sie ließen sich aber nicht lesen: ${reason}`,
			read: (response, publicAccount) => {
				if (!Array.isArray(response.statements)) {
					throw new BankError(LABELS.statements, response.bankAnswers);
				}
				return {
					account: publicAccount,
					transactions: normalizeTransactions(response.statements, publicAccount),
					balance: lastBalance(response.statements),
				};
			},
		});
	}

	/** Buchungen eines einzelnen Kontos; ein Fehler kommt hier als Ausnahme. */
	async statements(selector, fromDay, toDay, ctx) {
		return single(await this.statementsOf([selector], fromDay, toDay, ctx));
	}

	/**
	 * Aktuelle Kontostände mehrerer Konten, abgerufen in einem einzigen Dialog.
	 * @returns {Promise<{results: object[], error: Error|null}>} siehe _orders
	 */
	balancesOf(selectors, ctx) {
		return this._orders(selectors, ctx, {
			operation: 'balance',
			supported: (client, account) => client.canGetAccountBalance(account),
			request: (client, account) => client.getAccountBalance(account),
			read: (response, publicAccount) => {
				if (!response.balance) {
					throw new BankError(LABELS.balance, response.bankAnswers);
				}
				const b = response.balance;
				return {
					account: publicAccount,
					balance: clean({
						amount: b.balance,
						currency: b.currency,
						date: toDateString(b.date),
						pending: b.notedBalance,
						creditLimit: b.creditLimit,
						available: b.availableAmount,
					}),
				};
			},
		});
	}

	/** Aktueller Kontostand eines einzelnen Kontos; ein Fehler kommt hier als Ausnahme. */
	async balance(selector, ctx) {
		return single(await this.balancesOf([selector], ctx));
	}

	/**
	 * Welche TAN-Verfahren die Bank diesem Zugang erlaubt, soweit der Stand es schon weiß – für die Auswahl im
	 * Editor. Liest nur: Die Bank wird nicht gefragt, nichts wird geändert oder abgelegt, und Zugangsdaten
	 * stehen nicht im Ergebnis. Bekannt sind die Verfahren nach der ersten Anmeldung der Erstanmeldung, auch
	 * wenn die Wahl danach gescheitert ist; die Bezeichnungen der TAN-Medien nennt die Bank erst nach einer
	 * gelungenen Anmeldung mit dem Verfahren. Ein Stand, der sich nicht lesen lässt oder zu einem anderen
	 * Zugang gehört, gilt hier als unbekannt; den Fehler dazu meldet der nächste Abruf.
	 * @returns {{blz: string, complete: boolean, automatic: number|null, tanMethods: object[], at?: string, bankName?: string}}
	 *   complete: die Erstanmeldung ist abgeschlossen; automatic: Nummer des Verfahrens, das der Node ohne
	 *   Eintrag im Bankzugang nimmt, null, wenn keines eindeutig ist; at: von wann die Angaben sind
	 */
	tanOptions() {
		const unknown = { blz: String(this.settings.blz || ''), complete: false, automatic: null, tanMethods: [] };
		let state;
		try {
			state = this._forgotten ? null : this._state || this._readStored();
		} catch (_err) {
			return unknown;
		}
		if (!state || !this._ownedByThisAccess(state)) {
			return unknown;
		}
		const info = syncedInfo(state);
		const noted = state.allowedTanMethods;
		let methods;
		let automatic = null;
		if (info) {
			methods = allowedTanMethods(info);
			// Ohne Eintrag bleibt es bei dem Verfahren der Erstanmeldung (_ensureClient).
			automatic = methods.some((m) => m.id === state.tanMethodId) ? state.tanMethodId : null;
		} else if (noted && Array.isArray(noted.methods)) {
			methods = noted.methods.filter((m) => m && Number.isInteger(m.id));
			try {
				automatic = this._chooseTanMethod(methods).id;
			} catch (_err) {
				// mehrere Verfahren und keines eindeutig: Dann muss die Nummer im Bankzugang stehen
			}
		} else {
			return unknown;
		}
		const tanMethods = methods.map((m) => {
			const media = (Array.isArray(m.activeTanMedia) ? m.activeTanMedia : []).filter((name) => typeof name === 'string' && name !== '');
			// Mit dieser Bezeichnung ist die Anmeldung gelungen, auch wenn die Liste der Bank sie nicht nennt.
			if (info && m.id === state.tanMethodId && state.tanMediaName && !media.includes(state.tanMediaName)) {
				media.push(state.tanMediaName);
			}
			return {
				id: m.id,
				name: String(m.name || ''),
				decoupled: !!m.isDecoupled,
				tanMediaRequirement: TAN_MEDIA_REQUIREMENTS[m.tanMediaRequirement] || 'none',
				tanMedia: media,
			};
		});
		return {
			...unknown,
			complete: !!info,
			automatic,
			tanMethods,
			// at und bankName nur, wenn bekannt
			...clean({ at: info ? state.syncedAt : noted.at, bankName: info ? info.bpd.bankName : noted.bankName }),
		};
	}

	/**
	 * Hebt die Anmeldesperre auf (nach korrigierten Zugangsdaten). Wirkt nur, wenn es sich auch ablegen
	 * lässt: Sonst käme die Sperre nach einem Neustart zurück, und bis dahin wüsste niemand davon.
	 */
	resetAuthBlock() {
		let state;
		let counted;
		try {
			state = this._loadState();
			this._adoptKnownAuthFailures(state); // auch Ablehnungen, von denen nur eine frühere Sitzung wusste
			if ((state.authFailures || 0) > 0 || this._unsaved) {
				counted = state.authFailures || 0;
				state.authFailures = 0;
				this._saveState();
				this._unsaved = false;
			}
		} catch (err) {
			if (counted !== undefined) {
				state.authFailures = counted; // die Sperre bleibt, wie sie war
			}
			throw this._storageError(err, 'Die Anmeldesperre bleibt deshalb bestehen.');
		}
		this._blocked = null;
	}

	/** Bricht wartende Aufrufe ab; die Sitzung ist danach nicht mehr verwendbar. */
	close() {
		this._abort.abort();
	}

	/** Löscht die gespeicherten Bankdaten (wenn der Konfigurationsknoten gelöscht wird). */
	forget() {
		this._forgotten = true;
		const abandoned = abandonedCalls.get(this._key);
		if (abandoned) {
			// Ist noch eine Anfrage einer früheren Sitzung offen, legt auch deren Auswertung nichts mehr ab.
			abandoned.shared.forgotten = true;
		}
		unsavedAuthFailures.delete(this._key);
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
			// bekommt die Zahl der erledigten Konten, solange noch welche ausstehen
			progress: typeof given.progress === 'function' ? given.progress : () => {},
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
		const check = (value, label, hint = '') => {
			const problem = unusableValue(value);
			if (!value) {
				missing.push(`${label}${hint}`);
			} else if (problem) {
				missing.push(`${label} (${problem})`);
			}
		};
		check(s.productId, 'Produkt-ID', ' (FinTS-Registrierungsnummer)');
		if (!/^\d{8}$/.test(String(s.blz || ''))) missing.push('Bankleitzahl (8 Ziffern)');
		if (!/^https:\/\/\S+$/i.test(String(s.url || ''))) missing.push('FinTS-URL (https://…)');
		check(s.userId, 'Benutzerkennung');
		check(s.pin, 'PIN');
		if (s.customerId) check(s.customerId, 'Kunden-ID');
		if (UNRESOLVED_VARIABLE.test(s.tanMediaName || '')) check(s.tanMediaName, 'TAN-Medium');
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
		let state = this._readStored();
		if (!state || !this._ownedByThisAccess(state)) {
			// Noch kein Stand, oder einer für einen anderen Zugang (Bankleitzahl, Adresse oder Benutzerkennung
			// wurden geändert): Die Bankdaten beginnen von vorn. Der Zähler der Anmeldesperre bleibt. Er gehört
			// zum Bankzugang, nicht zu den eingetragenen Angaben – sonst höbe schon eine geänderte Adresse die
			// Sperre auf, und die Bank bekäme mit derselben falschen PIN weitere Versuche.
			const salt = crypto.randomBytes(16).toString('hex');
			state = { version: STATE_VERSION, salt, owner: this._owner(salt), authFailures: (state && state.authFailures) || 0 };
		}
		this._state = state;
		return state;
	}

	/**
	 * Liest den abgelegten Stand. Ein Inhalt, der sich lesen lässt, aber nicht den erwarteten Aufbau hat,
	 * ist wie eine beschädigte Datei ein Fehler und kein Neuanfang: Mit ihm ginge der Zähler der
	 * Anmeldesperre stillschweigend verloren.
	 * @returns {object|undefined} undefined, wenn noch nichts abgelegt ist
	 */
	_readStored() {
		const stored = this.store.load();
		if (stored === undefined) {
			return undefined;
		}
		const failures = stored && stored.authFailures;
		const wellFormed =
			!!stored &&
			typeof stored === 'object' &&
			!Array.isArray(stored) &&
			stored.version === STATE_VERSION &&
			typeof stored.salt === 'string' &&
			!!stored.owner &&
			typeof stored.owner === 'object' &&
			(failures === undefined || (Number.isInteger(failures) && failures >= 0));
		if (!wellFormed) {
			throw new Error(
				`Der abgelegte Stand${this.store.file ? ` (${this.store.file})` : ''} hat nicht den erwarteten Aufbau. ` +
					'Er bleibt unverändert; bitte prüfen und, wenn er nicht zu retten ist, löschen.',
			);
		}
		return stored;
	}

	/** Gehört ein abgelegter Stand zu diesem Zugang (Bank, Adresse, Benutzerkennung)? */
	_ownedByThisAccess(state) {
		const owner = this._owner(state.salt);
		return state.owner.blz === owner.blz && state.owner.url === owner.url && state.owner.userHash === owner.userHash;
	}

	/**
	 * Übernimmt den Zähler der abgelehnten Anmeldungen, wo er höher ist als im Arbeitsspeicher. Im
	 * Zweifel gilt der höhere Wert: lieber eine Sperre zu früh als ein Versuch zu viel.
	 */
	_adoptKnownAuthFailures(state) {
		this._adoptStoredAuthFailures(state);
		this._adoptCarriedAuthFailures(state);
	}

	/**
	 * Aus der Ablage: Eine frühere Sitzung desselben Bankzugangs kann nach einem Deploy noch eine verspätete
	 * Ablehnung abgelegt haben, von der diese Sitzung nichts weiß – etwa weil msg.resetAuthBlock ihren Stand
	 * schon vorher geladen hat. Das gilt auch, wenn mit dem Deploy Bankleitzahl, Adresse oder Benutzerkennung
	 * geändert wurden. Nicht, solange der eigene Stand neuer ist als die Ablage: Sonst lebte ein Zähler
	 * wieder auf, dessen Zurücksetzen sich nach einer gelungenen Anmeldung nur nicht speichern ließ.
	 */
	_adoptStoredAuthFailures(state) {
		if (this._forgotten || this._unsaved) {
			return;
		}
		const stored = this._readStored();
		if (stored && (stored.authFailures || 0) > (state.authFailures || 0)) {
			state.authFailures = stored.authFailures;
		}
	}

	/** Von einer früheren Sitzung, die eine Ablehnung nicht mehr speichern konnte (unsavedAuthFailures). */
	_adoptCarriedAuthFailures(state) {
		const carried = unsavedAuthFailures.get(this._key) || 0;
		if (!this._forgotten && carried > (state.authFailures || 0)) {
			state.authFailures = carried;
			this._unsaved = true; // steht noch in keiner Datei
		}
	}

	/**
	 * Lädt den Stand, gleicht ihn ab und speichert ihn – vor jedem Kontakt zur Bank. Lässt er sich nicht
	 * speichern, gibt es keine Anmeldung: Eine Ablehnung ließe sich sonst nicht über einen Neustart hinweg
	 * zählen. Geschrieben wird deshalb bei jedem Aufruf, auch wenn sich nichts geändert hat; nur so fällt
	 * ein inzwischen volles oder schreibgeschütztes Verzeichnis auf, bevor die Bank gefragt wird.
	 */
	_requireStorage() {
		try {
			const state = this._loadState();
			this._adoptKnownAuthFailures(state);
			this._saveState();
			this._unsaved = false;
			return state;
		} catch (err) {
			throw this._storageError(
				err,
				'Ohne ihn kann der Schutz vor einer Zugangssperre nicht arbeiten; deshalb meldet sich der Bankzugang nicht bei der Bank an.',
			);
		}
	}

	_storageError(err, consequence) {
		return new FintsError(
			'STORAGE',
			`Der Stand des Bankzugangs lässt sich nicht lesen oder speichern (${err && err.message ? err.message : err}). ` +
				`${consequence} Bitte Speicherplatz und Rechte im Benutzerverzeichnis von Node-RED prüfen.`,
			{ cause: err },
		);
	}

	_saveState() {
		if (this._forgotten || !this._state) {
			return; // der Konfigurationsknoten wurde gelöscht, nichts mehr ablegen
		}
		const json = JSON.stringify(this._state);
		this.store.save(this._state);
		this._savedJson = json;
		// Jedem Speichern geht ein Abgleich voraus (_adoptKnownAuthFailures). Ein Zähler, den eine frühere
		// Sitzung nicht mehr speichern konnte, steht damit jetzt in der Ablage.
		unsavedAuthFailures.delete(this._key);
	}

	_saveStateIfChanged() {
		if (this._state && JSON.stringify(this._state) !== this._savedJson) {
			this._saveState();
		}
	}

	/**
	 * Legt den Stand ab, ohne den laufenden Aufruf scheitern zu lassen. Fällt das Speichern aus, während
	 * die Bank antwortet, darf das weder die Auswertung der Antwort verhindern – sonst bliebe eine
	 * abgelehnte Anmeldung ungezählt – noch deren Fehlermeldung verdrängen. Der nächste Aufruf beginnt
	 * erst, wenn sich der Stand wieder speichern lässt, und holt es dann nach (_requireStorage).
	 * @returns {boolean} ob der Stand jetzt abgelegt ist
	 */
	_persist(onlyIfChanged = false) {
		try {
			if (onlyIfChanged) {
				this._saveStateIfChanged();
			} else {
				this._saveState();
			}
			this._unsaved = false;
			return true;
		} catch (err) {
			this._unsaved = true;
			this.log(
				'warn',
				`FinTS: Der Stand des Bankzugangs ließ sich nicht speichern. Bis das wieder gelingt, gibt es keinen weiteren Kontakt zur Bank: ${err && err.message ? err.message : err}`,
			);
			return false;
		}
	}

	_forgetBankData() {
		const state = this._loadState();
		delete state.bankingInformation;
		delete state.tanMethodId;
		delete state.tanMediaName;
		delete state.syncedAt;
		delete state.allowedTanMethods;
		this._client = null;
		try {
			this._saveState();
		} catch (err) {
			this._unsaved = true;
			throw this._storageError(err, 'Deshalb gibt es jetzt keine neue Anmeldung bei der Bank.');
		}
	}

	_checkBlocked(state) {
		if (this._blocked) {
			throw new FintsError(
				'AUTH_BLOCKED',
				`Keine weitere Anmeldung, damit die Bank den Zugang nicht sperrt. Letzter Fehler: ${this._blocked} ` +
					'– Zugangsdaten prüfen und den Bankzugang neu deployen, oder dem Node eine Nachricht mit msg.resetAuthBlock = true schicken.',
			);
		}
		if ((state.authFailures || 0) >= MAX_AUTH_FAILURES) {
			throw new FintsError(
				'AUTH_BLOCKED',
				`Die Bank hat ${state.authFailures} Anmeldungen in Folge abgelehnt. Damit der Zugang nicht gesperrt wird, ` +
					'gibt es keinen weiteren Versuch. Zugangsdaten prüfen (am besten einmal im Online-Banking der Bank anmelden) ' +
					'und danach dem Node eine Nachricht mit msg.resetAuthBlock = true schicken.',
			);
		}
	}

	async _ensureClient(ctx, options = {}) {
		this._checkSettings();
		await this._waitForAbandoned(ctx);
		const state = this._requireStorage();
		this._checkBlocked(state);
		if (options.resync) {
			// Erst hier: Solange Angaben fehlen oder die Anmeldesperre greift, bleibt alles, wie es ist.
			this._forgetBankData();
		}
		if (this._client) {
			return this._client;
		}
		const lib = await this.loadLib();
		const s = this.settings;
		const info = syncedInfo(state);
		if (info) {
			const available = allowedTanMethods(info);
			const methodId = s.tanMethodId || state.tanMethodId;
			const method = available.find((m) => m.id === methodId);
			if (!method) {
				throw new FintsError(
					'CONFIG',
					`Das TAN-Verfahren ${methodId} bietet die Bank für diesen Zugang nicht an. Verfügbar: ${describeMethods(available)}`,
				);
			}
			// Mit der Bezeichnung aus der letzten Erstanmeldung ist die Anmeldung schon gelungen – sofern sie
			// zum selben Verfahren gehört.
			const accepted = method.id === state.tanMethodId ? state.tanMediaName : null;
			const mediaName = this._chooseTanMedia(method, s.tanMediaName || state.tanMediaName, accepted);
			const config = lib.FinTSConfig.fromBankingInformation(
				s.productId,
				s.productVersion,
				info,
				s.userId,
				s.pin,
				method.id,
				undefined, // das TAN-Medium setzt _applyTanMedia: Der Konstruktor verlangt es in der Liste der Bank
				s.customerId || undefined,
			);
			this._applyTanMedia(config, mediaName);
			config.debugEnabled = !!s.debug;
			this._client = this._newClient(lib, config);
			if (!this._unsaved) {
				this._savedJson = JSON.stringify(state); // so, wie er geladen wurde, liegt der Stand in der Ablage
			}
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
		const client = this._newClient(lib, config);
		const synchronize = () => client.synchronize();
		const resume = (reference, tan) => client.synchronizeWithTan(reference, tan);

		await this._call(ctx, client, 'sync', synchronize, resume);
		// Die Bank hat genannt, welche TAN-Verfahren sie dem Zugang erlaubt. Das kommt gleich in den Stand, nicht
		// erst mit der abgeschlossenen Erstanmeldung: Endet die Wahl unten mit einem Fehler (mehrere Verfahren,
		// fehlendes TAN-Medium), kann der Editor trotzdem anbieten, was die Bank erlaubt (tanOptions).
		this._noteAllowedTanMethods(state, config);
		const method = this._chooseTanMethod(config.availableTanMethods, s.tanMethodId);
		client.selectTanMethod(method.id);
		// Verlangt das Verfahren die Bezeichnung eines TAN-Mediums, muss sie schon in dieser Anmeldung stehen.
		// Fehlt sie, endet der Abruf hier, bevor die Bank eine Anmeldung ablehnen kann.
		let mediaName = this._chooseTanMedia(config.selectedTanMethod || method, s.tanMediaName);
		this._applyTanMedia(config, mediaName);
		await this._call(ctx, client, 'sync', synchronize, resume);
		// Nach der Anmeldung mit dem Verfahren kennt die Bibliothek auch dessen TAN-Medien, soweit die Bank sie
		// nennt. Scheitert die Erstanmeldung danach noch, stehen sie dem Editor trotzdem zur Auswahl.
		this._noteAllowedTanMethods(state, config);

		const selected = config.selectedTanMethod || method;
		if (mediaName) {
			const listed = selected.activeTanMedia || [];
			if (listed.length > 0 && !listed.includes(mediaName)) {
				// Die Anmeldung ist mit dieser Bezeichnung gelungen; das wiegt schwerer als die Liste.
				this.log(
					'log',
					`FinTS: Die Bank hat die Anmeldung mit dem TAN-Medium „${mediaName}“ angenommen, nennt es aber nicht in ihrer Liste der TAN-Medien (${listed.join(', ')}). Es bleibt bei „${mediaName}“.`,
				);
			}
		} else {
			// Angabe freigestellt: Welche TAN-Medien es gibt, nennt die Bank erst in diesem Dialog (HKTAB).
			mediaName = this._chooseTanMedia(selected, s.tanMediaName);
			this._applyTanMedia(config, mediaName);
		}
		const info = config.bankingInformation;
		if (!info.upd || !Array.isArray(info.upd.bankAccounts) || info.upd.bankAccounts.length === 0) {
			throw new FintsError('BANK', 'Die Bank hat nach der Anmeldung keine Konten gemeldet');
		}
		state.bankingInformation = info;
		state.tanMethodId = method.id;
		state.tanMediaName = mediaName || null;
		state.syncedAt = new Date().toISOString();
		delete state.allowedTanMethods; // steht jetzt mit den Bankparametern in bankingInformation
		this._persist(); // scheitert das Ablegen, gilt die Anmeldung trotzdem; nachgeholt wird beim nächsten Aufruf
		this._client = client;
		this.log('log', `FinTS: mit ${info.bpd ? info.bpd.bankName : s.blz} synchronisiert, ${info.upd.bankAccounts.length} Konto/Konten`);
		if (!this._hasSystemId(info)) {
			this.log(
				'warn',
				'FinTS: Die Bank hat keine Kundensystem-ID zugeteilt. Ohne sie erkennt sie diese Installation nicht wieder und verlangt voraussichtlich bei jeder Anmeldung eine Freigabe.',
			);
		}
		return client;
	}

	/**
	 * Hält im Stand fest, welche TAN-Verfahren die Bank dem Zugang erlaubt, solange die Erstanmeldung läuft.
	 * Scheitert das Ablegen, geht die Erstanmeldung trotzdem weiter, wie bei jedem Ablegen während eines
	 * Aufrufs (_persist).
	 */
	_noteAllowedTanMethods(state, config) {
		const bpd = config.bankingInformation.bpd || {};
		state.allowedTanMethods = clean({
			at: new Date().toISOString(),
			bankName: bpd.bankName,
			methods: (config.availableTanMethods || []).map(briefTanMethod),
		});
		this._persist(true);
	}

	/**
	 * Ein Client von lib-fints, dessen Antworten der Node mitliest (lib/answer.js): Was keine FinTS-Nachricht
	 * ist, bekommt die Bibliothek gar nicht erst zu lesen, und scheitert der Austausch an einer Antwort, kann
	 * die Fehlermeldung sagen, was die Bank geschickt hat (_exchangeError). Über denselben Eingriff geht jede
	 * Anfrage mit berichtigten Köpfen an die eingestellte Adresse, und keiner Umleitung wird gefolgt.
	 */
	_newClient(lib, config) {
		return watchAnswers(new lib.FinTSClient(config), {
			debug: !!this.settings.debug,
			prepare: (body) => this._standardRequest(body),
			address: (wanted) => this._requestAddress(wanted),
			received: (message) => this._hideNewSystemId(message),
		});
	}

	/**
	 * Teilt die Bank eine Kundensystem-ID zu (Segment HISYN), kennt der Node sie erst mit dieser Antwort – und die
	 * Bibliothek gibt sie mit Debug-Option gleich danach aus. Deshalb kommt sie hier noch zu den Werten, die
	 * während des Aufrufs geschwärzt werden.
	 */
	_hideNewSystemId(message) {
		const match = this._hide && /HISYN:\d{1,3}:\d{1,3}(?::\d{1,3})?\+((?:\?[^]|[^?+:'])+)/.exec(message);
		const systemId = match ? match[1].replace(/\?([^])/g, '$1') : undefined;
		if (this._hasSystemId({ systemId })) {
			this._hide(systemId);
		}
	}

	/**
	 * Wohin eine Anfrage geht: immer an die eingestellte FinTS-URL. Die Bibliothek schickt an die Adresse, die
	 * bei den Bankdaten liegt (bpd.url). Bis 1.6.0 legte sie dort nach der ersten Antwort die Adresse aus den
	 * Bankparametern ab (Segment HIKOM), ohne auf die Zugangsart zu sehen. Die HypoVereinsbank nennt dort zuerst
	 * einen Rechnernamen für HBCI ohne PIN/TAN; unter ihm antwortet eine Webseite, und die Anmeldung samt PIN
	 * ging an eine Adresse, die niemand eingetragen hat. Seit 1.7.0 lässt die Bibliothek die Adresse, wie sie
	 * ist. Das gilt aber auch für eine fremde, die ein Stand aus 0.2.3 oder früher noch trägt: Ohne diesen
	 * Eingriff ginge jede Anfrage eines solchen Bankzugangs weiter dorthin.
	 * @param {string} wanted die Adresse, an die die Bibliothek schicken will
	 */
	_requestAddress(wanted) {
		const configured = String(this.settings.url);
		if (wanted !== configured && !this._otherAddressNoted) {
			this._otherAddressNoted = true;
			// Die Adresse stammt von der Bank: nur druckbare Zeichen, und nicht beliebig lang
			const announced = String(wanted).replace(/[^\x21-\x7e]+/g, ' ').slice(0, 200);
			this.log(
				'log',
				`FinTS: Bei den gespeicherten Bankdaten liegt eine andere Adresse (${announced}) als die eingestellte FinTS-URL; die Bank hat sie in ihren Bankparametern genannt. Anfragen gehen weiter an die eingestellte.`,
			);
		}
		return configured;
	}

	/**
	 * Was die Bibliothek abschickt, bekommt Signatur- und Verschlüsselungskopf, wie sie für PIN/TAN üblich
	 * sind (lib/envelope.js). Lässt sich die Nachricht nicht berichtigen, geht sie unverändert hinaus.
	 * @param {string} body die Nachricht in Base64
	 */
	_standardRequest(body) {
		try {
			const { message, changes } = standardEnvelope(Buffer.from(body, 'base64').toString('latin1'));
			if (changes.length === 0) {
				return body;
			}
			if (this.settings.debug) {
				// Die Debug-Ausgabe der Bibliothek zeigt die Nachricht, wie sie sie gebaut hat – ohne das hier
				console.log(`Vor dem Senden berichtigt: ${changes.join(', ')}`);
			}
			return Buffer.from(message, 'latin1').toString('base64');
		} catch (err) {
			// Nur die Art des Fehlers: Die Nachricht enthält die PIN, nichts von ihr gehört ins Log.
			this.log(
				'warn',
				`FinTS: Signatur- und Verschlüsselungskopf ließen sich nicht berichtigen (${err && err.name ? err.name : 'Fehler'}); die Nachricht geht unverändert hinaus.`,
			);
			return body;
		}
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

	/**
	 * Welche Bezeichnung eines TAN-Mediums mit dem TAN-Verfahren hinausgeht; null: keine.
	 *
	 * Verlangt die Bank für das Verfahren eine Bezeichnung (Pflichtangabe in den Bankparametern), muss sie
	 * schon in der Anmeldung stehen, und zwar richtig: Die Sparkasse lehnt eine unbekannte mit 9955 ab, und
	 * das ist eine abgelehnte Anmeldung. Welche Bezeichnungen sie kennt (HKTAB), sagt sie aber erst nach einer
	 * gelungenen Anmeldung. Deshalb gilt eine eingetragene Bezeichnung dann auch ohne Liste, und ohne
	 * Bezeichnung gibt es keine Anmeldung: lib-fints schickte sonst den erfundenen Namen „default“.
	 * @param {string|null} [acceptedName] Bezeichnung, mit der die Anmeldung für dieses Verfahren schon gelungen ist
	 */
	_chooseTanMedia(method, configuredName, acceptedName) {
		const media = (method && method.activeTanMedia) || [];
		const requirement = method ? method.tanMediaRequirement || 0 : 0;
		if (requirement === 0) {
			return null; // Bank erlaubt für dieses Verfahren keine Angabe eines TAN-Mediums
		}
		const required = requirement === 2;
		if (configuredName) {
			const unusable = unusableTanMediaName(configuredName);
			if (unusable) {
				throw new FintsError('CONFIG', `Das TAN-Medium „${configuredName}“ ${unusable}. Bitte die Angabe im Bankzugang prüfen.`);
			}
			if (required && configuredName === acceptedName) {
				return configuredName;
			}
			if (media.length > 0 && !media.includes(configuredName)) {
				throw new FintsError(
					'CONFIG',
					`Das TAN-Medium „${configuredName}“ kennt die Bank nicht. Verfügbar: ${media.join(', ')}`,
				);
			}
			// Ohne Liste: Eine Pflichtangabe gilt, wie sie eingetragen ist; eine freigestellte bleibt weg.
			return media.length > 0 || required ? configuredName : null;
		}
		if (media.length === 1) {
			return media[0];
		}
		if (required && media.length > 1) {
			throw new FintsError(
				'CONFIG',
				`Die Bank verlangt die Angabe eines TAN-Mediums. Bitte eines im Bankzugang eintragen: ${media.join(', ')}`,
			);
		}
		if (required) {
			throw new FintsError(
				'CONFIG',
				`Das TAN-Verfahren ${method.id} „${method.name}“ verlangt die Bezeichnung eines TAN-Mediums. Welche es gibt, nennt die Bank erst nach der Anmeldung, und eine Anmeldung mit unbekannter Bezeichnung lehnt sie ab. Bitte die Bezeichnung im Bankzugang unter „TAN-Medium“ eintragen, genau so, wie die Bank sie führt (bei Sparkassen mit pushTAN meist „Alle Geräte“).`,
			);
		}
		return null;
	}

	/**
	 * Trägt die Bezeichnung des TAN-Mediums bei der Bibliothek ein. Nicht über selectTanMedia: Das verlangt die
	 * Bezeichnung in der Liste der Bank, und die ist vor der ersten gelungenen Anmeldung leer. Geprüft hat
	 * _chooseTanMedia. Ohne Bezeichnung schickt die Bibliothek bei einer Pflichtangabe „default“; dazu darf es
	 * nicht kommen, deshalb der Abbruch hier.
	 */
	_applyTanMedia(config, mediaName) {
		const method = config.selectedTanMethod;
		if (!mediaName && method && method.tanMediaRequirement === 2) {
			throw new FintsError('CONFIG', `Das TAN-Verfahren ${method.id} verlangt die Bezeichnung eines TAN-Mediums, es ist aber keine gewählt.`);
		}
		config.tanMediaName = mediaName || undefined;
	}

	/**
	 * Ein Auftrag je Konto, alle in einem Dialog (lib/orders.js): Verlangt die Bank für die Anmeldung eine
	 * Freigabe, gilt sie für alle Konten. Der erste Fehler beendet den Abruf; die Konten danach fehlen dann. Was
	 * die Bank davor schon geliefert hat, geht nicht verloren, sondern steht neben dem Fehler im Ergebnis. Eine
	 * Ausnahme gibt es nur, wenn der Dialog gar nicht erst begonnen hat oder der Abruf abgebrochen wurde (ABORTED,
	 * etwa bei einem Deploy): Dann gibt es niemanden mehr, der etwas ausgeben könnte.
	 * @param {string[]} selectors
	 * @param {object} ctx
	 * @param {object} kind operation; supported: ob die Bank den Auftrag für ein Konto anbietet; request: stellt
	 *   ihn zusammen; read: macht aus der Antwort das Ergebnis; unreadable (freigestellt): Meldung für eine
	 *   Antwort, die sich nicht auswerten ließ
	 * @returns {Promise<{results: object[], error: Error|null}>} results in der Reihenfolge der Konten
	 */
	_orders(selectors, ctx, { operation, supported, request, read, unreadable }) {
		return this._exclusive(async () => {
			const context = this._ctx(ctx);
			const client = await this._ensureClient(context);
			const accounts = selectors.map((selector) => this._resolveAccount(client, selector));
			for (const account of accounts) {
				if (!safe(() => supported(client, account))) {
					throw new FintsError('ACCOUNT', `Für das Konto ${accountKey(account)} bietet die Bank keinen ${LABELS[operation]} an`);
				}
			}
			const batch = new OrderBatch(
				await this.loadLib(),
				client,
				accounts.map((account) => (collector) => request(collector, account)),
			);
			batch.on('finished', (count) => {
				if (count < accounts.length) {
					context.progress(count);
				}
			});
			let error = null;
			try {
				await this._call(context, client, operation, () => batch.start(), (reference, tan) => batch.resume(reference, tan), {
					batch,
					// Gescheitert ist das Konto nach den schon erledigten
					unreadable: unreadable && ((reason) => unreadable(accounts[batch.answers.length], reason)),
				});
			} catch (err) {
				if (err.code === 'ABORTED') {
					throw err;
				}
				error = err;
			}
			const results = [];
			try {
				batch.answers.forEach((response, index) => results.push(read(response, this._publicAccount(client, accounts[index]))));
			} catch (err) {
				error = err; // liegt vor einem Fehler aus dem Dialog, denn der betrifft ein späteres Konto
			}
			return { results, error };
		});
	}

	/**
	 * Ein Dialog mit der Bank samt Freigabe, Erfolgsprüfung und Ablage geänderter Bankdaten.
	 * @param {object} [options]
	 * @param {OrderBatch} [options.batch] die Aufträge des Dialogs, wenn er mehr ist als eine Anmeldung
	 * @param {(reason: string) => string} [options.unreadable] Meldung für den Fall, dass die Bank geantwortet
	 *   hat, sich ihre Antwort aber nicht auswerten ließ; bekommt den Grund aus der Bibliothek
	 */
	async _call(ctx, client, operation, start, resume, { batch, unreadable } = {}) {
		const state = this._loadState();
		// sentWith: der Zähler der Anmeldesperre beim Absenden. Eine Ablehnung zählt von diesem Stand aus
		// weiter, auch wenn inzwischen ein msg.resetAuthBlock eingetroffen ist: Aufheben lässt sich nur, was
		// die Bank schon beantwortet hat. Sonst wäre eine Ablehnung vergessen, und der nächste Deploy brächte
		// einen Versuch zu viel.
		const call = { client, operation, batch, sentWith: state.authFailures || 0 };
		let response;
		let challenged = false;
		try {
			response = await this._bankCall(start, ctx, call);
			({ response, challenged } = await this._awaitApproval(ctx, call, response, resume));
		} catch (err) {
			if (err instanceof FintsError) {
				throw err;
			}
			// Was lib-fints noch als Ausnahme meldet: Fehler in der Bedienung der Bibliothek und Unerwartetes.
			// Scheitert der Austausch mit der Bank, kommt seit 1.6.0 eine Antwort mit error (siehe unten).
			throw new FintsError('REQUEST', `${LABELS[operation]} fehlgeschlagen: ${describeFailure(err)}`, { cause: err });
		} finally {
			if (this._client === client) {
				state.bankingInformation = client.config.bankingInformation;
				// Scheitert das Ablegen, geht es trotzdem weiter: Die Antwort der Bank muss noch
				// ausgewertet werden, und ein Fehler von oben soll nicht verdrängt werden.
				this._persist(true);
			}
		}
		// Ist ein Auftrag erledigt, hat die Bank die Anmeldung angenommen, auch wenn ein späterer desselben Dialogs
		// scheitert. Der Zähler der Anmeldesperre beginnt dann von vorn, wie nach einem Abruf nur dieses Kontos.
		const loggedIn = response.success || (!!batch && batch.answers.length > 0);
		if (loggedIn && state.authFailures) {
			state.authFailures = 0;
			this._persist();
		}
		if (!response.success) {
			// Entweder hat die Bank abgelehnt (bankAnswers nennt den Grund), oder der Austausch mit ihr ist
			// gescheitert (error). Die Anmeldesperre prüft beides auf dieselbe Weise.
			const error = response.error
				? this._exchangeError(client, operation, response, unreadable)
				: new BankError(LABELS[operation], response.bankAnswers);
			if (this._looksLikeAuthFailure(response, client, challenged)) {
				this._registerAuthFailure(state, error, loggedIn ? 0 : call.sentWith);
			}
			throw error;
		}
		return response;
	}

	/**
	 * Fehler zu einer Antwort, die lib-fints mit success=false und error liefert. Das sind zwei Fälle:
	 * - Der Austausch mit der Bank ist gescheitert: Netzwerkfehler, HTTP-Fehler, eine Umleitung, eine Antwort,
	 *   die keine FinTS-Nachricht ist oder gegen das Protokoll verstößt (etwa Teillieferungen ohne Ende). Ob
	 *   die Bank die Anfrage verarbeitet hat, ist nicht bekannt. Kam eine Antwort an, die die Bibliothek nicht
	 *   lesen konnte, sagt die Meldung, was es war; die Bibliothek selbst nennt nur, woran sie gescheitert ist.
	 * - Die Bank hat geantwortet, die Antwort ließ sich aber nicht auswerten, etwa Umsätze, die sich nicht
	 *   lesen lassen. Die Bibliothek hat den Dialog dann schon beendet.
	 * Im ersten Fall gibt es zu der gescheiterten Nachricht keine Rückmeldungen der Bank. Leer ist bankAnswers
	 * deshalb nicht immer: Scheitert in der Anmeldung eine spätere Nachricht desselben Dialogs (die Abfrage der
	 * IBANs oder der TAN-Medien), meldet lib-fints das seit 1.7.0 mit der Antwort auf die Anmeldung und deren
	 * Rückmeldungen. Ob der Austausch gescheitert ist, weiß der Node selbst: Er liest mit (exchangeFailed).
	 * Bis lib-fints 1.5.3 kam das erste als Ausnahme, das zweite bei Umsätzen nur als Warnung auf der Konsole.
	 * @param {(reason: string) => string} [unreadable] Meldung für den zweiten Fall, siehe _call
	 */
	_exchangeError(client, operation, response, unreadable) {
		const reason = describeFailure(response.error);
		const answered =
			Array.isArray(response.bankAnswers) && response.bankAnswers.length > 0 && !exchangeFailed(response.error.cause);
		let text = `${LABELS[operation]} fehlgeschlagen: ${reason}`;
		if (answered) {
			text = unreadable
				? unreadable(reason)
				: `${LABELS[operation]}: Die Bank hat geantwortet, die Antwort ließ sich aber nicht auswerten: ${reason}`;
		} else {
			const seen = unreadableAnswer(response.error.cause);
			if (seen) {
				// Zitiert wird aus der Antwort nur ein Titel oder ein kurzer Text – und auch das geschwärzt.
				const redact = (quoted) => redactValues(quoted, this._confidential(client.config.bankingInformation));
				text = `${LABELS[operation]} fehlgeschlagen: ${describeAnswer(seen, reason, redact)}`;
			}
		}
		return new FintsError('REQUEST', text, { cause: response.error.cause });
	}

	/**
	 * Was nicht in die Debug-Ausgabe und nicht in eine Fehlermeldung gehört: die PIN, woran sich erkennen ließe,
	 * wer ein Debug-Log weitergibt, und die Kundensystem-ID, an der die Bank diese Installation wiedererkennt.
	 */
	_confidential(info) {
		const s = this.settings;
		return [s.pin, s.userId, s.customerId, s.productId, this._hasSystemId(info) ? info.systemId : undefined];
	}

	_requestTimeoutMs() {
		return Math.max(1, Number(this.settings.requestTimeout) || 60) * 1000;
	}

	/**
	 * Ein Aufruf von lib-fints mit Zeitlimit. Endet das Warten durch Zeitüberschreitung oder Abbruch,
	 * läuft die Anfrage im Hintergrund weiter und wird als verlassen vermerkt (siehe _abandon).
	 * @param {() => Promise<object>} fn
	 * @param {object} ctx
	 * @param {{client: object, operation: string, batch?: OrderBatch, sentWith: number, challenged?: boolean, secrets?: string[]}} call
	 *   batch: die Aufträge des Dialogs; mit jedem erledigten beginnt das Zeitlimit von vorn;
	 *   sentWith: Zähler der Anmeldesperre, als der Dialog begann (siehe _call);
	 *   challenged: die Bank hatte in diesem Auftrag schon eine Freigabe verlangt;
	 *   secrets: Werte neben der PIN, die nicht in die Debug-Ausgabe dürfen (die TAN)
	 */
	async _bankCall(fn, ctx, call) {
		const s = this.settings;
		const signals = [this._abort.signal, ctx.signal];
		if (isAborted(signals)) {
			throw abortError(); // gar nicht erst anfragen
		}
		// Mit Debug-Ausgabe greift der Node in die Konsole ein – nur, solange dieser eine Aufruf läuft, nicht
		// während des Wartens auf eine Freigabe.
		const run = s.debug
			? withRedactedConsole(
					[...this._confidential(call.client.config.bankingInformation), ...(call.secrets || [])],
					(hide) => {
						this._hide = hide;
						return fn();
					},
					() =>
						this.log(
							'warn',
							'FinTS: Während der Debug-Ausgabe hat anderer Code die Konsole von Node-RED ersetzt. PIN und TAN können ' +
								'deshalb ungeschwärzt im Log stehen; bitte das Log prüfen und die Debug-Option wieder ausschalten.',
						),
				)
			: Promise.resolve().then(fn);
		let failure = null; // Fehler des Aufrufs selbst, im Unterschied zu Zeitüberschreitung und Abbruch
		const answer = run.catch((err) => {
			failure = { err };
			throw err;
		});
		try {
			return await race(
				answer,
				this._requestTimeoutMs(),
				signals,
				`Die Bank hat nicht innerhalb von ${s.requestTimeout} Sekunden geantwortet`,
				call.batch,
			);
		} catch (err) {
			if (!failure || failure.err !== err) {
				// Aufgegeben, nicht gescheitert. Das gilt auch, wenn die Antwort im selben Augenblick
				// eintrifft wie der Abbruch: Sie wird dann als verspätet ausgewertet, nicht verworfen.
				this._abandon(answer, call);
			}
			throw err;
		}
	}

	/**
	 * Vermerkt einen Bankaufruf, auf dessen Antwort niemand mehr wartet. Bis die Bank geantwortet hat,
	 * beginnt für diesen Zugang kein neuer Aufruf (_waitForAbandoned); die verspätete Antwort wird
	 * noch ausgewertet (_lateResponse). Aufträge, die noch nicht begonnen haben, gehen nicht mehr hinaus.
	 */
	_abandon(answer, call) {
		if (call.batch) {
			call.batch.stop();
		}
		const key = this._key;
		const previous = abandonedCalls.get(key);
		const entry = {
			done: null,
			// forgotten: Der Bankzugang wurde inzwischen gelöscht (forget), es wird nichts mehr abgelegt.
			shared: previous ? previous.shared : { forgotten: false },
		};
		entry.done = Promise.allSettled([previous && previous.done, answer]).then(([, result]) => {
			if (abandonedCalls.get(key) === entry) {
				abandonedCalls.delete(key);
			}
			if (entry.shared.forgotten || result.status !== 'fulfilled') {
				return; // Bankzugang gelöscht, oder der Aufruf endete mit einer Ausnahme: nichts auszuwerten
			}
			try {
				this._lateResponse(call, result.value);
			} catch (err) {
				this.log('warn', `FinTS: Eine verspätete Antwort der Bank ließ sich nicht auswerten: ${err && err.message ? err.message : err}`);
			}
		});
		abandonedCalls.set(key, entry);
	}

	/**
	 * Wartet, bis eine noch offene frühere Anfrage dieses Zugangs beantwortet ist – höchstens so lange
	 * wie auf eine Anfrage selbst. So laufen nie zwei Dialoge gleichzeitig, und eine verspätet
	 * abgelehnte Anmeldung ist bekannt, bevor die Anmeldesperre geprüft wird.
	 */
	async _waitForAbandoned(ctx) {
		const entry = abandonedCalls.get(this._key);
		if (!entry) {
			return;
		}
		await race(
			entry.done,
			this._requestTimeoutMs(),
			[this._abort.signal, ctx.signal],
			'Die Bank hat eine frühere Anfrage noch nicht beantwortet. Solange sie offen ist, gibt es keine neue Anfrage.',
		);
	}

	/**
	 * Die Bank hat auf einen verlassenen Aufruf doch noch geantwortet. Das Ergebnis braucht niemand
	 * mehr. Wichtig ist nur, ob sie dabei die Anmeldung abgelehnt hat: Das muss die Anmeldesperre
	 * erfahren, sonst gäbe es mit dem nächsten Auslöser einen weiteren Versuch.
	 */
	_lateResponse({ client, operation, challenged, sentWith }, response) {
		if (this._forgotten) {
			return;
		}
		const state = this._loadState();
		if (this._client === client) {
			state.bankingInformation = client.config.bankingInformation;
		}
		if (response && response.success === false && this._looksLikeAuthFailure(response, client, !!challenged)) {
			// Setzt die Sperre, bevor abgelegt wird: Sie greift auch, wenn das Ablegen scheitert.
			this._registerAuthFailure(state, new BankError(LABELS[operation], response.bankAnswers), sentWith);
		} else {
			try {
				this._adoptKnownAuthFailures(state); // wie vor jedem Speichern
			} catch (_err) {
				// Ablage nicht lesbar: Dann scheitert gleich auch das Speichern, und _persist meldet es.
			}
			this._persist(true);
		}
	}

	/**
	 * Wiederholt, solange die Bank eine Freigabe verlangt.
	 * App-Freigabe (entkoppelt): Status in den von der Bank genannten Abständen abfragen.
	 * Klassische TAN: auf die Eingabe warten und einreichen.
	 */
	async _awaitApproval(ctx, call, firstResponse, resume) {
		const { client, operation, batch } = call;
		let response = firstResponse;
		let challenged = false;
		let announced = false; // eine Freigabe ist angefordert und noch nicht als erteilt gemeldet
		const approved = () => {
			if (announced) {
				announced = false;
				ctx.notify({ state: 'approved', operation });
			}
		};
		if (batch) {
			// Gleich mit dem ersten erledigten Auftrag, nicht erst, wenn alle Konten abgerufen sind – und vor der
			// Meldung des Fortschritts, die dazu kommt.
			batch.prependListener('finished', approved);
		}
		let lastReference = null;
		let polls = 0;
		let waitedMs = 0;
		const timeoutMs = Math.max(10, Number(this.settings.approvalTimeout) || 300) * 1000;

		while (response.success && response.requiresTan) {
			challenged = true;
			announced = true;
			const method = client.config.selectedTanMethod;
			const reference = response.tanReference;
			if (!reference) {
				throw new FintsError('BANK', 'Die Bank verlangt eine Freigabe, hat aber keine Auftragsreferenz geliefert');
			}
			const event = clean({
				operation,
				// Der Text der Bank nennt den Anlass nicht immer („Bitte bestätigen Sie den Vorgang …“),
				// deshalb steht er hier: Anmeldung oder Auftrag, dazu die Rückmeldungen der Bank.
				step: this._approvalStep(client),
				challenge: response.tanChallenge,
				tanMethod: method ? { id: method.id, name: method.name } : undefined,
				tanMedia: response.tanMediaName,
				timeoutSeconds: timeoutMs / 1000,
				bankAnswers: (response.bankAnswers || []).map((a) => ({ code: a.code, text: a.text })),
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
				response = await this._bankCall(() => resume(reference), ctx, { ...call, challenged: true });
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
				const tan = String(await ctx.waitForTan(timeoutMs));
				response = await this._bankCall(() => resume(reference, tan), ctx, {
					...call,
					challenged: true,
					secrets: [tan], // die TAN darf wie die PIN nicht in die Debug-Ausgabe
				});
			}
		}
		if (response.success) {
			approved();
		}
		return { response, challenged };
	}

	/**
	 * Wofür die Bank gerade eine Freigabe verlangt: 'login' für die Anmeldung (der Dialog ist noch nicht
	 * eröffnet), 'order' für den Auftrag selbst. Verlangt eine Bank die Freigabe bei jeder Anmeldung,
	 * gewährt sie die Ausnahme für 90 oder 180 Tage nicht; daran kann der Node nichts ändern.
	 */
	_approvalStep(client) {
		const dialog = client.currentDialog;
		if (!dialog || typeof dialog.isInitialized !== 'boolean') {
			return undefined; // internes Feld von lib-fints, siehe _looksLikeAuthFailure
		}
		return dialog.isInitialized ? 'order' : 'login';
	}

	/** Hat die Bank dieser Installation eine Kundensystem-ID zugeteilt? An ihr erkennt sie sie wieder. */
	_hasSystemId(info) {
		return !!info && typeof info.systemId === 'string' && info.systemId !== '' && info.systemId !== '0';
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

	/**
	 * @param {object} state
	 * @param {Error} error
	 * @param {number} [sentWith] Zähler, als die abgelehnte Anmeldung abgeschickt wurde (siehe _call)
	 */
	_registerAuthFailure(state, error, sentWith = 0) {
		// Die Sperre im Arbeitsspeicher gilt sofort, unabhängig davon, ob Lesen und Ablegen gelingen.
		this._blocked = error.message;
		try {
			this._adoptStoredAuthFailures(state); // weitergezählt wird vom höheren Stand aus
		} catch (_err) {
			// Ablage nicht lesbar: Es bleibt beim eigenen Zähler.
		}
		this._adoptCarriedAuthFailures(state);
		state.authFailures = Math.max(state.authFailures || 0, sentWith || 0) + 1;
		const stored = this._persist();
		error.authFailure = true;
		this.log('warn', `FinTS: Anmeldung von der Bank abgelehnt – weitere Versuche sind gesperrt. ${error.message}`);
		if (!stored && !this._forgotten) {
			// Für die nächste Sitzung dieses Zugangs aufheben: Ein Deploy darf die Ablehnung nicht vergessen.
			unsavedAuthFailures.set(this._key, state.authFailures);
			this.log(
				'warn',
				'FinTS: Die Ablehnung ist noch nicht dauerhaft vermerkt. Wird Node-RED neu gestartet, bevor das Speichern wieder gelingt, ist sie vergessen.',
			);
		}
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
			// url: wohin die Anfragen gehen (_requestAddress), nicht die Adresse aus den Bankparametern
			bank: clean({ name: bpd.bankName, blz: bpd.bankId, url: String(this.settings.url), hasSystemId: this._hasSystemId(info) }),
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

module.exports = { BankSession, accountKey, sleep, finTsProductVersion, describeFailure };
