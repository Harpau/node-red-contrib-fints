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
 *   console.warn und liefert eine leere Liste, als gäbe es keine Buchungen. Solange ein Bankaufruf eines
 *   Umsatzabrufs läuft, wird diese Warnung deshalb abgefangen (withParseFailures); der Abruf endet dann
 *   mit einem Fehler statt mit „0 Buchungen“.
 *
 * Beides teilt sich einen Eingriff in die Konsole: Zwei getrennte würden sich beim Zurücksetzen
 * gegenseitig überschreiben, wenn sie nicht in umgekehrter Reihenfolge enden.
 *
 * Grenze: Ersetzt anderer Code im selben Prozess die Konsole, während dieser Eingriff besteht, kann er ihn
 * verdrängen. Dann ist weder die Schwärzung noch das Abfangen sicher. Verhindern lässt sich das von hier
 * aus nicht; der Eingriff besteht deshalb nur, solange ein Bankaufruf läuft, er nimmt beim Zurücksetzen
 * nichts Fremdes mit, und withRedactedConsole meldet, wenn die Konsole am Ende nicht mehr die eigene war.
 */
const METHODS = ['log', 'info', 'warn', 'error', 'debug'];
const secrets = new Map(); // Geheimnis -> Anzahl laufender Aufrufe
let watchers = 0; // laufende Bankaufrufe, deren Lesefehler abgefangen werden
let originals = null; // was vor dem Eingriff in der Konsole stand
let wrappers = null; // die eigenen Ersatzfunktionen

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
	wrappers = {};
	for (const method of METHODS) {
		const original = console[method];
		const wrapper = (...args) => {
			if (method === 'warn' && catchParseFailure(args)) {
				return;
			}
			if (secrets.size === 0) {
				original.apply(console, args); // nichts zu schwärzen: unverändert weiterreichen
				return;
			}
			original.call(console, redact(util.format(...args)));
		};
		originals[method] = original;
		wrappers[method] = wrapper;
		console[method] = wrapper;
	}
}

/** Steht in der Konsole nicht mehr der eigene Eingriff, obwohl er bestehen müsste? */
function displaced() {
	return !!wrappers && METHODS.some((method) => console[method] !== wrappers[method]);
}

function unpatch() {
	if (!originals || secrets.size > 0 || watchers > 0) {
		return;
	}
	for (const method of METHODS) {
		// Nur zurücksetzen, was noch der eigene Eingriff ist. Hat anderer Code die Konsole inzwischen selbst
		// ersetzt, ginge sonst dessen Eingriff verloren – oder einer, den er schon entfernt hat, lebte wieder auf.
		if (console[method] === wrappers[method]) {
			console[method] = originals[method];
		}
	}
	originals = null;
	wrappers = null;
}

/**
 * Führt fn aus und ersetzt währenddessen die übergebenen Werte in allen Konsolenausgaben durch ***.
 * @param {Array<string|undefined|null>} values PIN, TAN und was sonst nicht ins Log gehört
 * @param {() => Promise<any>} fn
 * @param {() => void} [onDisplaced] wird aufgerufen, wenn am Ende nicht mehr der eigene Eingriff in der
 *   Konsole stand: Dann hat anderer Code sie ersetzt, und die Ausgabe war womöglich nicht gefiltert.
 */
async function withRedactedConsole(values, fn, onDisplaced) {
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
		const lost = displaced();
		for (const variant of list) {
			const count = (secrets.get(variant) || 1) - 1;
			if (count <= 0) {
				secrets.delete(variant);
			} else {
				secrets.set(variant, count);
			}
		}
		unpatch();
		if (lost && typeof onDisplaced === 'function') {
			onDisplaced();
		}
	}
}

/**
 * Führt fn aus und sammelt in failures die Lesefehler, die lib-fints währenddessen nur auf die Konsole
 * schreibt. Die Warnung selbst erscheint dann nicht mehr; der Aufrufer meldet den Fehler.
 * @param {string[]} failures nimmt die Meldungen der Bibliothek auf
 * @param {() => Promise<any>} fn
 * @returns {Promise<any>} das Ergebnis von fn
 */
async function withParseFailures(failures, fn) {
	watchers += 1;
	patch();
	try {
		return await watching.run(failures, fn);
	} finally {
		watchers -= 1;
		unpatch();
	}
}

module.exports = { withRedactedConsole, withParseFailures, finTsEscape };
