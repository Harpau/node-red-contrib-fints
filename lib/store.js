'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Kleine JSON-Datei als dauerhafter Speicher (Bankparameter, bereits gesehene Buchungen).
 * Geschrieben wird atomar (erst temporäre Datei, dann umbenennen) und nur für den
 * Benutzer lesbar, weil Kontonummern und Namen darin stehen.
 */
class JsonFileStore {
	constructor(file) {
		this.file = file;
	}

	load() {
		let text;
		try {
			text = fs.readFileSync(this.file, 'utf8');
		} catch (err) {
			if (err.code === 'ENOENT') {
				return undefined;
			}
			throw err;
		}
		try {
			return JSON.parse(text);
		} catch (_err) {
			// Beschädigte Datei: wie "nicht vorhanden" behandeln, sie wird beim nächsten Speichern ersetzt.
			return undefined;
		}
	}

	save(data) {
		const dir = path.dirname(this.file);
		fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
		const tmp = `${this.file}.${process.pid}.tmp`;
		fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
		fs.renameSync(tmp, this.file);
	}

	remove() {
		try {
			fs.unlinkSync(this.file);
		} catch (err) {
			if (err.code !== 'ENOENT') {
				throw err;
			}
		}
	}
}

/** Speicher nur im Arbeitsspeicher, für Tests. */
class MemoryStore {
	constructor(initial) {
		this.data = initial;
	}
	load() {
		return this.data === undefined ? undefined : JSON.parse(JSON.stringify(this.data));
	}
	save(data) {
		this.data = JSON.parse(JSON.stringify(data));
	}
	remove() {
		this.data = undefined;
	}
}

function safeFileId(id) {
	return String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
}

module.exports = { JsonFileStore, MemoryStore, safeFileId };
