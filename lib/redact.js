'use strict';

const util = require('node:util');

/**
 * Im Debug-Modus schreibt lib-fints komplette FinTS-Nachrichten per console.log. PIN und TAN lässt die
 * Bibliothek darin seit 1.5.4 selbst weg; darauf verlässt sich der Node nicht. Solange ein Bankaufruf mit
 * Debug läuft, filtert er alle Konsolenausgaben und ersetzt die übergebenen Werte durch ***: PIN und TAN,
 * dazu Benutzerkennung, Kunden-ID und Produkt-ID, an denen sich erkennen ließe, wer ein Debug-Log
 * weitergibt, und die Kundensystem-ID, an der die Bank die Installation wiedererkennt (withRedactedConsole).
 *
 * Grenze: Ersetzt anderer Code im selben Prozess die Konsole, während dieser Eingriff besteht, kann er ihn
 * verdrängen. Dann ist die Schwärzung nicht mehr sicher. Verhindern lässt sich das von hier aus nicht; der
 * Eingriff besteht deshalb nur, solange ein Bankaufruf mit Debug läuft, er nimmt beim Zurücksetzen nichts
 * Fremdes mit, und withRedactedConsole meldet, wenn die Konsole am Ende nicht mehr die eigene war.
 *
 * Ohne Debug-Ausgabe bleibt die Konsole unberührt. Bis lib-fints 1.5.3 fing der Node hier auch eine Warnung
 * ab, mit der die Bibliothek unlesbare Umsätze meldete; seit 1.6.0 stehen solche Fehler in der Antwort
 * (siehe _exchangeError in lib/session.js).
 */
const METHODS = ['log', 'info', 'warn', 'error', 'debug'];
const secrets = new Map(); // Geheimnis -> Anzahl laufender Aufrufe
let originals = null; // was vor dem Eingriff in der Konsole stand
let wrappers = null; // die eigenen Ersatzfunktionen

// FinTS maskiert die Zeichen ? + : ' @ mit einem vorangestellten Fragezeichen.
function finTsEscape(value) {
	return String(value).replace(/[?+:'@]/g, '?$&');
}

function replaceEach(text, values) {
	let result = text;
	// Die längsten zuerst: Beginnt die TAN mit der PIN, bliebe sonst der Rest der TAN stehen.
	const ordered = [...values].sort((a, b) => b.length - a.length);
	for (const value of ordered) {
		result = result.split(value).join('***');
	}
	return result;
}

function redact(text) {
	return replaceEach(text, secrets.keys());
}

/** Die Schreibweisen eines Werts, die in einer Ausgabe stehen können: er selbst und wie FinTS ihn maskiert. */
function variants(value) {
	if (value === undefined || value === null || String(value) === '') {
		return [];
	}
	return [...new Set([String(value), finTsEscape(value)])];
}

/**
 * Ersetzt die übergebenen Werte in einem Text durch ***. Für Text, der nicht über die Konsole läuft, etwa
 * ein Zitat aus einer Antwort der Bank in einer Fehlermeldung.
 * @param {string} text
 * @param {Array<string|undefined|null>} values
 */
function redactValues(text, values) {
	return replaceEach(String(text), values.flatMap(variants));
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
	if (!originals || secrets.size > 0) {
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
 * @param {(hide: (value: string) => void) => Promise<any>} fn bekommt eine Funktion, mit der sich während des
 *   Aufrufs weitere Werte schwärzen lassen; danach ist sie wirkungslos
 * @param {() => void} [onDisplaced] wird aufgerufen, wenn am Ende nicht mehr der eigene Eingriff in der
 *   Konsole stand: Dann hat anderer Code sie ersetzt, und die Ausgabe war womöglich nicht gefiltert.
 */
async function withRedactedConsole(values, fn, onDisplaced) {
	const list = [];
	let active = true;
	const hide = (value) => {
		if (!active) {
			return;
		}
		for (const variant of variants(value)) {
			list.push(variant);
			secrets.set(variant, (secrets.get(variant) || 0) + 1);
		}
	};
	values.forEach(hide);
	patch();
	try {
		return await fn(hide);
	} finally {
		active = false;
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

module.exports = { withRedactedConsole, redactValues, finTsEscape };
