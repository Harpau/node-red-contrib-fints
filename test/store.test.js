'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { JsonFileStore, MemoryStore, safeFileId } = require('../lib/store');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fints-store-test-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('JsonFileStore: legt den Ordner an, schreibt in einem Zug, nur für den Benutzer lesbar und ohne Reste', () => {
	const file = path.join(dir, 'neu', 'stand.json');
	const store = new JsonFileStore(file);
	assert.equal(store.load(), undefined);
	store.save({ version: 1, name: 'Müller' });
	assert.deepEqual(store.load(), { version: 1, name: 'Müller' });
	const first = fs.statSync(file);
	store.save({ version: 2 });
	assert.deepEqual(store.load(), { version: 2 });
	assert.deepEqual(fs.readdirSync(path.dirname(file)), ['stand.json'], 'keine temporäre Datei bleibt liegen');
	if (process.platform !== 'win32') {
		assert.equal(fs.statSync(file).mode & 0o777, 0o600);
		assert.notEqual(fs.statSync(file).ino, first.ino, 'die neue Fassung ist eine neue Datei, die den Namen übernimmt');
	}
});

test('JsonFileStore: scheitert das Schreiben, bleibt kein Rest und die alte Fassung steht noch da', () => {
	const sub = path.join(dir, 'fehler');
	fs.mkdirSync(path.join(sub, 'ordner.json'), { recursive: true });
	assert.throws(() => new JsonFileStore(path.join(sub, 'ordner.json')).save({ a: 1 }));
	assert.deepEqual(fs.readdirSync(sub), ['ordner.json']);
});

test('JsonFileStore: eine beschädigte Datei gilt als nicht vorhanden – außer mit strict', () => {
	for (const damaged of ['{"version": 1, ', '', 'kein JSON']) {
		const file = path.join(dir, 'kaputt.json');
		fs.writeFileSync(file, damaged);
		// So für die Liste der gesehenen Buchungen: Sie wird beim nächsten Speichern ersetzt.
		assert.equal(new JsonFileStore(file).load(), undefined);
		// Für den Stand des Bankzugangs wäre das ein stiller Neuanfang, mit dem die Anmeldesperre verloren ginge.
		const strict = new JsonFileStore(file, { strict: true });
		assert.throws(() => strict.load(), (err) => err.message.includes(file) && /beschädigt/.test(err.message));
		assert.equal(fs.readFileSync(file, 'utf8'), damaged, 'sie bleibt unverändert');
	}
	// Eine fehlende Datei ist auch mit strict der normale Anfang, gültiges JSON kein Fehler.
	assert.equal(new JsonFileStore(path.join(dir, 'fehlt.json'), { strict: true }).load(), undefined);
	fs.writeFileSync(path.join(dir, 'gut.json'), '{"version":1}');
	assert.deepEqual(new JsonFileStore(path.join(dir, 'gut.json'), { strict: true }).load(), { version: 1 });
});

test('JsonFileStore: andere Fehler des Dateisystems werden nicht verschluckt; Löschen ist wiederholbar', () => {
	const file = path.join(dir, 'ordner.json');
	fs.mkdirSync(file);
	assert.throws(() => new JsonFileStore(file).load(), /EISDIR/);
	const store = new JsonFileStore(path.join(dir, 'weg.json'));
	store.save({ a: 1 });
	store.remove();
	store.remove();
	assert.equal(store.load(), undefined);
});

test('MemoryStore gibt Kopien heraus; safeFileId lässt nur Zeichen zu, die in jedem Dateinamen erlaubt sind', () => {
	const store = new MemoryStore({ liste: [1] });
	store.load().liste.push(2);
	assert.deepEqual(store.load(), { liste: [1] });
	assert.equal(safeFileId('a1b2.c3/../x'), 'a1b2_c3____x');
});
