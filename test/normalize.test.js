'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { toDateString, parseDay, dayToDate, daysAgo, normalizeTransactions, lastBalance, SeenTracker } = require('../lib/normalize');
const { MemoryStore } = require('../lib/store');

test('toDateString: liest jedes Datumsraster der Bibliothek als richtigen Kalendertag', () => {
	assert.equal(toDateString(new Date('2026-03-29')), '2026-03-29'); // FinTS-Datumsfeld: Mitternacht UTC
	assert.equal(toDateString(new Date('2026-03-29T00:00')), '2026-03-29'); // MT940: Mitternacht Ortszeit
	assert.equal(toDateString(new Date('2026-03-29T12:00:00')), '2026-03-29'); // CAMT: 12 Uhr Ortszeit
	assert.equal(toDateString(new Date('2026-01-22T00:00:00+01:00')), '2026-01-22'); // CAMT mit Zeitzone
	assert.equal(toDateString(new Date('2026-07-01T23:30:00+02:00')), '2026-07-01'); // Zeitpunkt, deutsche Zeit
	assert.equal(toDateString(new Date('2026-12-31T23:59:59+01:00')), '2026-12-31');
	assert.equal(toDateString(new Date('ungültig')), undefined);
	assert.equal(toDateString('2026-01-01'), undefined);
});

test('parseDay und dayToDate: Tagesangaben kommen unverändert bei der Bank an', () => {
	assert.equal(parseDay('2026-02-28', 'x'), '2026-02-28');
	assert.equal(parseDay(' 2026-02-28 ', 'x'), '2026-02-28');
	assert.equal(parseDay(new Date(2026, 0, 5, 23, 59), 'x'), '2026-01-05');
	assert.equal(parseDay(new Date(2026, 0, 5, 0, 1).getTime(), 'x'), '2026-01-05');
	assert.throws(() => parseDay('2026-02-30', 'msg.from'), /msg\.from.*kein gültiges Datum/);
	assert.throws(() => parseDay('gestern', 'msg.from'), /msg\.from/);
	assert.throws(() => parseDay({}, 'msg.from'), /msg\.from/);
	// lib-fints liest das Datum in UTC aus
	assert.equal(dayToDate('2026-03-29').toISOString().slice(0, 10), '2026-03-29');
	assert.equal(dayToDate('2026-01-01').toISOString().slice(0, 10), '2026-01-01');
	assert.equal(dayToDate('2026-12-31').toISOString().slice(0, 10), '2026-12-31');
});

test('parseDay: liest nur, was eine einzige Lesart hat', () => {
	// deutsche Schreibweise; new Date() läse daraus den 2. Januar
	assert.equal(parseDay('01.02.2026', 'x'), '2026-02-01');
	assert.equal(parseDay('1.2.2026', 'x'), '2026-02-01');
	assert.equal(parseDay('31.01.2026', 'x'), '2026-01-31');
	// ISO-Zeitpunkte: ohne Zeitzone der genannte Tag, mit Zeitzone der Tag am Ort des Servers
	assert.equal(parseDay('2026-02-01T23:59', 'x'), '2026-02-01');
	assert.equal(parseDay('2026-02-01 00:00:00', 'x'), '2026-02-01');
	const moment = new Date(2026, 1, 1, 0, 30);
	assert.equal(parseDay(moment.toISOString(), 'x'), '2026-02-01');

	for (const value of ['5', '2026', '2026-02', '31.02.2026', '01.02.26', '01/02/2026', '2/1/2026', 'max@example.org 12', '2026-02-30T10:00', '2026-02-01T25:00', '2026-01-01, 2026-02-01', '']) {
		assert.throws(() => parseDay(value, 'msg.from'), (err) => err.code === 'CONFIG' && /msg\.from/.test(err.message), value);
	}
	// Ein Zeitstempel in Sekunden läge im Januar 1970, und die Bank bekäme einen Abruf über Jahrzehnte.
	for (const value of [1766400000, 0, 5, 20260201, 1e20, Number.NaN]) {
		assert.throws(() => parseDay(value, 'msg.from'), (err) => err.code === 'CONFIG', String(value));
	}
});

test('daysAgo: zählt Kalendertage, auch über Monats- und Zeitumstellungsgrenzen', () => {
	assert.equal(daysAgo(0, new Date(2026, 10, 19, 15, 0)), '2026-11-19');
	assert.equal(daysAgo(30, new Date(2026, 10, 19, 0, 5)), '2026-10-20');
	assert.equal(daysAgo(1, new Date(2026, 2, 1, 8, 0)), '2026-02-28');
	assert.equal(daysAgo(1, new Date(2026, 2, 29, 12, 0)), '2026-03-28'); // Beginn der Sommerzeit
	assert.equal(daysAgo(365, new Date(2026, 0, 1, 12, 0)), '2025-01-01');
});

const account = { iban: 'DE02700934000000123456', accountNumber: '123456', currency: 'EUR' };
const tx = (overrides = {}) => ({
	entryDate: new Date('2026-11-03T12:00:00'),
	valueDate: new Date('2026-11-04T12:00:00'),
	amount: -19.989999999,
	remoteName: '  Stadtwerke  ',
	remoteAccountNumber: 'DE12500105170648489890',
	remoteBankId: 'INGDDEFFXXX',
	purpose: 'Abschlag',
	bookingText: 'Lastschrift',
	additionalInformation: 'Lastschrift',
	e2eReference: 'NOTPROVIDED',
	customerReference: 'NONREF',
	bankReference: '',
	mandateReference: 'M1',
	remoteIdentifier: 'DE98ZZZ09999999999',
	...overrides,
});

test('normalizeTransactions: flache, bereinigte Buchungen', () => {
	const [result] = normalizeTransactions([{ closingBalance: { currency: 'EUR' }, transactions: [tx()] }], account);
	assert.deepEqual(result, {
		iban: 'DE02700934000000123456',
		accountNumber: '123456',
		bookingDate: '2026-11-03',
		valueDate: '2026-11-04',
		amount: -19.99,
		currency: 'EUR',
		name: 'Stadtwerke',
		counterpartAccount: 'DE12500105170648489890',
		counterpartBank: 'INGDDEFFXXX',
		purpose: 'Abschlag',
		bookingText: 'Lastschrift',
		mandateReference: 'M1',
		creditorId: 'DE98ZZZ09999999999',
		id: result.id,
	});
	assert.match(result.id, /^[0-9a-f]{32}$/);
	assert.doesNotThrow(() => JSON.stringify(result));
	assert.deepEqual(normalizeTransactions(undefined, account), []);
	assert.deepEqual(normalizeTransactions([{ transactions: [] }], account), []);
});

test('normalizeTransactions: IDs sind stabil, eindeutig und unterscheiden gleiche Buchungen', () => {
	const statements = () => [
		{ transactions: [tx(), tx(), tx({ amount: -20 })] },
		{ transactions: [tx(), tx({ entryDate: new Date('2026-11-05T12:00:00') })] },
	];
	const first = normalizeTransactions(statements(), account).map((t) => t.id);
	const second = normalizeTransactions(statements(), account).map((t) => t.id);
	assert.deepEqual(first, second);
	assert.equal(new Set(first).size, 5);
	assert.equal(first[1], `${first[0]}-2`);
	assert.equal(first[3], `${first[0]}-3`);
	// Gleiche Buchung auf einem anderen Konto ist eine andere Buchung
	const other = normalizeTransactions([{ transactions: [tx()] }], { ...account, iban: 'DE29700934000000654321' });
	assert.notEqual(other[0].id, first[0]);
});

test('lastBalance: Schlusssaldo des jüngsten Auszugs', () => {
	const balance = lastBalance([
		{ closingBalance: { value: 10, currency: 'EUR', date: new Date('2026-11-01T12:00:00') } },
		{ closingBalance: { value: -30.5, currency: 'EUR', date: new Date('2026-11-03T12:00:00') } },
		{ closingBalance: { value: 20, currency: 'EUR', date: new Date('2026-11-02T12:00:00') } },
		{},
	]);
	assert.deepEqual(balance, { amount: -30.5, currency: 'EUR', date: '2026-11-03' });
	assert.equal(lastBalance([]), undefined);
	assert.equal(lastBalance([{ transactions: [] }]), undefined);
});

test('SeenTracker: gibt jede Buchung genau einmal als neu aus', () => {
	const store = new MemoryStore();
	const tracker = new SeenTracker(store);
	const today = daysAgo(0);
	const list = [
		{ id: 'a', bookingDate: today },
		{ id: 'b', bookingDate: today },
	];

	const first = tracker.check('KONTO1', list);
	assert.equal(first.firstRun, true);
	assert.deepEqual(first.fresh.map((t) => t.id), ['a', 'b']);

	// Ohne commit bleibt alles neu (z. B. wenn das Senden scheitert)
	assert.deepEqual(tracker.check('KONTO1', list).fresh.length, 2);
	first.commit();

	const second = tracker.check('KONTO1', [...list, { id: 'c', bookingDate: today }]);
	assert.equal(second.firstRun, false);
	assert.deepEqual(second.fresh.map((t) => t.id), ['c']);
	second.commit();
	assert.deepEqual(tracker.check('KONTO1', [...list, { id: 'c', bookingDate: today }]).fresh, []);

	// Konten werden getrennt geführt
	assert.equal(tracker.check('KONTO2', list).fresh.length, 2);

	// Übersteht einen Neustart
	assert.deepEqual(new SeenTracker(store).check('KONTO1', list).fresh, []);
});

test('SeenTracker: erster Abruf kann nur merken, ohne auszugeben', () => {
	const tracker = new SeenTracker(new MemoryStore());
	const today = daysAgo(0);
	const first = tracker.check('K', [{ id: 'a', bookingDate: today }], { skipFirst: true });
	assert.deepEqual(first.fresh, []);
	first.commit();
	const second = tracker.check('K', [{ id: 'a', bookingDate: today }, { id: 'b', bookingDate: today }], { skipFirst: true });
	assert.deepEqual(second.fresh.map((t) => t.id), ['b']);

	// Auch ein leerer erster Abruf zählt als erster Abruf
	const empty = tracker.check('LEER', [], { skipFirst: true });
	empty.commit();
	assert.deepEqual(tracker.check('LEER', [{ id: 'x', bookingDate: today }], { skipFirst: true }).fresh.map((t) => t.id), ['x']);
});

test('SeenTracker: vergisst sehr alte Buchungen, damit die Datei nicht endlos wächst', () => {
	const store = new MemoryStore();
	const tracker = new SeenTracker(store, 30);
	tracker.check('K', [{ id: 'alt', bookingDate: daysAgo(40) }, { id: 'neu', bookingDate: daysAgo(5) }]).commit();
	assert.deepEqual(Object.keys(store.data.accounts.K.ids), ['neu']);
});

test('SeenTracker: Was der Abruf umfasst, bleibt gemerkt, auch über die Frist hinaus', () => {
	const tracker = new SeenTracker(new MemoryStore(), 30);
	const list = [{ id: 'alt', bookingDate: daysAgo(40) }, { id: 'neu', bookingDate: daysAgo(5) }];
	const from = daysAgo(50);
	const first = tracker.check('K', list, { from });
	assert.equal(first.fresh.length, 2);
	first.commit();
	// Bis 0.2.4 kam die alte Buchung bei jedem Abruf noch einmal.
	for (let run = 0; run < 3; run++) {
		const next = tracker.check('K', list, { from });
		assert.deepEqual(next.fresh, []);
		next.commit();
	}
	// Reicht der Abruf nicht mehr so weit zurück, wird sie vergessen: Die Datei wächst nicht endlos.
	tracker.check('K', [list[1]], { from: daysAgo(10) }).commit();
	assert.deepEqual(Object.keys(tracker.store.data.accounts.K.ids), ['neu']);
});

test('SeenTracker: Wird der Zeitraum vergrößert, zählt der ältere Bestand mit „nur merken“ als gemerkt, ohne als ausgegeben', () => {
	const older = { id: 'älter', bookingDate: daysAgo(60) };
	const known = { id: 'bekannt', bookingDate: daysAgo(20) };
	const fresh = { id: 'neu', bookingDate: daysAgo(1) };
	for (const [skipFirst, expected] of [[true, ['neu']], [false, ['älter', 'neu']]]) {
		const store = new MemoryStore();
		const tracker = new SeenTracker(store);
		tracker.check('K', [known], { skipFirst, from: daysAgo(30) }).commit();
		tracker.check('K', [known], { skipFirst, from: daysAgo(29) }).commit();
		assert.equal(store.data.accounts.K.from, daysAgo(30), 'der früheste Tag bleibt, auch wenn der Zeitraum weiterwandert');

		const enlarged = tracker.check('K', [older, known, fresh], { skipFirst, from: daysAgo(90) });
		assert.deepEqual(enlarged.fresh.map((t) => t.id), expected);
		enlarged.commit();
		assert.deepEqual(tracker.check('K', [older, known, fresh], { skipFirst, from: daysAgo(90) }).fresh, []);
	}
});

test('SeenTracker: Eine Liste aus 0.2.4 oder früher verschluckt nichts', () => {
	// Sie kennt den frühesten abgerufenen Tag nicht. Eine Buchung vor der ältesten gemerkten kann deshalb neu sein.
	const store = new MemoryStore({ version: 1, accounts: { K: { ids: { a: daysAgo(10) } }, LEER: { ids: {} } } });
	const tracker = new SeenTracker(store);
	const options = { skipFirst: true, from: daysAgo(30) };
	const first = tracker.check('K', [{ id: 'a', bookingDate: daysAgo(10) }, { id: 'b', bookingDate: daysAgo(12) }], options);
	assert.deepEqual(first.fresh.map((t) => t.id), ['b']);
	first.commit();
	assert.equal(store.data.accounts.K.from, daysAgo(30));
	assert.deepEqual(tracker.check('LEER', [{ id: 'x', bookingDate: daysAgo(3) }], options).fresh.map((t) => t.id), ['x']);
});

test('SeenTracker: eine Liste mit unbekanntem Aufbau ist ein Fehler, kein Neuanfang', () => {
	// Als leere Liste behandelt, gälten alle Buchungen wieder als neu – oder sie würden mit „beim ersten
	// Abruf nur merken“ verschluckt.
	for (const content of [{ version: 99, quatsch: true }, { version: 1 }, { version: 1, accounts: [] }, [], null, 'text']) {
		const store = new MemoryStore(content);
		const tracker = new SeenTracker(store);
		assert.throws(() => tracker.verify(), /nicht den erwarteten Aufbau/, JSON.stringify(content));
		assert.throws(() => tracker.check('K', [{ id: 'a', bookingDate: daysAgo(0) }]), /nicht den erwarteten Aufbau/);
		assert.deepEqual(store.data, content, 'die Liste bleibt unverändert');
	}
	// Noch nichts gemerkt ist der normale Anfang.
	const fresh = new SeenTracker(new MemoryStore());
	fresh.verify();
	assert.equal(fresh.check('K', [{ id: 'a', bookingDate: daysAgo(0) }]).fresh.length, 1);
});
