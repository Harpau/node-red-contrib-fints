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

/**
 * Wandelt eine Eingabe (Date, Millisekunden, "YYYY-MM-DD", ISO-Text) in einen Kalendertag um.
 * Ungültige Angaben melden den Code CONFIG wie andere unbrauchbare Angaben auch.
 */
function parseDay(value, label) {
	if (typeof value === 'string') {
		const text = value.trim();
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
		if (match) {
			const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
			if (date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3])) {
				return text;
			}
			throw new FintsError('CONFIG', `${label}: „${value}“ ist kein gültiges Datum`);
		}
		const parsed = new Date(text);
		if (text !== '' && !Number.isNaN(parsed.getTime())) {
			return localDay(parsed);
		}
		throw new FintsError('CONFIG', `${label}: „${value}“ ist kein gültiges Datum (erwartet z. B. 2026-01-31)`);
	}
	if (typeof value === 'number' && Number.isFinite(value)) {
		return localDay(new Date(value));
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

/**
 * Merkt sich, welche Buchungen schon ausgegeben wurden.
 * Aufbau der Datei: { version, accounts: { <Konto>: { ids: { <id>: <Buchungstag> } } } }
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
	 * @returns {{fresh: object[], firstRun: boolean, commit: () => void}} fresh sind die noch nicht
	 * gesehenen Buchungen; commit() merkt sich alle übergebenen Buchungen dauerhaft.
	 */
	check(accountKey, transactions, options = {}) {
		const data = this._load();
		const entry = data.accounts[accountKey];
		const firstRun = !entry;
		const known = (entry && entry.ids) || {};
		let fresh = transactions.filter((tx) => !Object.hasOwn(known, tx.id));
		if (firstRun && options.skipFirst) {
			fresh = [];
		}
		const commit = () => {
			const current = this._load();
			const ids = (current.accounts[accountKey] && current.accounts[accountKey].ids) || {};
			for (const tx of transactions) {
				ids[tx.id] = tx.bookingDate || '';
			}
			const limit = daysAgo(this.keepDays);
			for (const [id, day] of Object.entries(ids)) {
				if (day && day < limit) {
					delete ids[id];
				}
			}
			current.accounts[accountKey] = { ids };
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
