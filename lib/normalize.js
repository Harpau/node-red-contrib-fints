'use strict';

const crypto = require('node:crypto');
const { FintsError } = require('./errors');

const berlinParts = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Berlin',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});

function pad(n) {
	return String(n).padStart(2, '0');
}

/**
 * Kalendertag (YYYY-MM-DD) eines Datums aus lib-fints.
 *
 * Die Bibliothek erzeugt Datumswerte je nach Quelle unterschiedlich: Mitternacht UTC
 * (FinTS-Datumsfelder), Mitternacht Ortszeit (MT940), 12 Uhr Ortszeit (CAMT ohne Zeitzone)
 * oder ein exakter Zeitpunkt (CAMT mit Zeitzone). Damit der Tag unabhängig von der Zeitzone
 * des Servers stimmt, wird das jeweils passende Raster verwendet; echte Zeitpunkte werden
 * in deutscher Zeit gelesen.
 */
function toDateString(value) {
	if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
		return undefined;
	}
	const onUtcMidnight =
		value.getUTCHours() === 0 &&
		value.getUTCMinutes() === 0 &&
		value.getUTCSeconds() === 0 &&
		value.getUTCMilliseconds() === 0;
	if (onUtcMidnight) {
		return value.toISOString().slice(0, 10);
	}
	const hour = value.getHours();
	if ((hour === 0 || hour === 12) && value.getMinutes() === 0 && value.getSeconds() === 0) {
		return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
	}
	const parts = Object.fromEntries(berlinParts.formatToParts(value).map((p) => [p.type, p.value]));
	return `${parts.year}-${parts.month}-${parts.day}`;
}

function localDay(date) {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Schreibweisen eines Tages, die nur eine Lesart haben. Alles andere wird abgewiesen: new Date() läse
// „01.02.2026“ als 2. Januar und „5“ als 1. Mai 2001, ohne dass es jemandem auffiele.
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;
const GERMAN_DAY = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
// Ein Zeitstempel vor dem Jahr 2000 ist keiner in Millisekunden, sondern einer in Sekunden oder etwas anderes.
const FIRST_TIMESTAMP = Date.UTC(2000, 0, 1);

/** YYYY-MM-DD, wenn es den Tag im Kalender gibt, sonst undefined. */
function calendarDay(year, month, day) {
	const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
	const exists = date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
	return exists ? `${year}-${pad(Number(month))}-${pad(Number(day))}` : undefined;
}

/**
 * Wandelt eine Eingabe in einen Kalendertag um: "YYYY-MM-DD", "TT.MM.JJJJ", ein ISO-Zeitpunkt, ein Date oder
 * ein Zeitstempel in Millisekunden. Zeitpunkte gelten in der Zeitzone des Servers.
 * Ungültige Angaben melden den Code CONFIG wie andere unbrauchbare Angaben auch.
 */
function parseDay(value, label) {
	if (typeof value === 'string') {
		const text = value.trim();
		const german = GERMAN_DAY.exec(text);
		const iso = ISO_DAY.exec(text) || ISO_TIME.exec(text);
		if (!german && !iso) {
			throw new FintsError('CONFIG', `${label}: „${value}“ ist kein gültiges Datum (erwartet z. B. 2026-01-31 oder 31.01.2026)`);
		}
		const day = german ? calendarDay(german[3], german[2], german[1]) : calendarDay(iso[1], iso[2], iso[3]);
		if (day && ISO_TIME.test(text)) {
			// Mit Zeitzone kann der Zeitpunkt hier auf einen anderen Tag fallen als in der Angabe.
			const moment = new Date(text.replace(' ', 'T').replace(',', '.'));
			if (!Number.isNaN(moment.getTime())) {
				return localDay(moment);
			}
		} else if (day) {
			return day;
		}
		throw new FintsError('CONFIG', `${label}: „${value}“ ist kein gültiges Datum`);
	}
	if (typeof value === 'number' && Number.isFinite(value)) {
		const moment = new Date(value);
		if (value < FIRST_TIMESTAMP || Number.isNaN(moment.getTime())) {
			throw new FintsError('CONFIG', `${label}: ${value} ist kein gültiger Zeitstempel (erwartet in Millisekunden, wie Date.now() ihn liefert)`);
		}
		return localDay(moment);
	}
	if (value instanceof Date && !Number.isNaN(value.getTime())) {
		return localDay(value);
	}
	throw new FintsError('CONFIG', `${label}: Datum fehlt oder ist ungültig`);
}

/**
 * Date-Objekt für einen Kalendertag, wie lib-fints es zum Senden braucht. Die Bibliothek
 * liest das Datum in UTC aus; 12 Uhr UTC ergibt deshalb in jeder Zeitzone den gewollten Tag.
 */
function dayToDate(day) {
	const [year, month, date] = day.split('-').map(Number);
	return new Date(Date.UTC(year, month - 1, date, 12));
}

function daysAgo(days, now = new Date()) {
	const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12);
	return localDay(date);
}

function round2(value) {
	return Math.round(Number(value) * 100) / 100;
}

function clean(object) {
	const result = {};
	for (const [key, value] of Object.entries(object)) {
		if (value === undefined || value === null) {
			continue;
		}
		if (typeof value === 'string') {
			const trimmed = value.trim();
			if (trimmed === '') {
				continue;
			}
			result[key] = trimmed;
		} else {
			result[key] = value;
		}
	}
	return result;
}

/** Banken füllen leere Referenzfelder mit Platzhaltern; die sind keine Auskunft. */
function meaningful(value) {
	if (typeof value !== 'string') {
		return undefined;
	}
	const text = value.trim();
	return text === '' || text === 'NOTPROVIDED' || text === 'NONREF' ? undefined : text;
}

/**
 * FinTS liefert keine eindeutige Buchungs-ID. Die ID wird deshalb aus den Feldern der Buchung
 * berechnet. Zwei völlig gleiche Buchungen am selben Tag erhalten eine laufende Nummer;
 * weil immer ganze Tage abgerufen werden, bleibt diese Nummer von Abruf zu Abruf gleich.
 */
function assignIds(transactions) {
	const counts = new Map();
	for (const tx of transactions) {
		const fields = [
			tx.iban || tx.accountNumber,
			tx.bookingDate,
			tx.valueDate,
			tx.amount.toFixed(2),
			tx.currency,
			tx.name,
			tx.counterpartAccount,
			tx.purpose,
			tx.endToEndReference,
			tx.mandateReference,
			tx.bankReference,
			tx.customerReference,
			tx.primeNotesNumber,
			tx.transactionCode,
		].map((v) => (v === undefined || v === null ? '' : String(v)));
		const base = crypto.createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 32);
		const count = (counts.get(base) || 0) + 1;
		counts.set(base, count);
		tx.id = count === 1 ? base : `${base}-${count}`;
	}
	return transactions;
}

/** Bringt die Kontoauszüge von lib-fints in eine flache, JSON-taugliche Liste von Buchungen. */
function normalizeTransactions(statements, account) {
	const result = [];
	for (const statement of statements || []) {
		const currency =
			(statement.closingBalance && statement.closingBalance.currency) ||
			(statement.openingBalance && statement.openingBalance.currency) ||
			account.currency ||
			'EUR';
		for (const t of statement.transactions || []) {
			const bookingDate = toDateString(t.entryDate) || toDateString(t.valueDate);
			const endToEnd = meaningful(t.e2eReference);
			const customerReference = meaningful(t.customerReference);
			const tx = clean({
				iban: account.iban,
				accountNumber: account.accountNumber,
				bookingDate,
				valueDate: toDateString(t.valueDate) || bookingDate,
				amount: round2(t.amount),
				currency,
				name: t.remoteName,
				counterpartAccount: t.remoteAccountNumber,
				counterpartBank: t.remoteBankId,
				purpose: t.purpose,
				bookingText: t.bookingText,
				endToEndReference: endToEnd,
				mandateReference: t.mandateReference,
				creditorId: t.remoteIdentifier,
				bankReference: meaningful(t.bankReference),
				customerReference: customerReference === endToEnd ? undefined : customerReference,
				transactionCode: t.transactionCode,
				primeNotesNumber: t.primeNotesNr,
				additionalInformation: t.additionalInformation === t.bookingText ? undefined : t.additionalInformation,
			});
			result.push(tx);
		}
	}
	return assignIds(result);
}

/** Schlusssaldo des jüngsten Auszugs, falls die Bank einen mitliefert. */
function lastBalance(statements) {
	let best;
	for (const statement of statements || []) {
		const balance = statement.closingBalance;
		if (!balance || typeof balance.value !== 'number' || Number.isNaN(balance.value)) {
			continue;
		}
		const date = toDateString(balance.date);
		if (!best || (date && (!best.date || date >= best.date))) {
			best = clean({ amount: round2(balance.value), currency: balance.currency, date });
		}
	}
	return best;
}

/** Der frühere zweier Tage (YYYY-MM-DD); fehlt einer, der andere. */
function earlier(a, b) {
	if (!a || !b) {
		return a || b;
	}
	return a < b ? a : b;
}

/**
 * Merkt sich, welche Buchungen schon ausgegeben wurden.
 * Aufbau der Datei: { version, accounts: { <Konto>: { ids: { <id>: <Buchungstag> }, from } } }
 * from ist der früheste Tag, ab dem dieses Konto je abgerufen wurde. Die Angabe gibt es seit 0.2.5: In einer
 * Liste, die eine frühere Fassung abgelegt hat, fehlt sie bis zum nächsten Abruf; frühere Fassungen lesen eine
 * Liste mit ihr wie bisher.
 */
class SeenTracker {
	constructor(store, keepDays = 800) {
		this.store = store;
		this.keepDays = keepDays;
	}

	_load() {
		const data = this.store.load();
		if (data === undefined) {
			return { version: 1, accounts: {} }; // noch nie etwas gemerkt
		}
		if (!data || data.version !== 1 || typeof data.accounts !== 'object' || data.accounts === null || Array.isArray(data.accounts)) {
			// Kein stiller Neuanfang: Damit gälten alle Buchungen wieder als neu, oder sie würden mit
			// „beim ersten Abruf nur merken“ verschluckt.
			throw new Error(
				`Die Liste der bereits ausgegebenen Buchungen${this.store.file ? ` (${this.store.file})` : ''} hat nicht den erwarteten Aufbau. ` +
					'Sie bleibt unverändert; bitte prüfen und, wenn sie nicht zu retten ist, löschen.',
			);
		}
		return data;
	}

	/** Lässt sich die Liste lesen? Wirft sonst, ohne etwas zu ändern. */
	verify() {
		this._load();
	}

	/**
	 * @param {string} accountKey
	 * @param {object[]} transactions
	 * @param {object} [options]
	 * @param {boolean} [options.skipFirst] den Bestand nur merken: beim ersten Abruf alles, und wird der
	 *   Zeitraum später nach hinten vergrößert, was vor dem bisher frühesten Tag liegt
	 * @param {string} [options.from] erster Tag des Abrufs (YYYY-MM-DD)
	 * @returns {{fresh: object[], firstRun: boolean, commit: () => void}} fresh sind die noch nicht
	 * gesehenen Buchungen; commit() merkt sich alle übergebenen Buchungen dauerhaft.
	 */
	check(accountKey, transactions, options = {}) {
		const data = this._load();
		const entry = data.accounts[accountKey];
		const firstRun = !entry;
		const { ids: known = {}, from } = entry || {};
		const fresh = transactions.filter((tx) => {
			if (Object.hasOwn(known, tx.id)) {
				return false;
			}
			const stock = firstRun || (from && tx.bookingDate && tx.bookingDate < from);
			return !(options.skipFirst && stock);
		});
		const commit = () => {
			const current = this._load();
			const before = current.accounts[accountKey] || {};
			const ids = before.ids || {};
			let from = before.from;
			if (options.from) {
				// Kennt die Liste den frühesten Tag noch nicht (abgelegt vor 0.2.5), zählt auch die älteste Buchung darin.
				const oldest = before.from ? undefined : Object.values(ids).reduce((min, day) => earlier(min, day), undefined);
				from = earlier(earlier(from, oldest), options.from);
			}
			for (const tx of transactions) {
				ids[tx.id] = tx.bookingDate || '';
			}
			// Was dieser Abruf umfasst, bleibt in jedem Fall gemerkt: Bei einem Zeitraum von mehr als keepDays Tagen
			// kämen die ältesten Buchungen sonst jedes Mal wieder.
			const limit = earlier(daysAgo(this.keepDays), options.from);
			for (const [id, day] of Object.entries(ids)) {
				if (day && day < limit) {
					delete ids[id];
				}
			}
			current.accounts[accountKey] = clean({ ids, from });
			this.store.save(current);
		};
		return { fresh, firstRun, commit };
	}
}

module.exports = {
	clean,
	toDateString,
	parseDay,
	dayToDate,
	daysAgo,
	normalizeTransactions,
	lastBalance,
	SeenTracker,
};
