'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createFakeBank } = require('./fake-bank');
const { BankSession, sleep } = require('../lib/session');
const { MemoryStore } = require('../lib/store');
const loader = require('../lib/loader');

const GIRO = 'DE02700934000000123456';
const realFetch = globalThis.fetch;

test.afterEach(() => {
	globalThis.fetch = realFetch;
});

/** Bank, Sitzung und Protokolle für einen Test. */
async function setup(bankOptions = {}, settings = {}, store = new MemoryStore()) {
	const bank = bankOptions.fetch ? bankOptions : await createFakeBank(bankOptions);
	globalThis.fetch = bank.fetch;
	const waits = [];
	const logs = [];
	const events = [];
	const session = new BankSession({
		loadLib: loader.load,
		store,
		sleep: async (ms) => {
			waits.push(ms);
		},
		log: (level, text) => logs.push({ level, text }),
		settings: {
			blz: '70093400',
			url: 'https://fints.bank.test/cgi-bin/hbciservlet',
			productId: 'PRODUCT123',
			userId: 'vrnetkey1',
			pin: '12345',
			...settings,
		},
	});
	const ctx = { notify: (event) => events.push(event) };
	return { bank, session, store, waits, logs, events, ctx };
}

function rejectsWithCode(promise, code) {
	return assert.rejects(promise, (err) => {
		assert.equal(err.code, code, `erwartet ${code}, bekommen ${err.code}: ${err.message}`);
		return true;
	});
}

test('erste Anmeldung: wählt die App-Freigabe, wartet im Takt der Bank und legt die Bankdaten ab', async () => {
	const { bank, session, store, waits, events, ctx } = await setup();
	const info = await session.accounts(ctx);

	assert.equal(info.bank.name, 'VR-Bank Testhausen eG');
	assert.deepEqual(
		info.accounts.map((a) => a.iban),
		[GIRO, 'DE29700934000000654321'],
	);
	assert.equal(info.accounts[0].bic, 'GENODEF1ISV');
	assert.equal(info.accounts[0].canStatements, true);
	assert.deepEqual(info.tanMethods, [
		{ id: 946, name: 'SecureGo plus (Direktfreigabe)', decoupled: true, selected: true, tanMedia: [] },
	]);

	// Ablauf: Einschritt-Anmeldung, dann Anmeldung mit 946, drei Statusabfragen, IBANs, Ende
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN', 'HKEND', 'HKIDN+HKVVB+HKTAN', 'HKTAN', 'HKTAN', 'HKTAN', 'HKSPA', 'HKEND']);
	assert.equal(bank.requests[0].secFunc, 999);
	assert.equal(bank.requests[2].secFunc, 946);
	const hktan = bank.requests[2].hktan;
	assert.equal(hktan.header.version, 7);
	assert.equal(hktan.tanProcess, '4');
	assert.equal(hktan.tanMedia, undefined, 'Atruvia lehnt ein TAN-Medium bei Verfahren 946 ab');
	assert.equal(bank.requests[3].hktan.tanProcess, 'S');

	// Wartezeiten: erst die von der Bank genannten 4 s, dann je 2 s
	assert.deepEqual(waits, [4000, 2000, 2000]);
	assert.deepEqual(
		events.map((e) => e.state),
		['synchronizing', 'approval-required', 'approved'],
	);
	assert.equal(events[1].challenge, 'Bitte geben Sie die Anmeldung in der VR SecureGo plus App frei.');
	assert.deepEqual(events[1].tanMethod, { id: 946, name: 'SecureGo plus (Direktfreigabe)' });

	// Ablage: Bankdaten ja, PIN und Benutzerkennung im Klartext nein
	assert.equal(store.data.tanMethodId, 946);
	assert.equal(store.data.bankingInformation.systemId, 'SYSTEM-4711');
	assert.equal(store.data.bankingInformation.upd.bankAccounts.length, 2);
	const stored = JSON.stringify(store.data);
	assert.ok(!stored.includes('12345"'), 'PIN darf nicht gespeichert werden');
	assert.ok(!stored.includes('"pin"'));
});

test('Umsätze: kommen als CAMT über HKCAZ, mit Zeitraum, Umlauten und eigenen IDs für gleiche Buchungen', async () => {
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false });
	const result = await session.statements('DE02 7009 3400 0000 1234 56', '2026-11-01', '2026-11-19', ctx);

	const request = bank.requests.find((r) => r.ids.includes('HKCAZ'));
	const hkcaz = request.segments.find((s) => s.header.segId === 'HKCAZ');
	assert.equal(hkcaz.account.iban, GIRO);
	assert.equal(hkcaz.from.toISOString().slice(0, 10), '2026-11-01');
	assert.equal(hkcaz.to.toISOString().slice(0, 10), '2026-11-19');
	assert.deepEqual(hkcaz.acceptedCamtFormats, ['urn:iso:std:iso:20022:tech:xsd:camt.052.001.08']);
	assert.equal(request.hktan.segId, 'HKCAZ');
	assert.equal(request.hktan.tanMedia, undefined);
	assert.ok(!bank.trace().some((t) => t.includes('HKKAZ')), 'MT940 darf nicht angefragt werden');

	assert.equal(result.account.iban, GIRO);
	assert.equal(result.transactions.length, 4);
	assert.deepEqual(result.transactions[0], {
		iban: GIRO,
		accountNumber: '123456',
		bookingDate: '2026-11-02',
		valueDate: '2026-11-02',
		amount: 2500,
		currency: 'EUR',
		name: 'Arbeitgeber GmbH',
		counterpartAccount: 'DE89370400440532013000',
		purpose: 'Gehalt 11/2026',
		bookingText: 'Gutschrift',
		endToEndReference: 'LOHN-2026-11',
		bankReference: 'R-1001',
		id: result.transactions[0].id,
	});
	const bakery = result.transactions[1];
	assert.equal(bakery.name, 'Bäckerei Müller');
	assert.equal(bakery.purpose, 'Brötchen & Kuchen');
	assert.equal(bakery.amount, -12.5);
	assert.equal(bakery.mandateReference, 'M-77');
	assert.equal(bakery.endToEndReference, undefined, 'Platzhalter NOTPROVIDED wird weggelassen');

	// Zwei identische Buchungen am selben Tag bleiben unterscheidbar
	assert.equal(result.transactions[2].id, `${bakery.id}-2`);
	assert.equal(new Set(result.transactions.map((t) => t.id)).size, 4);
	assert.deepEqual(result.balance, { amount: 1675.01, currency: 'EUR', date: '2026-11-18' });

	// Gleicher Abruf, gleiche IDs
	const again = await session.statements(GIRO, '2026-11-01', '2026-11-19', ctx);
	assert.deepEqual(
		again.transactions.map((t) => t.id),
		result.transactions.map((t) => t.id),
	);

	// Der Zeitraum wird an die Bank durchgereicht
	const narrow = await session.statements(GIRO, '2026-11-10', undefined, ctx);
	assert.deepEqual(
		narrow.transactions.map((t) => t.purpose),
		['Miete November'],
	);
});

test('Neustart: gespeicherte Bankdaten werden weiterverwendet, ohne neue Synchronisation', async () => {
	const first = await setup();
	await first.session.accounts(first.ctx);
	const callsBefore = first.bank.requests.length;

	const second = await setup(first.bank, {}, first.store);
	const result = await second.session.statements(GIRO, '2026-11-01', undefined, second.ctx);
	assert.equal(result.transactions.length, 4);

	const trace = first.bank.trace().slice(callsBefore);
	assert.deepEqual(trace, ['HKIDN+HKVVB+HKTAN', 'HKCAZ+HKTAN', 'HKEND']);
	const hkidn = first.bank.requests[callsBefore].segments.find((s) => s.header.segId === 'HKIDN');
	assert.equal(hkidn.systemId, 'SYSTEM-4711', 'die einmal vergebene System-ID bleibt');
	assert.deepEqual(second.events, [], 'keine erneute Freigabe');
	assert.deepEqual(second.waits, []);
});

test('Freigabe für den Umsatzabruf: wird gemeldet und abgewartet', async () => {
	const { session, events, waits, ctx } = await setup({ loginNeedsApproval: false, statementsNeedApproval: true, pollsUntilApproved: 1 });
	const result = await session.statements(GIRO, '2026-01-01', undefined, ctx);
	assert.equal(result.transactions.length, 4);
	assert.deepEqual(
		events.map((e) => [e.state, e.operation]),
		[
			['synchronizing', undefined],
			['approval-required', 'statements'],
			['approved', 'statements'],
		],
	);
	assert.equal(events[1].challenge, 'Bitte geben Sie den Umsatzabruf in der VR SecureGo plus App frei.');
	assert.deepEqual(waits, [4000, 2000]);
});

test('Freigabe bei Anmeldung und Abruf nacheinander: beide werden einzeln gemeldet', async () => {
	const first = await setup();
	await first.session.accounts(first.ctx);
	// Später verlangt die Bank bei einem Abruf wieder eine Freigabe für Anmeldung und Auftrag
	first.bank.loginApproved = false;
	first.bank.statementsNeedApproval = true;
	first.bank.pollsUntilApproved = 0;
	const second = await setup(first.bank, {}, first.store);
	const result = await second.session.statements(GIRO, '2026-11-01', undefined, second.ctx);
	assert.equal(result.transactions.length, 4);
	assert.deepEqual(
		second.events.map((e) => e.state),
		['approval-required', 'approval-required', 'approved'],
	);
	assert.notEqual(second.events[0].challenge, second.events[1].challenge);
});

test('falsche PIN: nach der Ablehnung gibt es keine weiteren Anmeldeversuche', async () => {
	const { bank, session, store, logs, ctx } = await setup({}, { pin: 'falsch' });

	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'BANK');
		assert.equal(err.authFailure, true);
		assert.match(err.message, /\[9931\] Anmeldename oder PIN ist falsch\./);
		assert.deepEqual(err.bankAnswers.map((a) => a.code).sort(), [9800, 9931]);
		return true;
	});
	assert.equal(bank.failedLogins, 1);
	assert.equal(store.data.authFailures, 1);
	assert.ok(logs.some((l) => l.level === 'warn'));

	// Gleiche Sitzung: kein Kontakt zur Bank mehr
	await rejectsWithCode(session.accounts(ctx), 'AUTH_BLOCKED');
	await rejectsWithCode(session.statements(GIRO, '2026-11-01', undefined, ctx), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 1);

	// Neu deployt (neue Sitzung), PIN immer noch falsch: genau ein weiterer Versuch
	const redeployed = await setup(bank, { pin: 'auch falsch' }, store);
	await rejectsWithCode(redeployed.session.accounts(redeployed.ctx), 'BANK');
	assert.equal(bank.failedLogins, 2);
	assert.equal(store.data.authFailures, 2);

	// Danach hilft auch ein Neustart nicht mehr – selbst mit richtiger PIN, bis die Sperre aufgehoben wird
	const third = await setup(bank, {}, store);
	await assert.rejects(third.session.accounts(third.ctx), (err) => {
		assert.equal(err.code, 'AUTH_BLOCKED');
		assert.match(err.message, /msg\.reset = true/);
		return true;
	});
	assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');

	third.session.resetAuthBlock();
	const info = await third.session.accounts(third.ctx);
	assert.equal(info.accounts.length, 2);
	assert.equal(store.data.authFailures, 0);
});

test('unbekannter Fehlercode schon bei der Anmeldung gilt vorsichtshalber als Anmeldefehler', async () => {
	const { bank, session, ctx } = await setup({ wrongPinAnswer: [9999, 'Verarbeitung nicht möglich.'] }, { pin: 'falsch' });
	await assert.rejects(session.accounts(ctx), (err) => err.code === 'BANK' && err.authFailure === true);
	await rejectsWithCode(session.accounts(ctx), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 1);
});

test('PIN wird zwischendurch ungültig: auch mit gespeicherten Bankdaten greift die Sperre', async () => {
	const first = await setup();
	await first.session.accounts(first.ctx);
	first.bank.pin = 'neue-pin';
	const second = await setup(first.bank, {}, first.store);
	await assert.rejects(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), (err) => err.authFailure === true);
	await rejectsWithCode(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), 'AUTH_BLOCKED');
	assert.equal(first.bank.failedLogins, 1);
});

test('in der App abgelehnt: Fehler, aber keine Anmeldesperre', async () => {
	const { bank, session, store, ctx } = await setup({ rejectApproval: true });
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'BANK');
		assert.equal(err.authFailure, undefined);
		assert.match(err.message, /abgelehnt/);
		return true;
	});
	assert.equal(store.data === undefined || !store.data.authFailures, true);
	bank.rejectApproval = false;
	const info = await session.accounts(ctx);
	assert.equal(info.accounts.length, 2);
});

test('Freigabe bleibt aus: Abbruch nach der eingestellten Wartezeit', async () => {
	const { bank, session, waits, ctx } = await setup({ pollsUntilApproved: 100000 }, { approvalTimeout: 20 });
	await rejectsWithCode(session.accounts(ctx), 'APPROVAL_TIMEOUT');
	assert.ok(waits.reduce((a, b) => a + b, 0) <= 20000);
	assert.deepEqual(waits, [4000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000]);
	// Kein Anmeldefehler: später klappt es wieder
	bank.pollsUntilApproved = 0;
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
});

test('Bank begrenzt die Zahl der Statusabfragen: daran hält sich der Abruf', async () => {
	const { bank, session, ctx } = await setup({ pollsUntilApproved: 100000, decoupled: { max: 3, first: 1, next: 1 } });
	await rejectsWithCode(session.accounts(ctx), 'APPROVAL_TIMEOUT');
	assert.equal(bank.requests.filter((r) => r.hktan && r.hktan.tanProcess === 'S').length, 3);
});

test('Netzwerkfehler: verständliche Meldung, keine Sperre, nächster Versuch klappt', async () => {
	const { bank, session, ctx } = await setup({ failNextRequests: 1 });
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /fetch failed \(ECONNREFUSED\)/);
		return true;
	});
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
	assert.equal(bank.failedLogins, 0);
});

test('Bank antwortet nicht: Zeitüberschreitung statt ewigem Warten', async () => {
	const { session, ctx } = await setup({}, { requestTimeout: 1 });
	globalThis.fetch = () => new Promise(() => {});
	const started = Date.now();
	await rejectsWithCode(session.accounts(ctx), 'TIMEOUT');
	assert.ok(Date.now() - started < 3000);
});

test('unbekanntes Konto: Fehler nennt die bekannten Konten', async () => {
	const { session, ctx } = await setup({ loginNeedsApproval: false });
	await assert.rejects(session.statements('DE00000000000000000000', '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'ACCOUNT');
		assert.match(err.message, /DE02700934000000123456, DE29700934000000654321/);
		return true;
	});
	// Kontonummer statt IBAN geht auch
	const byNumber = await session.statements('654321', '2026-11-01', undefined, ctx);
	assert.equal(byNumber.account.iban, 'DE29700934000000654321');
	assert.equal(byNumber.transactions.length, 1);
});

test('Kontostand', async () => {
	const { session, ctx } = await setup({ loginNeedsApproval: false });
	const result = await session.balance(GIRO, ctx);
	assert.deepEqual(result.balance, { amount: 1675.01, currency: 'EUR', date: '2026-11-18' });
	assert.equal(result.account.iban, GIRO);
});

test('fehlende Einstellungen: Fehler ohne Kontakt zur Bank', async () => {
	const { bank, session, ctx } = await setup({}, { productId: '', pin: '', url: 'http://unsicher.test' });
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'CONFIG');
		assert.match(err.message, /Produkt-ID/);
		assert.match(err.message, /FinTS-URL/);
		assert.match(err.message, /PIN/);
		return true;
	});
	assert.equal(bank.requests.length, 0);
});

test('eingestelltes TAN-Verfahren, das die Bank nicht anbietet: Fehler nennt die verfügbaren', async () => {
	const { session, ctx } = await setup({}, { tanMethodId: 962 });
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'CONFIG');
		assert.match(err.message, /946 „SecureGo plus \(Direktfreigabe\)“ \(App-Freigabe\)/);
		return true;
	});
});

test('anderer Zugang: gespeicherte Bankdaten des alten Zugangs werden nicht verwendet', async () => {
	const first = await setup();
	await first.session.accounts(first.ctx);
	const before = first.bank.requests.length;
	first.bank.userId = 'anderer-nutzer';
	first.bank.loginApproved = false;
	const second = await setup(first.bank, { userId: 'anderer-nutzer' }, first.store);
	await second.session.accounts(second.ctx);
	assert.equal(first.bank.trace()[before], 'HKIDN+HKVVB+HKSYN', 'neue Synchronisation von vorn');
});

test('resync verwirft die Bankdaten und meldet sich neu an', async () => {
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false });
	await session.accounts(ctx);
	const before = bank.requests.length;
	await session.accounts(ctx);
	assert.equal(bank.requests.length, before, 'ohne resync kein Kontakt zur Bank');
	await session.accounts(ctx, { resync: true });
	assert.equal(bank.trace()[before], 'HKIDN+HKVVB+HKSYN');
});

test('Abrufe laufen nacheinander, nie gleichzeitig', async () => {
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false });
	const results = await Promise.all([
		session.statements(GIRO, '2026-11-01', undefined, ctx),
		session.statements('DE29700934000000654321', '2026-11-01', undefined, ctx),
		session.balance(GIRO, ctx),
	]);
	assert.deepEqual([results[0].transactions.length, results[1].transactions.length, results[2].balance.amount], [4, 1, 1675.01]);
	// Nur eine Synchronisation, und kein Dialog beginnt, bevor der vorige beendet ist
	const trace = bank.trace();
	assert.equal(trace.filter((t) => t.includes('HKSYN')).length, 1);
	let open = false;
	for (const step of trace) {
		if (step.startsWith('HKIDN')) {
			assert.equal(open, false, 'Dialog begonnen, während ein anderer offen war');
			open = true;
		} else if (step === 'HKEND') {
			open = false;
		}
	}
});

test('Abbruch während des Wartens auf die Freigabe', async () => {
	const bank = await createFakeBank({ pollsUntilApproved: 100000 });
	globalThis.fetch = bank.fetch;
	const session = new BankSession({
		loadLib: loader.load,
		store: new MemoryStore(),
		sleep, // echtes Warten
		settings: { blz: '70093400', url: 'https://fints.bank.test/x', productId: 'P', userId: 'vrnetkey1', pin: '12345' },
	});
	const pending = session.accounts({});
	setTimeout(() => session.close(), 200);
	const started = Date.now();
	await rejectsWithCode(pending, 'ABORTED');
	assert.ok(Date.now() - started < 2000);
});

test('Debug-Ausgabe: FinTS-Nachrichten landen im Log, die PIN nicht', async () => {
	const pin = 'Geheim+99'; // das Pluszeichen wird in FinTS als ?+ übertragen
	const { session, ctx } = await setup({ loginNeedsApproval: false, pin }, { debug: true, pin });
	const lines = [];
	const original = console.log;
	const capture = (...args) => lines.push(args.join(' '));
	console.log = capture;
	try {
		await session.accounts(ctx);
		assert.equal(console.log, capture, 'der Filter ist nach dem Aufruf wieder entfernt');
	} finally {
		console.log = original;
	}
	const output = lines.join('\n');
	assert.match(output, /HKIDN/);
	assert.match(output, /\*\*\*/);
	assert.ok(!output.includes('Geheim'), 'PIN im Log gefunden');
});

const SMART_TAN = { id: 962, name: 'Smart-TAN plus manuell', decoupled: false };
const SMART_TAN_OPTISCH = { id: 972, name: 'Smart-TAN plus optisch', decoupled: false };
const SECUREGO = { id: 946, name: 'SecureGo plus (Direktfreigabe)', decoupled: true };

test('TAN-Verfahren mit Eingabe: TAN wird angefordert, eingereicht und der Abruf fortgesetzt', async () => {
	const { bank, session, events, waits, ctx } = await setup({ tanMethods: [SMART_TAN] });
	const asked = [];
	ctx.waitForTan = async (timeoutMs) => {
		asked.push(timeoutMs);
		return '123456';
	};
	const info = await session.accounts(ctx);
	assert.equal(info.accounts.length, 2);
	assert.deepEqual(info.tanMethods.map((m) => [m.id, m.decoupled, m.selected]), [[962, false, true]]);
	assert.deepEqual(events.map((e) => e.state), ['synchronizing', 'tan-required', 'approved']);
	assert.equal(events[1].challenge, 'Bitte geben Sie die TAN für die Anmeldung ein.');
	assert.deepEqual(asked, [300000]);
	assert.deepEqual(waits, [], 'kein Statusabfragen-Takt bei TAN-Eingabe');
	const submit = bank.requests.find((r) => r.hktan && r.hktan.tanProcess === '2');
	assert.equal(submit.tan, '123456');
});

test('falsche TAN: Fehler der Bank, aber keine Anmeldesperre', async () => {
	const { session, ctx } = await setup({ tanMethods: [SMART_TAN] });
	ctx.waitForTan = async () => '000000';
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'BANK');
		assert.match(err.message, /\[9941\] TAN ungültig\./);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	ctx.waitForTan = async () => '123456';
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
});

test('TAN-Eingabe nötig, aber nicht möglich: klarer Fehler', async () => {
	const { session, ctx } = await setup({ tanMethods: [SMART_TAN] });
	await rejectsWithCode(session.accounts(ctx), 'CONFIG');
});

test('mehrere TAN-Verfahren: App-Freigabe wird bevorzugt, sonst muss die Nummer eingestellt sein', async () => {
	const preferred = await setup({ tanMethods: [SMART_TAN, SECUREGO, SMART_TAN_OPTISCH] });
	const info = await preferred.session.accounts(preferred.ctx);
	assert.deepEqual(info.tanMethods.filter((m) => m.selected).map((m) => m.id), [946]);
	assert.equal(preferred.bank.requests[2].secFunc, 946);

	const ambiguous = await setup({ tanMethods: [SMART_TAN, SMART_TAN_OPTISCH] });
	await assert.rejects(ambiguous.session.accounts(ambiguous.ctx), (err) => {
		assert.equal(err.code, 'CONFIG');
		assert.match(err.message, /962 „Smart-TAN plus manuell“, 972 „Smart-TAN plus optisch“/);
		return true;
	});
	assert.equal(ambiguous.bank.requests.filter((r) => r.secFunc !== 999).length, 0, 'keine Anmeldung mit geratenem Verfahren');

	const chosen = await setup({ tanMethods: [SMART_TAN, SMART_TAN_OPTISCH] }, { tanMethodId: 972 });
	chosen.ctx.waitForTan = async () => '123456';
	const result = await chosen.session.accounts(chosen.ctx);
	assert.deepEqual(result.tanMethods.filter((m) => m.selected).map((m) => m.id), [972]);
	assert.equal(chosen.bank.requests[2].secFunc, 972);
});
