'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Kleine JSON-Datei als dauerhafter Speicher (Bankparameter, bereits gesehene Buchungen).
 *
 * Geschrieben wird nur für den Benutzer lesbar, weil Kontonummern und Namen darin stehen, und so, dass
 * nach einem Absturz oder Stromausfall entweder die alte oder die neue Fassung vollständig dasteht: erst
 * eine temporäre Datei, auf die Platte gezwungen (fsync), dann umbenennen.
 */
class JsonFileStore {
	/**
	 * @param {string} file
	 * @param {{strict?: boolean}} [options] strict: Eine beschädigte Datei ist ein Fehler. Ohne die Angabe
	 *   gilt sie als „nicht vorhanden“ und wird beim nächsten Speichern ersetzt. Das genügt für die Liste
	 *   der gesehenen Buchungen; beim Stand des Bankzugangs ginge so die Anmeldesperre verloren.
	 */
	constructor(file, options = {}) {
		this.file = file;
		this.strict = !!options.strict;
	}

	/** @returns {any} der Inhalt, oder undefined, wenn es die Datei nicht gibt */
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
			if (this.strict) {
				throw new Error(
					`Die Datei ${this.file} ist beschädigt (kein gültiges JSON). Sie bleibt unverändert; bitte prüfen und, ` +
						'wenn sie nicht zu retten ist, löschen.',
				);
			}
			// Beschädigte Datei: wie "nicht vorhanden" behandeln, sie wird beim nächsten Speichern ersetzt.
			return undefined;
		}
	}

	save(data) {
		const dir = path.dirname(this.file);
		fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
		const tmp = `${this.file}.${process.pid}.tmp`;
		try {
			const fd = fs.openSync(tmp, 'w', 0o600);
			try {
				fs.writeFileSync(fd, JSON.stringify(data));
				fs.fsyncSync(fd);
			} finally {
				fs.closeSync(fd);
			}
			fs.renameSync(tmp, this.file);
		} catch (err) {
			try {
				fs.unlinkSync(tmp);
			} catch (_err) {
				// es gab sie nicht mehr oder noch nicht
			}
			throw err;
		}
		// Auch der Eintrag im Verzeichnis soll einen Stromausfall überstehen. Nicht jedes System erlaubt das.
		try {
			const fd = fs.openSync(dir, 'r');
			try {
				fs.fsyncSync(fd);
			} finally {
				fs.closeSync(fd);
			}
		} catch (_err) {
			// etwa unter Windows
		}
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
