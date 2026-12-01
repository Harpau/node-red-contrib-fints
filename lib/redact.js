'use strict';

const util = require('node:util');
const { AsyncLocalStorage } = require('node:async_hooks');

/**
 * lib-fints schreibt an zwei Stellen auf die Konsole, wo der Node eingreifen muss:
 *
 * - Im Debug-Modus komplette FinTS-Nachrichten per console.log – samt PIN. Solange ein Bankaufruf mit
 *   Debug läuft, werden deshalb alle Konsolenausgaben gefiltert und die übergebenen Geheimnisse durch
 *   *** ersetzt (withRedactedConsole).
 * - Lässt sich ein Umsatzdokument (CAMT oder MT940) nicht lesen, meldet die Bibliothek das nur mit
 *   console.warn und liefert eine leere Liste, als gäbe es keine Buchungen. Solange ein Umsatzabruf
 *   läuft, wird diese Warnung deshalb abgefangen (withParseFailures); der Abruf endet dann mit einem
 *   Fehler statt mit „0 Buchungen“.
 *
 * Beides teilt sich einen Eingriff in die Konsole: Zwei getrennte würden sich beim Zurücksetzen
 * gegenseitig überschreiben, wenn sie nicht in umgekehrter Reihenfolge enden.
 */
const METHODS = ['log', 'info', 'warn', 'error', 'debug'];
const secrets = new Map(); // Geheimnis -> Anzahl laufender Aufrufe
let watchers = 0; // laufende Umsatzabrufe, deren Lesefehler abgefangen werden
let originals = null;

// So beginnt die Warnung von lib-fints (statementInteractionCAMT.js, statementInteractionMT940.js);
// das zweite Argument ist der Fehler. test/session.test.js prüft, dass die Bibliothek sie noch so schreibt.
const PARSE_FAILURE = /^(CAMT|MT940) parsing failed/;
// Der Abruf, zu dem eine Warnung gehört: Zwei Bankzugänge können gleichzeitig abrufen.
const watching = new AsyncLocalStorage();

// FinTS maskiert die Zeichen ? + : ' @ mit einem vorangestellten Fragezeichen.
function finTsEscape(value) {
	return String(value).replace(/[?+:'@]/g, '?$&');
}

function redact(text) {
	let result = text;
	// Die längsten zuerst: Beginnt die TAN mit der PIN, bliebe sonst der Rest der TAN stehen.
	const ordered = [...secrets.keys()].sort((a, b) => b.length - a.length);
	for (const secret of ordered) {
		result = result.split(secret).join('***');
	}
	return result;
}

/** Vermerkt einen Lesefehler beim laufenden Umsatzabruf. @returns {boolean} ob die Ausgabe damit erledigt ist */
function catchParseFailure(args) {
	const failures = watching.getStore();
	if (!failures || typeof args[0] !== 'string' || !PARSE_FAILURE.test(args[0])) {
		return false;
	}
	const error = args[1];
	failures.push(redact(String(error && error.message ? error.message : args[0])));
	return true;
}

function patch() {
	if (originals) {
		return;
	}
	originals = {};
	for (const method of METHODS) {
		const original = console[method];
		originals[method] = original;
		console[method] = (...args) => {
			if (method === 'warn' && catchParseFailure(args)) {
				return;
			}
			if (secrets.size === 0) {
				original.apply(console, args); // nichts zu schwärzen: unverändert weiterreichen
				return;
			}
			original.call(console, redact(util.format(...args)));
		};
	}
}

function unpatch() {
	if (!originals || secrets.size > 0 || watchers > 0) {
		return;
	}
	for (const method of METHODS) {
		console[method] = originals[method];
	}
	originals = null;
}

async function withRedactedConsole(values, fn) {
	const list = [];
	for (const value of values) {
		if (value === undefined || value === null || String(value) === '') {
			continue;
		}
		for (const variant of new Set([String(value), finTsEscape(value)])) {
			list.push(variant);
			secrets.set(variant, (secrets.get(variant) || 0) + 1);
		}
	}
	patch();
	try {
		return await fn();
	} finally {
		for (const variant of list) {
			const count = (secrets.get(variant) || 1) - 1;
			if (count <= 0) {
				secrets.delete(variant);
			} else {
				secrets.set(variant, count);
			}
		}
		unpatch();
	}
}

/**
 * Führt fn aus und sammelt die Lesefehler, die lib-fints währenddessen nur auf die Konsole schreibt.
 * Die Warnung selbst erscheint dann nicht mehr; der Aufrufer meldet den Fehler.
 * @param {() => Promise<any>} fn
 * @returns {Promise<{value: any, failures: string[]}>} failures: die Meldungen der Bibliothek
 */
async function withParseFailures(fn) {
	const failures = [];
	watchers += 1;
	patch();
	try {
		const value = await watching.run(failures, fn);
		return { value, failures };
	} finally {
		watchers -= 1;
		unpatch();
	}
}

module.exports = { withRedactedConsole, withParseFailures, finTsEscape };
