'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const helper = require('node-red-node-test-helper');
const { createFakeBank } = require('./fake-bank');
const { daysAgo } = require('../lib/normalize');

const nodes = [
	require('../nodes/fints-config.js'),
	require('../nodes/fints-request.js'),
	require('@node-red/nodes/core/common/25-catch.js'),
];

const GIRO = 'DE02700934000000123456';
const SPAR = 'DE29700934000000654321';
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fints-nodes-test-'));
const stateDir = path.join(userDir, 'fints');
const realFetch = globalThis.fetch;

helper.init(require.resolve('node-red'), { userDir });

test.before(() => new Promise((resolve) => helper.startServer(resolve)));
test.after(async () => {
	await new Promise((resolve) => helper.stopServer(resolve));
	fs.rmSync(userDir, { recursive: true, force: true });
});
test.afterEach(async () => {
	await helper.unload();
	globalThis.fetch = realFetch;
	fs.rmSync(stateDir, { recursive: true, force: true });
});

const credentials = { bank: { productId: 'PRODUCT123', userId: 'vrnetkey1', pin: '12345' } };

function flow(request = {}, bankConfig = {}) {
	return [
		{ id: 'tab', type: 'tab', label: 'Test' },
		{ id: 'bank', type: 'fints-config', name: 'Testbank', blz: '70093400', url: 'https://fints.bank.test/cgi-bin/hbciservlet', approvalTimeout: 30, ...bankConfig },
		{ id: 'req', type: 'fints-request', z: 'tab', x: 100, y: 100, bank: 'bank', operation: 'transactions', account: '', days: 30, onlyNew: false, skipFirst: false, output: 'array', sendEmpty: false, wires: [['out'], ['status']], ...request },
		{ id: 'out', type: 'helper', z: 'tab', x: 300, y: 80 },
		{ id: 'status', type: 'helper', z: 'tab', x: 300, y: 120 },
		{ id: 'catcher', type: 'catch', z: 'tab', x: 100, y: 200, scope: null, uncaught: false, wires: [['errors']] },
		{ id: 'errors', type: 'helper', z: 'tab', x: 300, y: 200 },
	];
}

/** Lädt den Flow, ersetzt fetch durch die Testbank und sammelt alles, was der Node von sich gibt. */
async function start(bankOptions = {}, request = {}, creds = credentials, bankConfig = {}) {
	const bank = bankOptions.fetch ? bankOptions : await createFakeBank({ loginNeedsApproval: false, ...bankOptions });
	globalThis.fetch = bank.fetch;
	await helper.load(nodes, flow(request, bankConfig), creds);
	const node = helper.getNode('req');
	const collected = { out: [], status: [], errors: [], nodeStatus: [], warnings: [] };
	for (const id of ['out', 'status', 'errors']) {
		helper.getNode(id).on('input', (msg) => collected[id].push(msg));
	}
	const setStatus = node.status.bind(node);
	node.status = (s) => {
		collected.nodeStatus.push(s);
		setStatus(s);
	};
	const warn = node.warn.bind(node);
	node.warn = (text) => {
		collected.warnings.push(String(text));
		warn(text);
	};
	const states = () => collected.status.map((m) => m.payload.state);
	const trigger = (msg = {}) => node.receive({ from: '2026-11-01', ...msg });
	/** Löst aus und wartet, bis der Abruf fertig ist (done am zweiten Ausgang) oder ein Fehler gemeldet wurde. */
	const run = async (msg) => {
		const done = states().filter((s) => s === 'done').length;
		const errors = collected.errors.length;
		trigger(msg);
		await until(() => states().filter((s) => s === 'done').length > done || collected.errors.length > errors);
		await tick();
	};
	return { bank, node, ...collected, states, trigger, run };
}

function tick(ms = 20) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function until(predicate, timeout = 8000) {
	const started = Date.now();
	while (!predicate()) {
		if (Date.now() - started > timeout) {
			throw new Error('Zeitüberschreitung im Test: Bedingung nicht erfüllt');
		}
		await tick(10);
	}
}

test('Umsätze aller Konten: je Konto eine Nachricht, Freigabe und Abschluss am zweiten Ausgang', async () => {
	const t = await start({ loginNeedsApproval: true, pollsUntilApproved: 0, decoupled: { max: 60, first: 1, next: 1 } });
	await t.run({ eigenes: 'bleibt erhalten', payload: 'Auslöser' });

	assert.equal(t.out.length, 2);
	const [giro, spar] = t.out;
	assert.equal(giro.topic, GIRO);
	assert.equal(giro.payload.length, 4);
	assert.equal(giro.count, 4);
	assert.equal(giro.payload[1].name, 'Bäckerei Müller');
	assert.equal(giro.payload[1].amount, -12.5);
	assert.equal(giro.account.iban, GIRO);
	assert.equal(giro.account.holder, 'ERIKA MUSTERMANN');
	assert.deepEqual(giro.balance, { amount: 1675.01, currency: 'EUR', date: '2026-11-18' });
	assert.deepEqual(giro.range, { from: '2026-11-01' });
	assert.equal(giro.eigenes, 'bleibt erhalten', 'Eigenschaften der Eingangsnachricht bleiben erhalten');
	assert.equal(spar.topic, SPAR);
	assert.equal(spar.payload.length, 1);
	assert.notEqual(giro._msgid, spar._msgid);

	assert.deepEqual(t.states(), ['synchronizing', 'approval-required', 'approved', 'done']);
	const approval = t.status[1];
	assert.equal(approval.topic, 'fints/status');
	assert.match(approval.payload.challenge, /SecureGo plus App/);
	assert.equal(approval.payload.step, 'login', 'die Freigabe gilt der Anmeldung');
	assert.ok(approval.payload.bankAnswers.some((a) => a.code === 3955));
	assert.deepEqual(t.status[3].payload, {
		state: 'done',
		operation: 'transactions',
		from: '2026-11-01',
		accounts: [
			{ account: GIRO, fetched: 4, sent: 4 },
			{ account: SPAR, fetched: 1, sent: 1 },
		],
	});

	// Anzeige unter dem Node: gelb während der Freigabe (mit dem Anlass), grün am Ende
	assert.ok(t.nodeStatus.some((s) => s.fill === 'yellow' && /Freigabe.*Anmeldung/.test(s.text)));
	const last = t.nodeStatus.at(-1);
	assert.equal(last.fill, 'green');
	assert.match(last.text, /^5 Buchungen · \d\d:\d\d$/);

	// Bankdaten liegen im Benutzerverzeichnis, nur für den Besitzer lesbar und ohne PIN
	const file = path.join(stateDir, 'bank-bank.json');
	const content = fs.readFileSync(file, 'utf8');
	assert.equal(fs.statSync(file).mode & 0o777, 0o600);
	assert.ok(content.includes('SYSTEM-4711'));
	assert.ok(!content.includes('"12345"'), 'PIN steht nicht in der Datei');
	// Die Benutzerkennung legt der Node selbst nur als Hash ab; im Klartext steht sie höchstens in den Daten,
	// die die Bank mitschickt (hier als customerId der Konten).
	const saved = JSON.parse(content);
	assert.match(saved.owner.userHash, /^[0-9a-f]{64}$/);
	assert.ok(!JSON.stringify({ ...saved, bankingInformation: undefined }).includes('vrnetkey1'));
	assert.ok(!/"pin"/.test(content));
	assert.deepEqual(t.errors, []);
});

test('Bank verlangt bei jeder Anmeldung eine Freigabe: auch bei zwei Konten nur eine je Abruf', async () => {
	// So verhielt sich die VR-Bank im ersten echten Lauf. Bis 0.2.5 hatte jedes Konto seinen eigenen Dialog und
	// brauchte damit seine eigene Freigabe.
	const t = await start({ loginNeedsApproval: 'always', pollsUntilApproved: 0, decoupled: { max: 60, first: 1, next: 1 } });
	await t.run();
	assert.equal(t.out.length, 2);
	const approvals = t.status.filter((m) => m.payload.state === 'approval-required');
	assert.deepEqual(
		approvals.map((m) => m.payload.step),
		['login', 'login'],
		'eine Freigabe für die erste Anmeldung, dann eine für beide Konten',
	);
	assert.ok(t.nodeStatus.some((s) => s.fill === 'yellow' && /Freigabe.*Anmeldung/.test(s.text)));
	assert.deepEqual(t.errors, []);

	// Jeder weitere Abruf: eine. „approved“ kommt, sobald das erste Konto da ist, danach zählt die Statuszeile weiter.
	for (const operation of ['transactions', 'balance']) {
		t.node.operation = operation;
		t.status.length = 0;
		t.nodeStatus.length = 0;
		await t.run();
		assert.deepEqual(t.states(), ['approval-required', 'approved', 'done']);
		const texts = t.nodeStatus.map((s) => s.text);
		const what = operation === 'balance' ? 'rufe Kontostand ab' : 'rufe Umsätze ab';
		assert.deepEqual(texts.slice(1, -1), [`${what} (1/2) …`, 'Freigabe in der Banking-App nötig für die Anmeldung', 'freigegeben, rufe ab …', `${what} (2/2) …`]);
	}
	assert.equal(t.out.length, 6);
	assert.deepEqual(t.errors, []);
});

test('Fehler beim zweiten Konto: Das erste ist ausgegeben, danach kommt der Fehler, und beim nächsten Mal fehlt nichts', async () => {
	for (const operation of ['transactions', 'balance']) {
		const t = await start({ orderAnswers: { [SPAR]: [9010, 'Auftrag abgelehnt.'] } }, { operation, onlyNew: true });
		await t.run();
		assert.deepEqual(t.out.map((m) => m.topic), [GIRO]);
		assert.equal(t.errors.length, 1);
		assert.equal(t.errors[0].fintsError.code, 'BANK');
		assert.ok(t.errors[0].fintsError.bankAnswers.some((a) => a.code === 9010));
		assert.ok(!t.states().includes('done'));
		assert.equal(t.nodeStatus.at(-1).fill, 'red');

		t.bank.orderAnswers = {};
		await t.run();
		// Umsätze: Das erste Konto hat nichts Neues, das zweite kommt vollständig. Kontostände kommen immer beide.
		assert.deepEqual(t.out.slice(1).map((m) => m.topic), operation === 'balance' ? [GIRO, SPAR] : [SPAR]);
		assert.equal(t.errors.length, 1);
		await helper.unload();
		fs.rmSync(stateDir, { recursive: true, force: true });
	}
});

test('Deploy, während das zweite Konto noch aussteht: Nichts wird ausgegeben und nichts gilt als ausgegeben', async () => {
	let t = await start({}, { onlyNew: true });
	const bank = t.bank;
	let release = () => {};
	bank.onAnswer = () => {
		if (bank.requests.filter((r) => r.ids.includes('HKCAZ')).length === 2) {
			bank.onAnswer = null;
			release = bank.hold(); // das erste Konto ist da, die Antwort zum zweiten lässt auf sich warten
		}
	};
	try {
		t.trigger();
		await until(() => bank.onAnswer === null);
		await helper.unload();
	} finally {
		release();
	}
	await tick(100);
	assert.deepEqual(t.out, []);
	assert.deepEqual(t.errors, []);
	assert.equal(bank.trace().at(-1), 'HKEND', 'der alte Dialog meldet sich noch ab');

	t = await start(bank, { onlyNew: true });
	await t.run();
	assert.deepEqual(t.out.map((m) => m.payload.length), [4, 1]);
	assert.deepEqual(t.errors, []);
});

test('ohne Angabe gilt der im Node eingestellte Zeitraum', async () => {
	const t = await start({}, { days: 7, account: GIRO });
	t.node.receive({});
	await until(() => t.states().includes('done'));
	const hkcaz = t.bank.requests.find((r) => r.ids.includes('HKCAZ')).segments.find((s) => s.header.segId === 'HKCAZ');
	assert.equal(hkcaz.from.toISOString().slice(0, 10), daysAgo(7));
	assert.equal(hkcaz.to, undefined);
});

test('nur neue Buchungen: jede Buchung wird genau einmal ausgegeben, auch nach einem Neustart', async () => {
	let t = await start({}, { onlyNew: true });
	await t.run();
	assert.deepEqual(t.out.map((m) => m.payload.length), [4, 1]);

	await t.run();
	assert.equal(t.out.length, 2, 'zweiter Abruf ohne neue Buchungen sendet nichts');
	assert.deepEqual(t.status.at(-1).payload.accounts, [
		{ account: GIRO, fetched: 4, sent: 0 },
		{ account: SPAR, fetched: 1, sent: 0 },
	]);
	assert.match(t.nodeStatus.at(-1).text, /^0 neu/);

	t.bank.entries[GIRO].push({ date: '2026-11-12', amount: -45, name: 'Tankstelle', iban: 'DE44500105175407324931', purpose: 'Kartenzahlung', ref: 'R-1004' });
	await t.run();
	assert.equal(t.out.length, 3);
	assert.deepEqual(t.out[2].payload.map((p) => p.purpose), ['Kartenzahlung']);
	assert.equal(t.out[2].topic, GIRO);

	// Neustart von Node-RED: gleiche Nodes, gleiche Dateien
	const bank = t.bank;
	await helper.unload();
	t = await start(bank, { onlyNew: true });
	await t.run();
	assert.deepEqual(t.out, [], 'nach dem Neustart ist nichts neu');

	// Eine zweite, völlig gleiche Buchung am selben Tag ist trotzdem neu
	bank.entries[GIRO].push({ date: '2026-11-12', amount: -45, name: 'Tankstelle', iban: 'DE44500105175407324931', purpose: 'Kartenzahlung', ref: 'R-1004' });
	await t.run();
	assert.equal(t.out.length, 1);
	assert.equal(t.out[0].payload.length, 1);
});

test('nur neue Buchungen, erster Abruf nur merken', async () => {
	const t = await start({}, { onlyNew: true, skipFirst: true, account: GIRO });
	await t.run();
	assert.deepEqual(t.out, []);
	assert.deepEqual(t.status.at(-1).payload.accounts, [{ account: GIRO, fetched: 4, sent: 0 }]);
	t.bank.entries[GIRO].push({ date: '2026-11-15', amount: 9.99, name: 'Erstattung', iban: 'DE44500105175407324931', purpose: 'Gutschrift', ref: 'R-1005' });
	await t.run();
	assert.equal(t.out.length, 1);
	assert.deepEqual(t.out[0].payload.map((p) => p.amount), [9.99]);
});

test('Wiederholung über einen Catch-Node: der frühere Fehler wandert nicht ins Ergebnis', async () => {
	// Die Nachricht, die ein Catch-Node weitergibt, trägt noch msg.fintsError des gescheiterten Abrufs.
	const t = await start({}, { account: GIRO });
	await t.run({ fintsError: { code: 'TIMEOUT' }, eigenes: 'bleibt' });
	assert.equal(t.out.length, 1);
	assert.equal(t.out[0].fintsError, undefined);
	assert.equal(t.out[0].eigenes, 'bleibt');
	assert.equal(t.status.at(-1).fintsError, undefined);
});

test('eine Nachricht je Buchung', async () => {
	const t = await start({}, { output: 'single', account: GIRO });
	await t.run();
	assert.equal(t.out.length, 4);
	for (const msg of t.out) {
		assert.equal(msg.topic, GIRO);
		assert.equal(typeof msg.payload.id, 'string');
		assert.equal(msg.account.iban, GIRO);
	}
	assert.deepEqual(t.out.map((m) => m.payload.amount), [2500, -12.5, -12.5, -799.99]);
	assert.equal(new Set(t.out.map((m) => m._msgid)).size, 4);
});

test('leere Ergebnisse: nur auf Wunsch eine leere Liste', async () => {
	let t = await start({}, { account: GIRO });
	await t.run({ from: '2027-01-01' });
	assert.deepEqual(t.out, []);
	assert.equal(t.states().at(-1), 'done');
	const bank = t.bank;
	await helper.unload();
	t = await start(bank, { account: GIRO, sendEmpty: true });
	await t.run({ from: '2027-01-01' });
	assert.equal(t.out.length, 1);
	assert.deepEqual(t.out[0].payload, []);
	assert.equal(t.out[0].count, 0);
});

test('Konto, Zeitraum per Nachricht; ungültiges Datum führt ohne Bankkontakt zum Fehler', async () => {
	const t = await start({}, { account: GIRO });
	await t.run({ account: 'DE29 7009 3400 0000 6543 21', from: '2026-11-05', to: new Date(2026, 10, 30) });
	assert.equal(t.out.length, 1);
	assert.equal(t.out[0].topic, SPAR);
	assert.deepEqual(t.out[0].range, { from: '2026-11-05', to: '2026-11-30' });

	const before = t.bank.requests.length;
	await t.run({ from: 'letzte Woche' });
	assert.equal(t.errors.length, 1);
	assert.match(t.errors[0].error.message, /msg\.from/);
	assert.equal(t.errors[0].fintsError.code, 'CONFIG');
	await t.run({ from: '2026-11-10', to: '2026-11-01' });
	assert.match(t.errors[1].error.message, /liegt vor/);
	assert.equal(t.errors[1].fintsError.code, 'CONFIG');
	assert.equal(t.bank.requests.length, before, 'kein Kontakt zur Bank bei ungültigen Angaben');
	assert.equal(t.nodeStatus.at(-1).fill, 'red');
});

test('msg.account als Zahl oder als Konto, wie der Node es ausgibt', async () => {
	const t = await start();
	await t.run({ account: 654321 });
	assert.deepEqual(t.out.map((m) => m.topic), [SPAR], 'bis 0.2.4 rief eine Zahl alle Konten ab');
	await t.run({ account: t.out[0].account });
	await t.run({ account: { iban: GIRO } });
	await t.run({ account: { accountNumber: '0000654321' } });
	assert.deepEqual(t.out.map((m) => m.topic), [SPAR, SPAR, GIRO, SPAR]);
	assert.deepEqual(t.errors, []);

	// Leer heißt weiter: das eingestellte Konto, hier alle.
	for (const account of ['', ' ', null, undefined]) {
		const before = t.out.length;
		await t.run({ account });
		assert.equal(t.out.length, before + 2);
	}
});

test('msg.account, das kein Konto nennt: Fehler CONFIG ohne Kontakt zur Bank statt aller Konten', async () => {
	const t = await start();
	const wrong = [{}, { name: 'Girokonto' }, [GIRO, SPAR], true, 12.5, -1, { key: {} }];
	for (const account of wrong) {
		await t.run({ account });
	}
	assert.equal(t.errors.length, wrong.length);
	assert.ok(t.errors.every((m) => m.fintsError.code === 'CONFIG' && /msg\.account/.test(m.error.message)));
	assert.equal(t.bank.requests.length, 0);
	assert.deepEqual(t.out, []);
});

test('msg.from und msg.to bleiben beim Umsatzabruf nicht in der Ausgabe – ein Mail-Node läse msg.to als Empfänger', async () => {
	let t = await start({}, { account: GIRO });
	await t.run({ to: '2026-11-30' });
	for (const msg of [...t.out, ...t.status]) {
		assert.ok(!('from' in msg) && !('to' in msg));
	}
	assert.deepEqual(t.out[0].range, { from: '2026-11-01', to: '2026-11-30' });

	// Beim Kontostand sind es keine Angaben für diesen Node: Wer dort einen Empfänger mitgibt, behält ihn.
	const bank = t.bank;
	await helper.unload();
	t = await start(bank, { operation: 'balance', account: GIRO });
	await t.run({ from: 'node-red@example.org', to: 'erika@example.org' });
	assert.equal(t.out[0].to, 'erika@example.org');
	assert.equal(t.out[0].from, 'node-red@example.org');
});

test('nur neue Buchungen, Bestand nur merken: ein größerer Zeitraum gibt den älteren Bestand nicht aus', async () => {
	const t = await start({}, { onlyNew: true, skipFirst: true, account: GIRO });
	await t.run({ from: '2026-11-10' });
	t.bank.entries[GIRO].push({ date: '2026-11-15', amount: 9.99, name: 'Erstattung', iban: 'DE44500105175407324931', purpose: 'Gutschrift', ref: 'R-1005' });
	await t.run({ from: '2026-11-01' });
	assert.deepEqual(t.out.map((m) => m.payload.map((p) => p.purpose)), [['Gutschrift']]);
	assert.equal(t.status.at(-1).payload.accounts[0].fetched, 5);
	assert.equal(JSON.parse(fs.readFileSync(path.join(stateDir, 'seen-req.json'), 'utf8')).accounts[GIRO].from, '2026-11-01');
});

test('Kontostand', async () => {
	const t = await start({}, { operation: 'balance' });
	await t.run();
	assert.equal(t.out.length, 2);
	assert.deepEqual(t.out[0].payload, { iban: GIRO, amount: 1675.01, currency: 'EUR', date: '2026-11-18' });
	assert.equal(t.out[0].topic, GIRO);
	assert.deepEqual(t.out[1].payload, { iban: SPAR, amount: 5100, currency: 'EUR', date: '2026-11-18' });
	assert.match(t.nodeStatus.at(-1).text, /^2 Kontostände/);
});

test('Konten und TAN-Verfahren', async () => {
	const t = await start({}, { operation: 'accounts' });
	await t.run();
	assert.equal(t.out.length, 1);
	const msg = t.out[0];
	assert.deepEqual(msg.payload.map((a) => a.iban), [GIRO, SPAR]);
	assert.equal(msg.payload[0].type, 'CheckingAccount');
	assert.deepEqual(msg.tanMethods, [{ id: 946, name: 'SecureGo plus (Direktfreigabe)', decoupled: true, selected: true, tanMedia: [] }]);
	assert.equal(msg.bank.name, 'VR-Bank Testhausen eG');
	assert.match(t.nodeStatus.at(-1).text, /^2 Konten/);

	// Die Version des Pakets geht als Produktversion an die Bank, gekürzt auf die erlaubten fünf Zeichen
	const hkvvb = t.bank.requests[0].segments.find((s) => s.header.segId === 'HKVVB');
	assert.match(hkvvb.productVersion, /^\d+\.\d+(\.\d+)?$/);
	assert.ok(hkvvb.productVersion.length <= 5, `Produktversion „${hkvvb.productVersion}“ ist zu lang`);
	assert.ok(require('../package.json').version.startsWith(hkvvb.productVersion));
});

test('Fehler der Bank: Catch-Node bekommt alle Rückmeldungen; danach greift die Anmeldesperre bis msg.resetAuthBlock', async () => {
	const t = await start({}, {}, { bank: { productId: 'PRODUCT123', userId: 'vrnetkey1', pin: 'falsch' } });
	await t.run({ payload: 'Auslöser' });
	assert.equal(t.errors.length, 1);
	const first = t.errors[0];
	assert.match(first.error.message, /\[9931\] Anmeldename oder PIN ist falsch\./);
	assert.equal(first.error.source.id, 'req');
	assert.equal(first.fintsError.code, 'BANK');
	assert.deepEqual(first.fintsError.bankAnswers.map((a) => a.code).sort(), [9800, 9931]);
	assert.equal(first.payload, 'Auslöser');
	assert.equal(t.nodeStatus.at(-1).fill, 'red');
	assert.deepEqual(t.out, []);
	assert.equal(t.bank.failedLogins, 1);

	await t.run();
	assert.equal(t.errors[1].fintsError.code, 'AUTH_BLOCKED');
	assert.equal(t.bank.failedLogins, 1, 'kein zweiter Anmeldeversuch');

	// msg.reset gehört den Delay-, Trigger- und Join-Nodes von Node-RED. Eine solche Nachricht hebt die Sperre
	// nicht auf; sie ist ein Auslöser wie jeder andere.
	await t.run({ reset: true });
	assert.equal(t.errors[2].fintsError.code, 'AUTH_BLOCKED');
	assert.equal(t.bank.failedLogins, 1);

	// msg.resetAuthBlock hebt nur die Sperre auf und ruft selbst nichts ab
	const requests = t.bank.requests.length;
	t.node.receive({ resetAuthBlock: true });
	await tick(50);
	assert.equal(t.bank.requests.length, requests);
	assert.match(t.nodeStatus.at(-1).text, /Anmeldesperre aufgehoben/);
	assert.equal(t.errors.length, 3);

	t.bank.pin = 'falsch'; // jetzt stimmt die PIN
	await t.run();
	assert.equal(t.errors.length, 3);
	assert.equal(t.out.length, 2);
	assert.equal(t.out[0].resetAuthBlock, undefined, 'die Steuerangabe wandert nicht in die Ausgangsnachricht');
});

test('läuft schon ein Abruf, wird ein weiterer Auslöser verworfen', async () => {
	const t = await start({ loginNeedsApproval: true, pollsUntilApproved: 0, decoupled: { max: 60, first: 1, next: 1 } }, { account: GIRO });
	t.trigger();
	await until(() => t.states().includes('approval-required'));
	t.trigger();
	t.trigger();
	await until(() => t.states().includes('done'));
	await tick(100);
	assert.equal(t.out.length, 1);
	assert.equal(t.states().filter((s) => s === 'done').length, 1);
	assert.equal(t.warnings.filter((w) => /läuft bereits ein Abruf/.test(w)).length, 2);
	// danach geht es wieder
	await t.run();
	assert.equal(t.out.length, 2);
});

test('die Wartezeit für die Freigabe kommt aus dem Bankzugang', async () => {
	const t = await start({ loginNeedsApproval: true, pollsUntilApproved: 100000, decoupled: { max: 60, first: 1, next: 1 } }, { account: GIRO }, credentials, { approvalTimeout: 10 });
	// 10 Sekunden sind das Minimum; hier genügt es zu prüfen, dass der Wert ankommt
	assert.equal(helper.getNode('bank').session.settings.approvalTimeout, 10);
	t.trigger();
	await until(() => t.states().includes('approval-required'));
	assert.equal(t.status.at(-1).payload.timeoutSeconds, 10);
});

test('Deploy während des Wartens bricht den Abruf still ab', async () => {
	const t = await start({ loginNeedsApproval: true, pollsUntilApproved: 100000, decoupled: { max: 60, first: 1, next: 1 } }, { account: GIRO });
	t.trigger();
	await until(() => t.states().includes('approval-required'));
	await helper.unload();
	await tick(100);
	assert.deepEqual(t.errors, [], 'ein Abbruch durch Deploy ist kein Fehler');
	assert.deepEqual(t.out, []);
});

test('Deploy während einer laufenden Anmeldung: der neu angelegte Bankzugang wartet auf die Antwort der Bank', async () => {
	const wrongPin = { bank: { productId: 'PRODUCT123', userId: 'vrnetkey1', pin: 'falsch' } };
	let t = await start({}, { account: GIRO }, wrongPin);
	const bank = t.bank;
	const release = bank.hold(); // die Bank lehnt die Anmeldung ab, ihre Antwort lässt aber auf sich warten
	try {
		t.trigger();
		await until(() => bank.failedLogins === 1);
		await helper.unload(); // Deploy, bevor die Antwort da ist

		t = await start(bank, { account: GIRO }, wrongPin);
		t.trigger();
		await tick(100);
		assert.equal(bank.requests.length, 1, 'keine neue Anmeldung, solange die alte Anfrage offen ist');
	} finally {
		// Auch wenn oben etwas scheitert: Die offene Anfrage würde sonst die folgenden Tests aufhalten,
		// weil alle denselben Bankzugang „bank“ verwenden.
		release();
	}

	// Die Antwort ist da. Nach dem Deploy gibt es genau einen weiteren Versuch; die verspätete
	// Ablehnung zählt mit, danach ist Schluss.
	await until(() => t.errors.length === 1);
	assert.equal(t.errors[0].fintsError.code, 'BANK');
	assert.equal(bank.failedLogins, 2);
	assert.equal(JSON.parse(fs.readFileSync(path.join(stateDir, 'bank-bank.json'), 'utf8')).authFailures, 2);
	await t.run();
	assert.equal(t.errors[1].fintsError.code, 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');
});

test('Stand des Bankzugangs nicht benutzbar: Fehler STORAGE, kein Kontakt zur Bank', async () => {
	fs.writeFileSync(stateDir, 'hier müsste ein Ordner sein'); // weder lesen noch speichern ist möglich
	const t = await start({}, { account: GIRO });
	await t.run();
	assert.equal(t.errors.length, 1);
	assert.equal(t.errors[0].fintsError.code, 'STORAGE');
	assert.match(t.errors[0].error.message, /ENOTDIR/);
	assert.equal(t.bank.requests.length, 0);
	assert.equal(t.nodeStatus.at(-1).fill, 'red');
});

test('msg.resetAuthBlock bei unbenutzbarem Stand: Fehler STORAGE, die Sperre bleibt', async () => {
	const t = await start({}, { account: GIRO }, { bank: { productId: 'PRODUCT123', userId: 'vrnetkey1', pin: 'falsch' } });
	await t.run();
	assert.equal(t.errors[0].fintsError.code, 'BANK');

	// Das Aufheben der Sperre ließe sich nicht speichern
	fs.rmSync(stateDir, { recursive: true, force: true });
	fs.writeFileSync(stateDir, 'hier müsste ein Ordner sein');
	t.node.receive({ resetAuthBlock: true });
	await until(() => t.errors.length === 2);
	assert.equal(t.errors[1].fintsError.code, 'STORAGE');
	assert.match(t.errors[1].error.message, /Anmeldesperre bleibt/);
	assert.equal(t.nodeStatus.at(-1).fill, 'red');

	await t.run();
	assert.equal(t.errors.length, 3);
	assert.equal(t.bank.failedLogins, 1, 'kein weiterer Anmeldeversuch');
});

test('beschädigter Stand des Bankzugangs: Fehler STORAGE statt Neuanfang – die Anmeldesperre geht nicht verloren', async () => {
	const wrongPin = { bank: { productId: 'PRODUCT123', userId: 'vrnetkey1', pin: 'falsch' } };
	const t = await start({}, { account: GIRO }, wrongPin);
	await t.run();
	assert.equal(t.errors[0].fintsError.code, 'BANK');
	assert.equal(t.bank.failedLogins, 1);
	const file = path.join(stateDir, 'bank-bank.json');
	assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).authFailures, 1);

	// Die Datei wird beschädigt, etwa durch einen Stromausfall beim Schreiben. Danach startet Node-RED neu.
	const damaged = '{"version":1,"salt":"ab';
	fs.writeFileSync(file, damaged);
	await helper.unload();
	const again = await start(t.bank, { account: GIRO }, wrongPin);
	await again.run();
	assert.equal(again.errors.length, 1);
	assert.equal(again.errors[0].fintsError.code, 'STORAGE');
	assert.match(again.errors[0].error.message, /bank-bank\.json ist beschädigt/);
	assert.equal(again.bank.failedLogins, 1, 'keine weitere Anmeldung mit vergessenem Zähler');
	assert.equal(fs.readFileSync(file, 'utf8'), damaged, 'die Datei bleibt unverändert');

	// Auch msg.resetAuthBlock beginnt nicht stillschweigend von vorn.
	again.node.receive({ resetAuthBlock: true });
	await until(() => again.errors.length === 2);
	assert.equal(again.errors[1].fintsError.code, 'STORAGE');
	assert.equal(fs.readFileSync(file, 'utf8'), damaged);
});

test('Fehler ohne eigenen Code, etwa vom Dateisystem, kommen als ERROR an', async () => {
	// Die Liste der gesehenen Buchungen wird unlesbar, während die Bank antwortet: An ihrer Stelle liegt
	// dann ein Ordner. Vor dem Abruf war sie noch in Ordnung.
	const t = await start({}, { account: GIRO, onlyNew: true });
	t.bank.onAnswer = () => fs.mkdirSync(path.join(stateDir, 'seen-req.json'), { recursive: true });
	await t.run();
	assert.equal(t.errors.length, 1);
	assert.match(t.errors[0].error.message, /EISDIR/);
	assert.equal(t.errors[0].fintsError.code, 'ERROR', 'fremde Codes wie EISDIR gehören nicht in msg.fintsError.code');
	assert.deepEqual(t.out, []);
});

test('beschädigte Liste der gesehenen Buchungen: Fehler STORAGE vor dem Kontakt zur Bank, kein stiller Neuanfang', async () => {
	let t = await start({}, { account: GIRO, onlyNew: true, skipFirst: true });
	await t.run();
	assert.deepEqual(t.out, [], 'erster Abruf merkt sich nur den Bestand');
	const bank = t.bank;
	bank.entries[GIRO].push({ date: '2026-11-15', amount: 9.99, name: 'Erstattung', iban: 'DE44500105175407324931', purpose: 'Gutschrift', ref: 'R-1005' });
	const file = path.join(stateDir, 'seen-req.json');

	for (const damaged of ['{"version":1,"accounts":{"DE0270', '{"version":2,"konten":{}}']) {
		// Die Datei wird beschädigt (oder stammt von einer Fassung mit anderem Aufbau); Node-RED startet neu.
		const intact = fs.readFileSync(file, 'utf8');
		fs.writeFileSync(file, damaged);
		await helper.unload();
		t = await start(bank, { account: GIRO, onlyNew: true, skipFirst: true });
		const requests = bank.requests.length;
		await t.run();
		assert.equal(t.errors.length, 1);
		assert.equal(t.errors[0].fintsError.code, 'STORAGE');
		assert.match(t.errors[0].error.message, /Liste der bereits ausgegebenen Buchungen lässt sich nicht lesen/);
		assert.match(t.errors[0].error.message, /seen-req\.json/);
		assert.equal(bank.requests.length, requests, 'kein Kontakt zur Bank');
		assert.equal(fs.readFileSync(file, 'utf8'), damaged, 'die Datei bleibt unverändert');
		assert.deepEqual(t.out, []);
		assert.equal(t.nodeStatus.at(-1).fill, 'red');
		fs.writeFileSync(file, intact); // aus der Sicherung wiederhergestellt
	}

	// Mit der wiederhergestellten Liste kommt genau die neue Buchung – sie wurde weder verschluckt noch
	// kommen die alten noch einmal.
	await helper.unload();
	t = await start(bank, { account: GIRO, onlyNew: true, skipFirst: true });
	await t.run();
	assert.equal(t.out.length, 1);
	assert.deepEqual(t.out[0].payload.map((p) => p.purpose), ['Gutschrift']);

	// Ohne „nur neue Buchungen“ braucht der Node die Liste nicht: Dann stört auch eine beschädigte nicht.
	fs.writeFileSync(file, 'kein JSON');
	await helper.unload();
	t = await start(bank, { account: GIRO });
	await t.run();
	assert.deepEqual(t.errors, []);
	assert.equal(t.out[0].payload.length, 5);
});

test('Umsätze, die sich nicht lesen lassen: Fehler statt „0 Buchungen“, und nichts gilt als ausgegeben', async () => {
	// Ohne die Erkennung in lib/redact.js endete der Abruf grün mit einer leeren Liste.
	const t = await start({ camtDefects: { [GIRO]: 'no-balance' } }, { account: GIRO, onlyNew: true, sendEmpty: true });
	await t.run();
	assert.equal(t.errors.length, 1);
	assert.equal(t.errors[0].fintsError.code, 'REQUEST');
	assert.match(t.errors[0].error.message, /ließen sich aber nicht lesen/);
	assert.deepEqual(t.out, [], 'auch keine leere Liste');
	assert.equal(t.nodeStatus.at(-1).fill, 'red');
	assert.ok(!t.states().includes('done'));

	// Liefert die Bank wieder lesbare Umsätze, kommen alle Buchungen: Gemerkt wurde nichts.
	delete t.bank.camtDefects[GIRO];
	await t.run();
	assert.equal(t.out.length, 1);
	assert.equal(t.out[0].payload.length, 4);
});

test('Node ohne Bankzugang meldet einen Fehler', async () => {
	globalThis.fetch = () => {
		throw new Error('darf nicht aufgerufen werden');
	};
	await helper.load(nodes, flow({ bank: '' }), {});
	const errors = [];
	helper.getNode('errors').on('input', (msg) => errors.push(msg));
	helper.getNode('req').receive({});
	await until(() => errors.length === 1);
	assert.match(errors[0].error.message, /Kein Bankzugang/);
	assert.deepEqual(errors[0].fintsError, { code: 'CONFIG' });
});

test('PIN, die sich nicht übertragen lässt, oder eine fehlende Umgebungsvariable: Fehler CONFIG statt eines Fehlversuchs', async () => {
	const pins = { '12€45': /PIN \(enthält Zeichen/, '${FINTS_TEST_GIBT_ES_NICHT}': /PIN \(die eingetragene Umgebungsvariable gibt es nicht/ };
	for (const [pin, expected] of Object.entries(pins)) {
		const t = await start({}, {}, { bank: { ...credentials.bank, pin } });
		await t.run();
		assert.equal(t.errors[0].fintsError.code, 'CONFIG');
		assert.match(t.errors[0].error.message, expected);
		assert.ok(!t.errors[0].error.message.includes(pin), 'die Meldung nennt die PIN nicht');
		assert.equal(t.bank.requests.length, 0);
		await helper.unload();
	}
});

test('PIN aus einer Umgebungsvariablen, mit Zeilenende und einem Umlaut aus zwei Zeichen', async () => {
	// So kommt sie etwa aus einer Datei, die Docker als Secret einbindet.
	process.env.FINTS_TEST_PIN = 'Ba\u0308r12345\n';
	try {
		const t = await start({ pin: 'Bär12345' }, { account: GIRO }, { bank: { ...credentials.bank, pin: '${FINTS_TEST_PIN}' } });
		await t.run();
		assert.deepEqual(t.errors, []);
		assert.equal(t.bank.failedLogins, 0);
		assert.equal(t.out.length, 1);
	} finally {
		delete process.env.FINTS_TEST_PIN;
	}
});

test('unvollständiger Bankzugang: Fehler nennt die fehlenden Angaben', async () => {
	const t = await start({}, {}, { bank: { userId: 'vrnetkey1' } });
	await t.run();
	assert.equal(t.errors[0].fintsError.code, 'CONFIG');
	assert.match(t.errors[0].error.message, /Produkt-ID.*PIN/);
	assert.equal(t.bank.requests.length, 0);
});

test('TAN-Verfahren mit Eingabe: Anforderung am zweiten Ausgang, Antwort per msg.tan', async () => {
	const t = await start({ loginNeedsApproval: true, tanMethods: [{ id: 962, name: 'Smart-TAN plus manuell', decoupled: false }] }, { account: GIRO });
	t.trigger();
	await until(() => t.states().includes('tan-required'));
	assert.equal(t.status.at(-1).payload.challenge, 'Bitte geben Sie die TAN für die Anmeldung ein.');
	assert.ok(t.nodeStatus.some((s) => s.fill === 'yellow' && /TAN nötig/.test(s.text)));
	assert.deepEqual(t.out, []);

	t.node.receive({ tan: 123456 }); // auch als Zahl
	await until(() => t.states().includes('done'));
	assert.equal(t.out.length, 1);
	assert.equal(t.out[0].payload.length, 4);
	assert.equal(t.out[0].tan, undefined, 'die TAN wandert nicht in die Ausgangsnachricht');
	assert.deepEqual(t.errors, []);

	// Eine TAN ohne wartenden Auftrag wird nicht als Auslöser missverstanden
	const requests = t.bank.requests.length;
	t.node.receive({ tan: '999999' });
	await tick(50);
	assert.equal(t.bank.requests.length, requests);
	assert.ok(t.warnings.some((w) => /kein Auftrag/.test(w)));
});

test('unbrauchbare TAN: geht nicht an die Bank, und der Node wartet weiter', async () => {
	const t = await start({ loginNeedsApproval: true, tan: '012345', tanMethods: [{ id: 962, name: 'Smart-TAN plus manuell', decoupled: false }] }, { account: GIRO });
	t.trigger();
	await until(() => t.states().includes('tan-required'));
	const requests = t.bank.requests.length;
	for (const tan of [12345, '', '  ', null, {}, true, -123456, 1234.56]) {
		t.node.receive({ tan });
	}
	await until(() => t.warnings.length === 8);
	assert.ok(t.warnings.every((w) => /^msg\.tan .*An die Bank ging nichts/.test(w)));
	assert.match(t.warnings[0], /führende Nullen/);
	assert.ok(!t.warnings.some((w) => w.includes('12345')), 'die TAN steht nicht in der Warnung');
	assert.equal(t.bank.requests.length, requests);

	t.node.receive({ tan: ' 012345 ' });
	await until(() => t.states().includes('done'));
	assert.equal(t.out.length, 1);
	assert.deepEqual(t.errors, []);

	// Auch ohne wartenden Auftrag löst eine leere TAN keinen Abruf aus.
	const after = t.bank.requests.length;
	t.node.receive({ tan: '' });
	await tick(50);
	assert.equal(t.bank.requests.length, after);
	assert.match(t.warnings.at(-1), /kein Auftrag/);
});

test('TAN-Medium aus dem Bankzugang: steht schon in der Anmeldung, der Umlaut als ein Zeichen', async () => {
	// Wie die Sparkasse: Das Verfahren verlangt die Bezeichnung, und eine unbekannte lehnt die Bank ab. Im
	// Bankzugang steht sie hier mit Leerzeichen am Ende und mit einem ä aus zwei Zeichen (a und Trema), wie es
	// aus einem Dateinamen unter macOS kommt.
	const sparkasse = { tanMethods: [{ id: 923, name: 'pushTAN 2.0', decoupled: true, mediaRequired: 2, mediaCount: 5 }], tanMedia: ['Alle Geräte'] };
	const t = await start(sparkasse, { operation: 'accounts' }, credentials, { tanMediaName: 'Alle Gera\u0308te ' });
	await t.run();

	assert.deepEqual(t.errors, []);
	assert.equal(t.out.length, 1);
	assert.deepEqual(t.out[0].tanMethods, [{ id: 923, name: 'pushTAN 2.0', decoupled: true, selected: true, tanMedia: ['Alle Geräte'] }]);
	const login = t.bank.requests.find((r) => r.secFunc === 923);
	assert.equal(login.hktan.tanMedia, 'Alle Geräte');
	assert.equal(t.bank.unknownMedia, 0);
});

test('fehlt das TAN-Medium, das die Bank verlangt: Fehler CONFIG, und keine Anmeldung, die sie ablehnen könnte', async () => {
	const sparkasse = { tanMethods: [{ id: 923, name: 'pushTAN 2.0', decoupled: true, mediaRequired: 2, mediaCount: 5 }], tanMedia: ['Alle Geräte'] };
	const t = await start(sparkasse, { operation: 'accounts' });
	await t.run();

	assert.equal(t.errors.length, 1);
	assert.equal(t.errors[0].fintsError.code, 'CONFIG');
	assert.match(t.errors[0].error.message, /verlangt die Bezeichnung eines TAN-Mediums/);
	assert.deepEqual(t.out, []);
	assert.ok(!t.bank.requests.some((r) => r.secFunc === 923));
	assert.equal(t.bank.unknownMedia, 0);
});

/** Fragt den Admin-Endpunkt ab, über den der Editor die Auswahl für TAN-Verfahren und TAN-Medium holt. */
async function tanMethodsFor(id) {
	const response = await helper.request().get(`/fints-config/${id}/tan-methods`);
	return { status: response.status, body: response.body, text: response.text, cache: response.headers['cache-control'] };
}

test('Auswahl für den Editor: Der Endpunkt nennt die erlaubten TAN-Verfahren, sobald die Bank sie genannt hat – ohne sie selbst zu fragen', async () => {
	const two = [
		{ id: 962, name: 'Smart-TAN plus manuell', decoupled: false },
		{ id: 972, name: 'Smart-TAN plus optisch', decoupled: false },
	];
	const t = await start({ loginNeedsApproval: true, tanMethods: two }, { operation: 'accounts' });

	// Vor dem ersten Abruf: nichts bekannt, und die Bank bleibt ungefragt.
	const before = await tanMethodsFor('bank');
	assert.equal(before.status, 200);
	assert.equal(before.cache, 'no-store');
	assert.deepEqual(before.body, { blz: '70093400', complete: false, automatic: null, tanMethods: [] });
	assert.equal(t.bank.requests.length, 0);
	assert.ok(!fs.existsSync(path.join(stateDir, 'bank-bank.json')), 'nachsehen legt nichts ab');

	// Der erste Abruf endet mit CONFIG: zwei Verfahren, keines eindeutig. Die Auswahl steht trotzdem bereit.
	await t.run();
	assert.equal(t.errors.length, 1);
	assert.equal(t.errors[0].fintsError.code, 'CONFIG');
	const requests = t.bank.requests.length;
	const known = await tanMethodsFor('bank');
	assert.equal(known.status, 200);
	assert.deepEqual(known.body.tanMethods, [
		{ id: 962, name: 'Smart-TAN plus manuell', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] },
		{ id: 972, name: 'Smart-TAN plus optisch', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] },
	]);
	assert.deepEqual([known.body.blz, known.body.complete, known.body.automatic, known.body.bankName], ['70093400', false, null, 'VR-Bank Testhausen eG']);
	assert.equal(t.bank.requests.length, requests, 'der Endpunkt meldet sich nicht bei der Bank an');
	// Keine Zugangsdaten: weder Benutzerkennung noch PIN noch Produkt-ID
	for (const secret of Object.values(credentials.bank)) {
		assert.ok(!known.text.includes(secret), 'Zugangsdaten in der Antwort');
	}

	// Der Nutzer wählt im Editor 972 und deployt: Der neue Bankzugang kennt die Auswahl aus der Ablage.
	const bank = t.bank;
	await helper.unload();
	const next = await start(bank, { operation: 'accounts' }, credentials, { tanMethodId: '972' });
	assert.deepEqual((await tanMethodsFor('bank')).body.tanMethods.map((m) => m.id), [962, 972]);
	next.trigger();
	await until(() => next.states().includes('tan-required'));
	next.node.receive({ tan: '123456' });
	await until(() => next.states().includes('done'));
	const done = await tanMethodsFor('bank');
	assert.deepEqual([done.body.complete, done.body.automatic], [true, 972]);
	assert.ok(!done.text.includes('123456'), 'auch die TAN steht nicht in der Antwort');
});

test('Auswahl für den Editor: unbekannter oder fremder Node – 404, und nichts über andere Nodes', async () => {
	await start({}, { operation: 'accounts' });
	// noch nicht deployt (der Editor kennt die ID schon, Node-RED nicht), ein anderer Node-Typ
	for (const id of ['gibt-es-nicht', 'req', 'out']) {
		const answer = await tanMethodsFor(id);
		assert.equal(answer.status, 404, id);
		assert.deepEqual(answer.body, { error: 'not_found' });
	}
});

test('Auswahl für den Editor, wie bei der Sparkasse: Pflichtangabe schon nach dem ersten Abruf, die Bezeichnung nach der Erstanmeldung', async () => {
	const sparkasse = { tanMethods: [{ id: 923, name: 'pushTAN 2.0', decoupled: true, mediaRequired: 2, mediaCount: 5 }], tanMedia: ['Alle Geräte'] };
	const t = await start(sparkasse, { operation: 'accounts' });
	await t.run();
	assert.equal(t.errors[0].fintsError.code, 'CONFIG');
	const before = await tanMethodsFor('bank');
	assert.deepEqual(before.body.tanMethods, [{ id: 923, name: 'pushTAN 2.0', decoupled: true, tanMediaRequirement: 'required', tanMedia: [] }]);
	assert.equal(before.body.automatic, 923);

	const bank = t.bank;
	await helper.unload();
	const next = await start(bank, { operation: 'accounts' }, credentials, { tanMediaName: 'Alle Geräte' });
	await next.run();
	assert.deepEqual(next.errors, []);
	const after = await tanMethodsFor('bank');
	assert.equal(after.body.complete, true);
	assert.deepEqual(after.body.tanMethods[0].tanMedia, ['Alle Geräte']);
});

// Die beiden letzten Tests benutzen helper.setFlows(). Danach kommen bei keinem späteren helper.load() mehr
// Credentials an. Sie müssen deshalb die letzten bleiben, und nur der erste von ihnen darf Credentials brauchen.
test('gelöschte Nodes räumen ihre Dateien auf', async () => {
	const t = await start({}, { onlyNew: true });
	await t.run();
	assert.deepEqual(fs.readdirSync(stateDir).sort(), ['bank-bank.json', 'seen-req.json']);
	await helper.setFlows([{ id: 'tab', type: 'tab', label: 'Test' }]);
	await tick(50);
	assert.deepEqual(fs.readdirSync(stateDir), []);
});

test('deaktivierte Nodes behalten ihre Dateien', async () => {
	// Node-RED meldet einem Node beim Deaktivieren dasselbe wie beim Löschen (removed). Die Dateien müssen
	// das überstehen: Sonst gälten nach dem Wiedereinschalten alle Buchungen wieder als neu (oder würden mit
	// „beim ersten Abruf nur merken“ verschluckt), und mit dem Stand des Bankzugangs gingen die Anmeldesperre
	// und die Kundensystem-ID verloren.
	const files = ['bank-bank.json', 'seen-req.json'];
	const prepare = async () => {
		await helper.load(nodes, flow(), {});
		fs.mkdirSync(stateDir, { recursive: true });
		for (const file of files) {
			fs.writeFileSync(path.join(stateDir, file), '{}');
		}
	};
	const cases = {
		'Node deaktiviert': flow({ d: true }),
		'Tab deaktiviert': flow().map((n) => (n.id === 'tab' ? { ...n, disabled: true } : n)),
		'Bankzugang deaktiviert': flow({}, { d: true }),
		'beide nur geändert': flow({ name: 'umbenannt' }, { name: 'Andere Bank' }),
	};
	for (const [name, next] of Object.entries(cases)) {
		await prepare();
		await helper.setFlows(next);
		await tick(50);
		assert.deepEqual(fs.readdirSync(stateDir).sort(), files, name);
		await helper.unload();
		fs.rmSync(stateDir, { recursive: true, force: true });
	}
	// Gegenprobe: Ist ein Node wirklich gelöscht, verschwindet seine Datei – und nur seine.
	await prepare();
	await helper.setFlows(flow().filter((n) => n.id !== 'req'));
	await tick(50);
	assert.deepEqual(fs.readdirSync(stateDir), ['bank-bank.json']);
	await helper.setFlows([{ id: 'tab', type: 'tab', label: 'Test' }]);
	await tick(50);
	assert.deepEqual(fs.readdirSync(stateDir), []);
});
