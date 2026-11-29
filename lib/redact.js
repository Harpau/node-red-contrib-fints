'use strict';

const util = require('node:util');

/**
 * lib-fints schreibt im Debug-Modus komplette FinTS-Nachrichten per console.log – samt PIN.
 * Solange ein Bankaufruf mit Debug läuft, werden deshalb alle Konsolenausgaben gefiltert
 * und die übergebenen Geheimnisse durch *** ersetzt.
 */
const METHODS = ['log', 'info', 'warn', 'error', 'debug'];
const secrets = new Map(); // Geheimnis -> Anzahl laufender Aufrufe
let originals = null;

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

function patch() {
	if (originals) {
		return;
	}
	originals = {};
	for (const method of METHODS) {
		const original = console[method];
		originals[method] = original;
		console[method] = (...args) => original.call(console, redact(util.format(...args)));
	}
}

function unpatch() {
	if (!originals || secrets.size > 0) {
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

module.exports = { withRedactedConsole, finTsEscape };
