'use strict';

// Mehrere Aufträge in einem Dialog (lib/orders.js), mit lib-fints selbst gegen die Testbank. Hier steht, worauf
// sich der Node dabei verlässt; was die Sitzung daraus macht, steht in test/session.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');

const { OrderBatch } = require('../lib/orders');
const { createFakeBank } = require('./fake-bank');

const GIRO = 'DE02700934000000123456';
const SPAR = 'DE29700934000000654321';
const FROM = new Date('2026-11-01T12:00:00Z');
const LOGIN = 'HKIDN+HKVVB+HKTAN';
const realFetch = globalThis.fetch;

test.afterEach(() => {
	globalThis.fetch = realFetch;
});

/** Ein angemeldeter Client von lib-fints, ohne den Node dazwischen. */
async function connect(options = {}) {
	const lib = await import('lib-fints');
	const bank = await createFakeBank({ loginNeedsApproval: false, strictEnvelope: false, ...options });
	globalThis.fetch = bank.fetch;
	const config = lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '1.0', 'https://fints.bank.test/cgi-bin/hbciservlet', bank.blz, bank.userId, bank.pin);
	const client = new lib.FinTSClient(config);
	assert.equal((await client.synchronize()).success, true);
	client.selectTanMethod(946);
	assert.equal((await client.synchronize()).success, true);
	bank.requests.length = 0;
	const account = (iban) => config.bankingInformation.upd.bankAccounts.find((a) => a.iban === iban);
	const statements = (iban) => (c) => c.getAccountStatements(account(iban), FROM);
	const balance = (iban) => (c) => c.getAccountBalance(account(iban));
	return { lib, bank, client, statements, balance };
}

const bookings = (response) => response.statements.reduce((sum, s) => sum + s.transactions.length, 0);

test('lib-fints allein führt für jeden Abruf einen eigenen Dialog', async () => {
	// Fasst eine neue Fassung Aufträge selbst zusammen, schlägt das hier fehl; dann ist lib/orders.js zu überdenken.
	const { bank, client, statements } = await connect();
	await statements(GIRO)(client);
	await statements(SPAR)(client);
	assert.deepEqual(bank.trace(), [LOGIN, 'HKCAZ+HKTAN', 'HKEND', LOGIN, 'HKCAZ+HKTAN', 'HKEND']);
});

test('mehrere Aufträge, auch verschiedene: eine Anmeldung, eine Abmeldung und je Auftrag seine eigene Antwort', async () => {
	const { lib, bank, client, statements, balance } = await connect();
	const own = Object.getOwnPropertyNames(client);
	const batch = new OrderBatch(lib, client, [statements(GIRO), statements(SPAR), balance(GIRO), balance(SPAR)]);
	const finished = [];
	batch.on('finished', (count) => finished.push([count, bank.requests.length]));

	const last = await batch.start();
	assert.deepEqual(bank.trace(), [LOGIN, 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKSAL', 'HKSAL', 'HKEND']);
	assert.deepEqual(finished, [[1, 2], [2, 3], [3, 4], [4, 5]], 'gemeldet wird jeder Auftrag gleich nach seiner Antwort');
	assert.equal(batch.answers.length, 4);
	assert.deepEqual(batch.answers.slice(0, 2).map(bookings), [4, 1]);
	assert.deepEqual(batch.answers.slice(2).map((r) => r.balance.balance), [1675.01, 5100]);
	assert.equal(last, batch.answers[3], 'die Antwort auf die Abmeldung ist nicht das Ergebnis');

	// Am Client bleibt nur der Dialog zurück, wie nach jedem Abruf.
	assert.deepEqual(Object.getOwnPropertyNames(client).sort(), [...new Set([...own, 'currentDialog'])].sort());
	assert.equal(client.currentDialog.hasEnded, true);
	await statements(GIRO)(client);
	assert.deepEqual(bank.trace().slice(-3), [LOGIN, 'HKCAZ+HKTAN', 'HKEND'], 'der Client selbst arbeitet danach wie vorher');
});

test('ein Auftrag, den die Bank ablehnt: Die Antworten davor bleiben, die Aufträge danach gehen nicht hinaus', async () => {
	const { lib, bank, client, statements } = await connect({ orderAnswers: { [SPAR]: [9010, 'Auftrag abgelehnt.'] } });
	const batch = new OrderBatch(lib, client, [statements(GIRO), statements(SPAR), statements(GIRO)]);
	const last = await batch.start();
	assert.equal(last.success, false);
	assert.ok(last.bankAnswers.some((a) => a.code === 9010));
	assert.deepEqual(batch.answers.map(bookings), [4]);
	assert.deepEqual(bank.trace(), [LOGIN, 'HKCAZ+HKTAN', 'HKCAZ+HKTAN']);
});

test('scheitert die Anmeldung, ist ihre Antwort das Ergebnis, und kein Auftrag geht hinaus', async () => {
	const { lib, bank, client, statements } = await connect();
	bank.pin = 'geändert';
	const batch = new OrderBatch(lib, client, [statements(GIRO), statements(SPAR)]);
	const last = await batch.start();
	assert.equal(last.success, false);
	assert.ok(last.bankAnswers.some((a) => a.code === 9931));
	assert.deepEqual(batch.answers, []);
	assert.equal(client.currentDialog.isInitialized, false, 'daran erkennt die Anmeldesperre, dass die Anmeldung gescheitert ist');
	assert.deepEqual(bank.trace(), [LOGIN]);
});

test('Freigabe für Anmeldung und Aufträge: Der Dialog geht jeweils an derselben Stelle weiter', async () => {
	const { lib, bank, client, statements } = await connect({ statementsNeedApproval: [SPAR], pollsUntilApproved: 0 });
	bank.loginNeedsApproval = 'always';
	const batch = new OrderBatch(lib, client, [statements(GIRO), statements(SPAR)]);
	const login = await batch.start();
	assert.equal(login.requiresTan, true);
	assert.deepEqual(batch.answers, []);
	const order = await batch.resume(login.tanReference);
	assert.equal(order.requiresTan, true, 'das zweite Konto verlangt seine eigene Freigabe');
	assert.deepEqual(batch.answers.map(bookings), [4]);
	const last = await batch.resume(order.tanReference);
	assert.equal(last.requiresTan, false);
	assert.deepEqual(batch.answers.map(bookings), [4, 1]);
	// Die Abfrage der IBANs reiht die Bibliothek nach der Anmeldung selbst ein, vor den Aufträgen.
	assert.deepEqual(bank.trace(), [LOGIN, 'HKTAN', 'HKSPA', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKTAN', 'HKEND']);
});

test('stop() während eines Auftrags: Der läuft zu Ende, die übrigen entfallen, und der Dialog meldet sich ab', async () => {
	const { lib, bank, client, statements } = await connect();
	const batch = new OrderBatch(lib, client, [statements(GIRO), statements(SPAR), statements(GIRO)]);
	const finished = [];
	batch.on('finished', (count) => finished.push(count));
	bank.onAnswer = () => {
		if (bank.requests.length === 3) {
			batch.stop(); // die Antwort auf den zweiten Auftrag ist unterwegs
		}
	};
	await batch.start();
	assert.deepEqual(bank.trace(), [LOGIN, 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKEND']);
	assert.deepEqual(finished, [1], 'nach stop() wird nichts mehr gemeldet');
});

test('stop(), bevor der Dialog begonnen hat: kein Kontakt zur Bank', async () => {
	const { lib, bank, client, statements } = await connect();
	const batch = new OrderBatch(lib, client, [statements(GIRO)]);
	const started = batch.start();
	batch.stop();
	await assert.rejects(started, /abgebrochen, bevor er begonnen hat/);
	assert.deepEqual(bank.trace(), []);
});

test('stellt die Bibliothek nicht je Abruf einen Auftrag zusammen, endet der Abruf, bevor er die Bank erreicht', async () => {
	const { lib, bank, client, statements } = await connect();
	await assert.rejects(new OrderBatch(lib, client, [statements(GIRO), async () => {}]).start(), /1 statt 2 Aufträge/);
	await assert.rejects(new OrderBatch(lib, client, [() => Promise.reject(new Error('geht nicht'))]).start(), /geht nicht/);
	assert.deepEqual(bank.trace(), []);
});

test('hält der Dialog seine Antworten nicht mehr so fest wie erwartet, ist das ein Fehler und kein leeres Ergebnis', async () => {
	const { lib, client, statements } = await connect();
	class SilentDialog extends lib.Dialog {
		async start() {
			return new Map();
		}
	}
	await assert.rejects(new OrderBatch({ ...lib, Dialog: SilentDialog }, client, [statements(GIRO)]).start(), /keine Antwort der Bank festgehalten/);
});
