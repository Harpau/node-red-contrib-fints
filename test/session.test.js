'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { createFakeBank, CAMT_FORMAT, CAMT_FORMAT_02 } = require('./fake-bank');
const { BankSession, sleep, describeFailure } = require('../lib/session');
const { MemoryStore } = require('../lib/store');
const { withRedactedConsole } = require('../lib/redact');
const loader = require('../lib/loader');

const GIRO = 'DE02700934000000123456';
const SPAR = 'DE29700934000000654321';
const realFetch = globalThis.fetch;

test.afterEach(() => {
	globalThis.fetch = realFetch;
});

/** Bank, Sitzung und Protokolle für einen Test. */
async function setup(bankOptions = {}, settings = {}, store = new MemoryStore(), extra = {}) {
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
		...extra,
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

function tick(ms = 20) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Speicher, dessen Schreiben und Lesen sich abschalten lässt – wie ein volles oder gesperrtes Verzeichnis. */
class FailingStore extends MemoryStore {
	load() {
		if (this.unreadable) {
			throw Object.assign(new Error("EACCES: permission denied, open 'bank-test.json'"), { code: 'EACCES' });
		}
		return super.load();
	}

	save(data) {
		if (this.failing) {
			throw Object.assign(new Error("EACCES: permission denied, open 'bank-test.json'"), { code: 'EACCES' });
		}
		super.save(data);
	}
}

async function until(predicate, timeout = 2000) {
	const started = Date.now();
	while (!predicate()) {
		if (Date.now() - started > timeout) {
			throw new Error('Zeitüberschreitung im Test: Bedingung nicht erfüllt');
		}
		await tick(5);
	}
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
	assert.equal(events[1].challenge, 'Bitte bestätigen Sie den Vorgang in Ihrer SecureGo plus App');
	assert.deepEqual(events[1].tanMethod, { id: 946, name: 'SecureGo plus (Direktfreigabe)' });
	// Der Text der Bank sagt nicht, wofür freigegeben wird – die Statusmeldung schon
	assert.equal(events[1].step, 'login');
	assert.deepEqual(events[1].bankAnswers.find((a) => a.code === 3955), {
		code: 3955,
		text: 'Sicherheitsfreigabe erfolgt über anderen Kanal.',
	});
	assert.equal(info.bank.hasSystemId, true);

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

/** Ersetzt die genannten Konsolenmethoden, solange fn läuft, und sammelt, was dort ausgegeben wird. */
async function capturingConsole(methods, fn) {
	const lines = [];
	const capture = (...args) => lines.push(args.map((a) => (a instanceof Error ? a.message : String(a))).join(' '));
	const originals = methods.map((method) => console[method]);
	for (const method of methods) {
		console[method] = capture;
	}
	try {
		await fn();
		for (const method of methods) {
			assert.equal(console[method], capture, `der Eingriff in console.${method} ist nach dem Aufruf wieder entfernt`);
		}
	} finally {
		methods.forEach((method, index) => {
			console[method] = originals[index];
		});
	}
	return lines;
}

test('Umsätze, die sich nicht lesen lassen: Fehler statt leerer Liste', async () => {
	// Dafür genügt ein Bericht ohne Saldo. lib-fints meldet das als Antwort mit success=false und error
	// (bis 1.5.3 nur als Warnung auf der Konsole, mit einer leeren Liste als Ergebnis).
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false, camtDefects: { [GIRO]: 'no-balance' } });
	const warnings = await capturingConsole(['warn'], async () => {
		await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
			assert.equal(err.code, 'REQUEST');
			assert.match(err.message, /Konto DE02700934000000123456 geliefert, sie ließen sich aber nicht lesen/);
			assert.match(err.message, /No balance information found/, 'der Grund aus der Bibliothek steht dabei');
			assert.equal(err.authFailure, undefined);
			return true;
		});
		assert.equal(bank.trace().at(-1), 'HKEND', 'der Dialog bleibt bei der Bank nicht offen');

		// Ein abgeschnittenes Dokument ebenso
		bank.camtDefects[GIRO] = 'truncated';
		await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
			assert.equal(err.code, 'REQUEST');
			assert.match(err.message, /Invalid CAMT XML structure/);
			return true;
		});

		// Das andere Konto ist nicht betroffen, und es gibt keine Anmeldesperre: Die Anmeldung war in Ordnung.
		assert.equal((await session.statements(SPAR, '2026-11-01', undefined, ctx)).transactions.length, 1);
		delete bank.camtDefects[GIRO];
		assert.equal((await session.statements(GIRO, '2026-11-01', undefined, ctx)).transactions.length, 4);
	});
	assert.deepEqual(warnings, [], 'die Warnung der Bibliothek erscheint nicht zusätzlich auf der Konsole');
	assert.equal(bank.failedLogins, 0);
});

test('Umsätze, die erst nach einer Freigabe oder TAN kommen und sich nicht lesen lassen: ebenfalls ein Fehler', async () => {
	// Verlangt die Bank eine Freigabe, liest lib-fints das Dokument erst in einer Statusabfrage oder beim
	// Einreichen der TAN. Die Erkennung muss auch dort greifen – bei einer Bank, die jede Anmeldung freigeben
	// lässt, ist das der einzige Weg.
	const defect = { camtDefects: { [GIRO]: 'no-balance' } };
	const cases = {
		'Freigabe bei jeder Anmeldung': { loginNeedsApproval: 'always', pollsUntilApproved: 1, ...defect },
		'Freigabe für den Auftrag': { loginNeedsApproval: false, statementsNeedApproval: true, pollsUntilApproved: 1, ...defect },
		'TAN für den Auftrag': { loginNeedsApproval: false, statementsNeedApproval: true, tanMethods: [SMART_TAN], ...defect },
	};
	for (const [name, bankOptions] of Object.entries(cases)) {
		const { bank, session, events, ctx } = await setup(bankOptions);
		ctx.waitForTan = async () => '123456';
		const warnings = await capturingConsole(['warn'], async () => {
			await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
				assert.equal(err.code, 'REQUEST', `${name}: ${err.message}`);
				assert.match(err.message, /ließen sich aber nicht lesen: .*No balance information found/);
				return true;
			});
		});
		assert.deepEqual(warnings, [], name);
		assert.ok(events.some((e) => e.state === 'approval-required' || e.state === 'tan-required'), `${name}: es gab eine Freigabe`);
		assert.equal(bank.failedLogins, 0);
	}
});

test('Lesefehler bei gleichzeitigen Abrufen zweier Bankzugänge: nur der betroffene scheitert', async () => {
	const first = await setup({ loginNeedsApproval: false, camtDefects: { [GIRO]: 'no-balance' } });
	const second = await setup(first.bank); // eigene Sitzung mit eigenem Stand, dieselbe Bank
	const [broken, fine] = await Promise.allSettled([
		first.session.statements(GIRO, '2026-11-01', undefined, first.ctx),
		second.session.statements(SPAR, '2026-11-01', undefined, second.ctx),
	]);
	assert.equal(broken.status, 'rejected');
	assert.equal(broken.reason.code, 'REQUEST');
	assert.equal(fine.status, 'fulfilled', fine.reason && fine.reason.message);
	assert.equal(fine.value.transactions.length, 1);
});

test('Umsätze, die sich nicht lesen lassen, setzen den Zähler der Anmeldesperre nicht zurück', async () => {
	// Zurückgesetzt wird er nur von einem Aufruf, der ganz gelingt – wie bei jedem anderen Fehler nach der
	// Anmeldung auch. Bis 0.2.0 galt ein solcher Abruf der Bibliothek als gelungen.
	const first = await setup({ loginNeedsApproval: false });
	await first.session.accounts(first.ctx);
	first.bank.pin = 'neue-pin';
	await assert.rejects(first.session.balance(GIRO, first.ctx), (err) => err.authFailure === true);
	assert.equal(first.store.data.authFailures, 1);

	// Neu deployt, die PIN stimmt wieder, aber die Umsätze sind nicht zu lesen
	first.bank.pin = '12345';
	first.bank.camtDefects[GIRO] = 'no-balance';
	const second = await setup(first.bank, {}, first.store);
	await rejectsWithCode(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), 'REQUEST');
	assert.equal(first.store.data.authFailures, 1);

	delete first.bank.camtDefects[GIRO];
	assert.equal((await second.session.statements(GIRO, '2026-11-01', undefined, second.ctx)).transactions.length, 4);
	assert.equal(first.store.data.authFailures, 0);
});

test('Teillieferungen: Umsätze, die die Bank auf mehrere Nachrichten verteilt, kommen vollständig an', async () => {
	// Zum Vergleich derselbe Abruf bei einer Bank, die alles in einer Nachricht liefert
	const whole = await setup({ loginNeedsApproval: false });
	const expected = await whole.session.statements(GIRO, '2026-11-01', undefined, whole.ctx);
	assert.equal(expected.transactions.length, 4);

	// Drei Buchungstage, je Nachricht ein Dokument: drei Nachrichten. Wann die Bank eine Freigabe verlangt,
	// entscheidet darüber, auf welchem Weg lib-fints die weiteren Teile holt. Bis 1.5.3 fehlten sie nach
	// einer Freigabe für den Auftrag, ohne dass ein Fehler gemeldet wurde.
	const cases = {
		'ohne Freigabe': { loginNeedsApproval: false },
		'Freigabe bei jeder Anmeldung': { loginNeedsApproval: 'always', pollsUntilApproved: 1 },
		'Freigabe für den Auftrag': { loginNeedsApproval: false, statementsNeedApproval: true, pollsUntilApproved: 1 },
		'TAN für den Auftrag': { loginNeedsApproval: false, statementsNeedApproval: true, tanMethods: [SMART_TAN] },
	};
	for (const [name, bankOptions] of Object.entries(cases)) {
		const { bank, session, events, ctx } = await setup({ ...bankOptions, documentsPerMessage: 1 });
		ctx.waitForTan = async () => '123456';
		await session.accounts(ctx);
		const before = bank.requests.length;
		events.length = 0;

		const result = await session.statements(GIRO, '2026-11-01', undefined, ctx);
		assert.deepEqual(result.transactions, expected.transactions, `${name}: dieselben Buchungen mit denselben IDs`);
		// Der Saldo des letzten Buchungstags steht im letzten Teil
		assert.deepEqual(result.balance, { amount: 1675.01, currency: 'EUR', date: '2026-11-10' }, name);

		// Der Auftrag, dann zweimal derselbe Auftrag mit dem Aufsetzpunkt aus der Antwort davor
		const requests = bank.requests.slice(before);
		const marks = requests.filter((r) => r.ids.includes('HKCAZ')).map((r) => r.continuationMark);
		assert.equal(marks.length, 3, name);
		assert.equal(marks[0], undefined, name);
		assert.equal(new Set(marks).size, 3, `${name}: jede Nachfrage nennt ihren eigenen Aufsetzpunkt`);
		// Fortlaufend nummeriert; die Testbank bricht den Dialog sonst ab
		assert.deepEqual(requests.map((r) => r.msgNr), requests.map((_, index) => index + 1), name);
		assert.equal(requests.at(-1).ids.includes('HKEND'), true, name);
		// Freigegeben wird höchstens einmal, nicht für jeden Teil
		const asked = events.filter((e) => e.state === 'approval-required' || e.state === 'tan-required');
		assert.equal(asked.length, name === 'ohne Freigabe' ? 0 : 1, name);
	}
});

test('Teillieferungen: Lehnt die Bank einen weiteren Teil ab, scheitert der Abruf, statt den Anfang als Ganzes auszugeben', async () => {
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false, documentsPerMessage: 1 });
	await session.accounts(ctx);
	bank.continuationAnswer = [9010, 'Verarbeitung zurzeit nicht möglich.'];
	await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'BANK');
		assert.match(err.message, /\[9010\] Verarbeitung zurzeit nicht möglich\./);
		assert.equal(err.authFailure, undefined, 'die Anmeldung war in Ordnung');
		return true;
	});
	assert.equal(store.data.authFailures, 0);

	bank.continuationAnswer = null;
	assert.equal((await session.statements(GIRO, '2026-11-01', undefined, ctx)).transactions.length, 4);
});

test('Teillieferungen: Lehnt die Bank die PIN erst bei einem weiteren Teil ab, zählt das für die Anmeldesperre', async () => {
	// Bis lib-fints 1.5.3 galt ein solcher Abruf als gelungen, mit dem ersten Teil als Ergebnis. Die
	// Ablehnung erfuhr niemand, auch die Anmeldesperre nicht.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false, documentsPerMessage: 1 });
	await session.accounts(ctx);
	bank.onAnswer = () => {
		if (bank.requests.at(-1).ids.includes('HKCAZ')) {
			bank.pin = 'inzwischen-geändert';
		}
	};
	await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'BANK');
		assert.match(err.message, /\[9931\] Anmeldename oder PIN ist falsch\./);
		assert.equal(err.authFailure, true);
		return true;
	});
	assert.equal(bank.failedLogins, 1);
	assert.equal(store.data.authFailures, 1);

	const before = bank.requests.length;
	await rejectsWithCode(session.statements(GIRO, '2026-11-01', undefined, ctx), 'AUTH_BLOCKED');
	assert.equal(bank.requests.length, before, 'kein weiterer Kontakt zur Bank');
});

test('Teillieferungen ohne Ende: Abbruch mit einem Fehler statt endloser Nachfragen', async () => {
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false, endlessContinuation: true });
	await session.accounts(ctx);
	await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /Umsatzabruf fehlgeschlagen: .*3040/);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	// Die Grenze setzt lib-fints: der Auftrag und hundert Nachfragen
	assert.equal(bank.requests.filter((r) => r.ids.includes('HKCAZ')).length, 101);
	assert.equal(store.data.authFailures, 0);
});

test('Antwort, die keine FinTS-Nachricht ist: Fehler REQUEST, nichts davon auf der Konsole, keine Sperre', async () => {
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	await session.accounts(ctx);
	bank.garbledAnswer = '<html><body>Wartungsarbeiten bis 6 Uhr</body></html>';
	const printed = await capturingConsole(['log', 'warn', 'error'], async () => {
		await assert.rejects(session.balance(GIRO, ctx), (err) => {
			assert.equal(err.code, 'REQUEST');
			assert.match(err.message, /^Saldenabruf fehlgeschlagen: /);
			assert.ok(!err.message.includes('Wartungsarbeiten'), 'die Antwort selbst steht nicht in der Meldung');
			assert.equal(err.authFailure, undefined);
			return true;
		});
	});
	// Bis lib-fints 1.5.3 stand die ganze Antwort auf der Konsole, auch ohne Debug-Option
	assert.deepEqual(printed, []);
	// Ob die Bank die Anmeldung dabei gezählt hat, weiß der Node nicht; er zählt sie nicht
	assert.equal(store.data.authFailures, 0);

	bank.garbledAnswer = null;
	assert.equal((await session.balance(GIRO, ctx)).balance.amount, 1675.01);
});

// Eine Seite, wie sie ein System vor dem FinTS-Server schickt – mit HTTP-Status 200. Der Wortlaut ist
// ausgedacht. Beobachtet ist so eine Antwort bei der HypoVereinsbank (09.12.2026, Titel „New Project -QHI“,
// text/html, 420 Zeichen); was auf jener Seite steht, ist nicht bekannt.
const REJECTION_PAGE =
	'<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Support ID: 4711</body></html>';

test('erste Anmeldung, auf die eine HTML-Seite antwortet: Die Meldung sagt, was ankam, und nichts zählt als Ablehnung', async () => {
	// Mit 0.2.1 lautete die Meldung in diesem Fall „Not all mandatory values are present in 'segHeader', expected
	// a value for element 'segNr'“: das, woran der Dekoder von lib-fints 1.6.0 an dieser Seite scheiterte
	// (ausprobiert am 09.12.2026). So meldete es ein Nutzer am selben Tag vom ersten Abruf gegen die
	// HypoVereinsbank. lib-fints 1.7.0 meldete dazu „The reply of the bank is not a FinTS message“; zu lesen
	// bekommt die Bibliothek die Seite aber gar nicht.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	bank.garbledAnswer = { body: REJECTION_PAGE, contentType: 'text/html; charset=utf-8' };
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.equal(
			err.message,
			'Anmeldung/Synchronisation fehlgeschlagen: Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer ' +
				'HTML-Seite mit dem Titel „Request Rejected“ (HTTP 200, text/html, 118 Zeichen). Bitte die FinTS-URL im Bankzugang prüfen. ' +
				'Stimmt sie, zeigt die Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang, was ankam.',
		);
		assert.match(err.cause.message, /keine FinTS-Nachricht/);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	// Die Bibliothek hat die Seite nie zu lesen bekommen und den Dialog als gescheitert beendet
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN']);
	// Ob die Bank die Anmeldung gezählt hat, weiß der Node nicht; er zählt sie nicht
	assert.equal(store.data.authFailures, 0);
	assert.equal(globalThis.fetch, bank.fetch, 'fetch ist nach dem Aufruf, was es vorher war');

	bank.garbledAnswer = null;
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
});

test('Umleitung statt einer Antwort: Die Anfrage folgt ihr nicht, und die Meldung nennt das Ziel ohne den Abfrageteil', async () => {
	// Einer Umleitung mit 307 oder 308 folgte fetch samt Inhalt der Anfrage, also samt PIN.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	await session.accounts(ctx);
	const before = bank.urls.length;
	bank.redirect = { status: 307, location: 'https://www.bank.test/wartung.html?session=4711' };
	await assert.rejects(session.balance(GIRO, ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.equal(
			err.message,
			'Saldenabruf fehlgeschlagen: Statt einer Antwort der Bank kam eine Umleitung (HTTP 307) nach https://www.bank.test/wartung.html. ' +
				'Ihr folgt der Node nicht: Die Anfrage enthält die PIN und ginge sonst an eine Adresse, die niemand eingetragen hat. ' +
				'Bitte die FinTS-URL im Bankzugang prüfen.',
		);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	assert.deepEqual(bank.urls.slice(before), ['https://fints.bank.test/cgi-bin/hbciservlet'], 'eine Anfrage, und keine an das Ziel der Umleitung');
	assert.equal(store.data.authFailures, 0, 'eine Umleitung ist keine abgelehnte Anmeldung');

	// Ein Ziel, das nur ein Pfad ist, und eine Umleitung ohne Ziel
	bank.redirect = { status: 302, location: '/neu/hbciservlet?x=1' };
	await assert.rejects(session.balance(GIRO, ctx), /Umleitung \(HTTP 302\) nach https:\/\/fints\.bank\.test\/neu\/hbciservlet\. Ihr folgt/);
	bank.redirect = { status: 301 };
	await assert.rejects(session.balance(GIRO, ctx), /Umleitung \(HTTP 301\), die kein Ziel nennt\. Ihr folgt/);

	bank.redirect = null;
	assert.equal((await session.balance(GIRO, ctx)).balance.amount, 1675.01);
});

test('Umleitung bei der ersten Anmeldung: Was aus ihrem Ziel zitiert wird, ist geschwärzt', async () => {
	const { bank, session, store, ctx } = await setup({ redirect: { status: 308, location: 'https://login.bank.test/konto/vrnetkey1/start' } });
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /^Anmeldung\/Synchronisation fehlgeschlagen: Statt einer Antwort der Bank kam eine Umleitung \(HTTP 308\) nach https:\/\/login\.bank\.test\/konto\/\*\*\*\/start\./);
		return true;
	});
	assert.deepEqual(bank.urls, ['https://fints.bank.test/cgi-bin/hbciservlet']);
	assert.equal(bank.requests.length, 0, 'die Bank hat die Anmeldung nicht gesehen');
	assert.equal(store.data.authFailures, 0);
});

test('lib-fints folgt seit 1.7.0 selbst keiner Umleitung', async () => {
	// Der Node verlässt sich nicht darauf (withWatchedFetch in lib/answer.js). Folgt eine neue Fassung der
	// Bibliothek Umleitungen wieder, schlägt der Test fehl; am Verhalten des Nodes ändert das nichts.
	const lib = await loader.load();
	const bank = await createFakeBank({ redirect: { status: 307, location: 'https://www.bank.test/wartung.html' }, strictEnvelope: false });
	globalThis.fetch = bank.fetch;
	const url = 'https://fints.bank.test/cgi-bin/hbciservlet';
	const client = new lib.FinTSClient(lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '0.2.4', url, bank.blz, bank.userId, bank.pin));

	const response = await client.synchronize();

	assert.equal(response.success, false);
	assert.equal(response.error.message, 'Request failed with status code 307');
	assert.deepEqual(bank.urls, [url]);
});

test('HTML-Seite statt der Antwort auf einen Auftrag: auch für die zweite Nachricht eines Abrufs sagt die Meldung, was ankam', async () => {
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	await session.accounts(ctx);
	// Die Anmeldung beantwortet die Bank, den Umsatzabruf danach die Seite
	bank.onAnswer = () => {
		bank.garbledAnswer = bank.requests[bank.requests.length - 1].ids.includes('HKCAZ') ? REJECTION_PAGE : null;
	};
	await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /^Umsatzabruf fehlgeschlagen: Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite mit dem Titel „Request Rejected“ \(HTTP 200, 118 Zeichen\)/);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	assert.equal(store.data.authFailures, 0);
	bank.onAnswer = null;
	bank.garbledAnswer = null;
	assert.equal((await session.statements(GIRO, '2026-11-01', undefined, ctx)).transactions.length, 4);
});

test('leere Antwort bei der ersten Anmeldung: ein Fehler, nicht „kein TAN-Verfahren gemeldet“', async () => {
	// lib-fints ließ bis 1.6.0 eine leere Antwort gelten: Für sie war das eine Nachricht ohne Segmente und ohne
	// Fehlercode. Bis 0.2.1 endete die erste Anmeldung damit im Fehler BANK „kein TAN-Verfahren gemeldet“.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	bank.garbledAnswer = '';
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.equal(
			err.message,
			'Anmeldung/Synchronisation fehlgeschlagen: Die Antwort der Bank ist leer (HTTP 200, 0 Zeichen). Bitte die FinTS-URL im Bankzugang prüfen.',
		);
		return true;
	});
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN'], 'keine weitere Nachricht in einem Dialog, den es nicht gibt');
	assert.equal(store.data.authFailures, 0);
});

test('Antwort, die nach dem Nachrichtenkopf abbricht: ein Fehler, weil die Bank darin nichts zurückmeldet', async () => {
	// lib-fints verlangt seit 1.7.0 in jeder Antwort eine Rückmeldung der Bank (HIRMG oder HIRMS). Ohne sie ist
	// nicht bekannt, was die Bank mit der Anfrage gemacht hat.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	bank.alterAnswer = (text) => text.slice(0, text.indexOf("'") + 1);
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(
			err.message,
			/^Anmeldung\/Synchronisation fehlgeschlagen: Die FinTS-Nachricht der Bank lässt sich nicht lesen\. Der Nachrichtenkopf nennt \d+ Zeichen, angekommen sind \d+ \(HTTP 200, \d+ Zeichen, 1 Segment\)\. Meldung der Bibliothek lib-fints: The bank reply carried no answer\./,
		);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN']);
	assert.equal(store.data.authFailures, 0);
	bank.alterAnswer = null;
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
});

test('FinTS-Nachricht mit Zeichen hinter dem letzten Segment: Die Meldung nennt sie und die Meldung der Bibliothek', async () => {
	// Diese Antwort bekommt die Bibliothek zu lesen; sie scheitert daran mit der Meldung, die sie bis 1.6.0 auch
	// zu einer HTML-Seite ausgab. Ob eine echte Bank so etwas schickt, ist nicht beobachtet.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	bank.alterAnswer = (text) => `${text}\r\n`;
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(
			err.message,
			/^Anmeldung\/Synchronisation fehlgeschlagen: Die FinTS-Nachricht der Bank lässt sich nicht lesen\. Hinter dem letzten Segment steht noch etwas, das nicht zur Nachricht gehört: 2 Zeichen \(CR, LF\)\. Der Nachrichtenkopf nennt (\d+) Zeichen, angekommen sind \d+ \(HTTP 200, \d+ Zeichen, \d+ Segmente\)\. Meldung der Bibliothek lib-fints: Not all mandatory values are present in 'segHeader', expected a value for element 'segNr'\. Mit der Option „FinTS-Nachrichten ins Node-RED-Log schreiben“/,
		);
		assert.match(err.cause.message, /segHeader/);
		return true;
	});
	assert.equal(store.data.authFailures, 0);
	bank.alterAnswer = null;
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
});

test('FinTS-Nachricht mit einem At-Zeichen, das die Bank nicht maskiert hat: Die Bibliothek liest sie, und Node-RED bleibt nicht stehen', () => {
	// Ein At-Zeichen vor einer Ziffer, etwa in einer E-Mail-Adresse. Der Dekoder von lib-fints 1.6.0 geriet daran
	// in eine Endlosschleife; bis 0.2.3 wies der Node eine solche Nachricht deshalb ab. lib-fints 1.7.0 liest sie.
	// Der Abruf läuft trotzdem in einem eigenen Prozess mit Frist: Bliebe eine künftige Fassung der Bibliothek
	// wieder hängen, soll der Test scheitern und nicht der ganze Testlauf stehen.
	const script = `
		const { createFakeBank } = require('./test/fake-bank');
		const { BankSession } = require('./lib/session');
		const { MemoryStore } = require('./lib/store');
		const loader = require('./lib/loader');
		(async () => {
			const bank = await createFakeBank({ loginNeedsApproval: false });
			globalThis.fetch = bank.fetch;
			// gleich lang wie der Text, den es ersetzt: Sonst stimmte auch die Länge im Nachrichtenkopf nicht mehr
			bank.alterAnswer = (text) => text.replace('Der Auftrag wurde ausgeführt.', 'Fragen an: service@24bank.de.');
			const session = new BankSession({
				loadLib: loader.load,
				store: new MemoryStore(),
				settings: { blz: '70093400', url: 'https://fints.bank.test/cgi-bin/hbciservlet', productId: 'PRODUCT123', userId: 'vrnetkey1', pin: '12345' },
			});
			const attempt = () => session.accounts({}).then(
				(info) => console.log('gelesen: ' + info.accounts.length + ' Konten'),
				(err) => console.log(err.code + ': ' + err.message),
			);
			await attempt();
			// Und eine HTML-Seite, an der der Dekoder von 1.6.0 ebenso hängen blieb, wenn er sie als Base64 las:
			// Die Buchstaben „QDa“ ergeben dabei ein At-Zeichen vor einer Ziffer. Sie bekommt die Bibliothek
			// weiterhin nicht zu lesen.
			bank.alterAnswer = null;
			bank.garbledAnswer = '<html><head><title>Error</title></head><body>Bitte wenden Sie sich an die QDatenbank-Hotline.</body></html>';
			await session.accounts({}, { resync: true }).then(
				() => console.log('kein Fehler'),
				(err) => console.log(err.code + ': ' + err.message),
			);
		})();`;
	const result = spawnSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '..'), timeout: 30000, encoding: 'utf8' });
	assert.equal(result.error, undefined, 'der Abruf ist nicht zu Ende gekommen');
	const [first, second] = result.stdout.split('\n');
	assert.equal(first, 'gelesen: 2 Konten', result.stderr);
	assert.match(second, /^REQUEST: Anmeldung\/Synchronisation fehlgeschlagen: Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite mit dem Titel „Error“ \(HTTP 200, 107 Zeichen\)/);
});

test('Debug-Ausgabe: Was statt einer FinTS-Nachricht ankam, steht lesbar im Log – geschwärzt und ohne lange Zeichenketten', async () => {
	// Die Bibliothek gäbe aus, was sie aus der Seite dekodiert hat, und das ist Zeichensalat. Zitiert die Seite
	// die Anfrage, steht darin die PIN in Base64, also in einer Form, die sich nicht schwärzen lässt.
	const pin = 'Geheim+99';
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false, pin }, { debug: true, pin });
	await session.accounts(ctx);
	const echoed = Buffer.from(`HNSHA:5:2+1++${pin}'`).toString('base64').repeat(4);
	bank.garbledAnswer = `<html><head><title>Fehler</title></head><body>Zugang vrnetkey1 mit ${pin} abgelehnt.\nIhre Anfrage: ${echoed}</body></html>`;
	const lines = await capturingConsole(['log', 'warn', 'error'], async () => {
		await rejectsWithCode(session.balance(GIRO, ctx), 'REQUEST');
	});
	const output = lines.join('\n');
	assert.match(output, /Antwort der Bank, die keine lesbare FinTS-Nachricht ist:\n<html><head><title>Fehler<\/title>/);
	assert.match(output, /Zugang \*\*\* mit \*\*\* abgelehnt\.\nIhre Anfrage: \[… \d+ Zeichen ausgelassen …\]<\/body>/);
	assert.ok(!output.includes('Geheim'), 'PIN im Log gefunden');
	assert.ok(!output.includes('vrnetkey1'), 'Benutzerkennung im Log gefunden');
	assert.ok(!output.includes(echoed.slice(0, 40)), 'die zitierte Anfrage steht im Log');
});

test('jede signierte Nachricht geht mit berichtigtem Signatur- und Verschlüsselungskopf hinaus', async () => {
	// lib-fints füllt beide Köpfe an vier Stellen anders als hbci4java und python-fints (siehe
	// lib/envelope.js). Die Testbank nimmt nur die übliche Form an; hier zusätzlich ausdrücklich geprüft, für
	// alle Arten von Nachrichten: Anmeldung, Statusabfrage zur Freigabe, Auftrag, Fortsetzung, Dialogende.
	const { bank, session, ctx } = await setup({ loginNeedsApproval: 'always', statementsNeedApproval: true, documentsPerMessage: 1 });
	await session.accounts(ctx);
	assert.equal((await session.statements(GIRO, '2026-11-01', undefined, ctx)).transactions.length, 4);
	assert.equal((await session.balance(GIRO, ctx)).balance.amount, 1675.01);

	const kinds = new Set(bank.trace());
	for (const kind of ['HKIDN+HKVVB+HKSYN', 'HKIDN+HKVVB+HKTAN', 'HKTAN', 'HKSPA', 'HKCAZ+HKTAN', 'HKSAL', 'HKEND']) {
		assert.ok(kinds.has(kind), `Nachricht ${kind} kam vor`);
	}
	assert.ok(bank.requests.some((r) => r.continuationMark), 'auch eine Fortsetzung kam vor');
	for (const request of bank.requests) {
		assert.equal(request.envelope.standard, true, `Köpfe von ${request.ids.join('+')}`);
		assert.equal(request.envelope.keyType, 'V');
		assert.equal(request.envelope.hash, '999');
	}
	// Vor der Zuteilung nennt der Verschlüsselungskopf die Kundensystem-ID 0, danach die zugeteilte
	assert.equal(bank.requests[0].envelope.party, '1::0');
	assert.equal(bank.requests[bank.requests.length - 1].envelope.party, '1::SYSTEM-4711');
});

test('Debug-Ausgabe: nennt, was vor dem Senden berichtigt wurde – und nichts aus der Nachricht', async () => {
	const pin = 'Geheim+99';
	const { session, ctx } = await setup({ loginNeedsApproval: false, pin }, { debug: true, pin });
	const lines = await capturingConsole(['log', 'warn', 'error'], async () => {
		await session.accounts(ctx);
	});
	const notes = lines.filter((line) => line.startsWith('Vor dem Senden berichtigt: '));
	assert.ok(notes.length >= 4, 'je Nachricht ein Hinweis');
	assert.equal(
		notes[0],
		'Vor dem Senden berichtigt: Hashalgorithmus 999 im Signaturkopf, Kundensystem-ID im Verschlüsselungskopf, ' +
			'Schlüssel aus Null-Bytes im Verschlüsselungskopf, Schlüsselart V im Verschlüsselungskopf',
	);
	assert.ok(!lines.join('\n').includes('Geheim'), 'PIN im Log gefunden');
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
	assert.equal(events[1].challenge, 'Bitte bestätigen Sie den Vorgang in Ihrer SecureGo plus App');
	assert.equal(events[1].step, 'order', 'die Freigabe gilt dem Auftrag, nicht der Anmeldung');
	assert.deepEqual(waits, [4000, 2000]);
});

test('Bank verlangt bei jeder Anmeldung eine Freigabe: jeder Abruf meldet das als Freigabe der Anmeldung', async () => {
	// So verhielt sich die VR-Bank im ersten echten Lauf: Freigabe bei jedem Abruf, auch kurz hintereinander.
	const { bank, session, events, ctx } = await setup({ loginNeedsApproval: 'always', pollsUntilApproved: 0 });
	await session.accounts(ctx);
	events.length = 0;

	await session.statements(GIRO, '2026-11-01', undefined, ctx);
	await session.balance(GIRO, ctx);
	await session.statements(GIRO, '2026-11-01', undefined, ctx);
	assert.deepEqual(
		events.map((e) => [e.state, e.operation, e.step]),
		[
			['approval-required', 'statements', 'login'],
			['approved', 'statements', undefined],
			['approval-required', 'balance', 'login'],
			['approved', 'balance', undefined],
			['approval-required', 'statements', 'login'],
			['approved', 'statements', undefined],
		],
	);
	// Rückmeldungen wie im echten Lauf
	assert.deepEqual(events[0].bankAnswers, [
		{ code: 3060, text: 'Bitte beachten Sie die enthaltenen Warnungen/Hinweise.' },
		{ code: 3955, text: 'Sicherheitsfreigabe erfolgt über anderen Kanal.' },
	]);
	// Die Kundensystem-ID wird dabei jedes Mal mitgeschickt; an ihr liegt es nicht
	const logins = bank.requests.filter((r) => r.ids.includes('HKIDN') && r.secFunc === 946);
	assert.equal(logins.length, 4);
	for (const login of logins) {
		assert.equal(login.segments.find((s) => s.header.segId === 'HKIDN').systemId, 'SYSTEM-4711');
	}
});

test('Bank teilt keine Kundensystem-ID zu: Das steht im Log und in der Ausgabe', async () => {
	const { session, logs, ctx } = await setup({ loginNeedsApproval: false, systemId: null });
	const info = await session.accounts(ctx);
	assert.equal(info.accounts.length, 2);
	assert.equal(info.bank.hasSystemId, false);
	assert.ok(logs.some((l) => l.level === 'warn' && /Kundensystem-ID/.test(l.text)));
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
	// Der Text der Bank ist beide Male derselbe; unterscheiden lassen sich die Freigaben an step
	assert.deepEqual(
		second.events.map((e) => e.step),
		['login', 'order', undefined],
	);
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
		assert.match(err.message, /msg\.resetAuthBlock = true/);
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

test('Stand lässt sich nicht speichern: keine Anmeldung bei der Bank', async () => {
	const store = new FailingStore();
	store.failing = true; // Benutzerverzeichnis voll oder schreibgeschützt
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false }, {}, store);
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'STORAGE');
		assert.match(err.message, /EACCES/);
		assert.match(err.message, /nicht bei der Bank an/);
		return true;
	});
	await rejectsWithCode(session.statements(GIRO, '2026-11-01', undefined, ctx), 'STORAGE');
	assert.equal(bank.requests.length, 0, 'kein Kontakt zur Bank');

	store.failing = false;
	assert.equal((await session.accounts(ctx)).accounts.length, 2);
});

test('Verzeichnis wird erst später schreibgeschützt: auch dann keine Anmeldung bei der Bank', async () => {
	const store = new FailingStore();
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false }, {}, store);
	await session.accounts(ctx);
	const before = bank.requests.length;

	store.failing = true;
	await rejectsWithCode(session.balance(GIRO, ctx), 'STORAGE');
	await rejectsWithCode(session.statements(GIRO, '2026-11-01', undefined, ctx), 'STORAGE');
	assert.equal(bank.requests.length, before, 'kein Kontakt zur Bank');

	store.failing = false;
	assert.equal((await session.balance(GIRO, ctx)).balance.amount, 1675.01);
});

test('nicht gespeicherte Ablehnung übersteht einen Deploy: kein dritter Versuch bei der Bank', async () => {
	const store = new FailingStore();
	const first = await setup({ loginNeedsApproval: false }, {}, store);
	await first.session.accounts(first.ctx);
	const { bank } = first;
	bank.pin = 'neue-pin';
	bank.onAnswer = () => {
		store.failing = true; // das Speichern fällt aus, während die Bank ablehnt
	};
	await assert.rejects(first.session.balance(GIRO, first.ctx), (err) => err.authFailure === true);
	bank.onAnswer = null;
	assert.ok(!store.data.authFailures, 'speichern ließ sich die Ablehnung nicht');

	// Deploy, das Verzeichnis ist noch nicht beschreibbar: keine Anmeldung
	first.session.close();
	const second = await setup(bank, {}, store);
	await rejectsWithCode(second.session.balance(GIRO, second.ctx), 'STORAGE');
	assert.equal(bank.failedLogins, 1);

	// Das Speichern geht wieder. Die Ablehnung aus der alten Sitzung zählt mit: Nach dem Deploy gibt
	// es wie sonst genau einen weiteren Versuch, danach ist Schluss.
	store.failing = false;
	await assert.rejects(second.session.balance(GIRO, second.ctx), (err) => err.authFailure === true);
	assert.equal(bank.failedLogins, 2);
	assert.equal(store.data.authFailures, 2, 'beide Ablehnungen sind gezählt');
	const third = await setup(bank, {}, store);
	await rejectsWithCode(third.session.balance(GIRO, third.ctx), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');

	// Der Zähler, den die erste Sitzung im Arbeitsspeicher weitergereicht hat, ist mit dem Speichern erledigt.
	// Nach dem Aufheben der Sperre darf er nicht wieder aufleben.
	third.session.resetAuthBlock();
	assert.equal(store.data.authFailures, 0);
	await third.session.accounts(third.ctx); // gleicht den Stand ab, ohne die Bank zu fragen
	assert.equal(store.data.authFailures, 0, 'der weitergereichte Zähler lebt nicht wieder auf');
});

test('gelungene Anmeldung, deren Zähler sich nicht zurückgesetzt speichern ließ: der alte Wert lebt nicht wieder auf', async () => {
	const store = new FailingStore();
	const first = await setup({ loginNeedsApproval: false }, {}, store);
	await first.session.accounts(first.ctx);
	const { bank } = first;

	// Eine Ablehnung ist gespeichert
	bank.pin = 'bei-der-bank-geaendert';
	const s1 = await setup(bank, {}, store);
	await assert.rejects(s1.session.balance(GIRO, s1.ctx), (err) => err.authFailure === true);
	assert.equal(store.data.authFailures, 1);

	// Neu deployt, die PIN stimmt wieder: Die Anmeldung gelingt, die 0 lässt sich aber nicht speichern
	bank.pin = '12345';
	const s2 = await setup(bank, {}, store);
	bank.onAnswer = () => {
		store.failing = true;
	};
	await s2.session.balance(GIRO, s2.ctx);
	bank.onAnswer = null;
	assert.equal(store.data.authFailures, 1, 'gespeichert ist noch der alte Zähler');

	// Das Speichern geht wieder, später lehnt die Bank einmal ab: Es zählt nur diese eine Ablehnung
	store.failing = false;
	bank.pin = 'wieder-geaendert';
	await assert.rejects(s2.session.balance(GIRO, s2.ctx), (err) => err.authFailure === true);
	assert.equal(store.data.authFailures, 1);
});

test('Stand lässt sich nicht lesen: keine Anmeldung bei der Bank', async () => {
	const store = new FailingStore();
	store.unreadable = true;
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false }, {}, store);
	await rejectsWithCode(session.accounts(ctx), 'STORAGE');
	assert.equal(bank.requests.length, 0, 'kein Kontakt zur Bank');
});

test('Speichern fällt während einer abgelehnten Anmeldung aus: Fehler der Bank und Sperre bleiben, gezählt wird später', async () => {
	const store = new FailingStore();
	const first = await setup({ loginNeedsApproval: false }, {}, store);
	await first.session.accounts(first.ctx);
	const { bank } = first;
	bank.pin = 'neue-pin';

	const second = await setup(bank, {}, store);
	bank.onAnswer = () => {
		store.failing = true; // das Verzeichnis läuft voll, während die Bank antwortet
	};
	await assert.rejects(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), (err) => {
		assert.equal(err.code, 'BANK', `der Fehler der Bank wurde verdrängt: ${err.message}`);
		assert.equal(err.authFailure, true);
		assert.match(err.message, /\[9931\]/);
		return true;
	});
	assert.ok(!store.data.authFailures, 'speichern ließ sich die Ablehnung noch nicht');
	assert.ok(second.logs.some((l) => l.level === 'warn' && /nicht speichern/.test(l.text)));
	assert.ok(second.logs.some((l) => l.level === 'warn' && /nicht dauerhaft vermerkt/.test(l.text)));

	// Solange das Speichern nicht geht, gibt es keinen Kontakt zur Bank
	await rejectsWithCode(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), 'STORAGE');
	assert.equal(bank.failedLogins, 1, 'kein zweiter Anmeldeversuch');

	// Sobald es wieder geht, wird die Ablehnung nachgetragen, und die Sperre gilt weiter
	store.failing = false;
	bank.onAnswer = null;
	await rejectsWithCode(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), 'AUTH_BLOCKED');
	assert.equal(store.data.authFailures, 1);
	assert.equal(bank.failedLogins, 1);
});

test('Speichern fällt während der ersten Anmeldung aus: sie gelingt trotzdem, gespeichert wird später', async () => {
	const store = new FailingStore();
	const { bank, session, logs, ctx } = await setup({ loginNeedsApproval: false }, {}, store);
	bank.onAnswer = () => {
		store.failing = true;
	};
	const info = await session.accounts(ctx);
	assert.equal(info.accounts.length, 2);
	assert.equal(store.data.bankingInformation, undefined, 'die Bankdaten ließen sich noch nicht speichern');
	assert.ok(logs.some((l) => l.level === 'warn' && /nicht speichern/.test(l.text)));

	// Bis das Speichern wieder geht, gibt es keinen weiteren Kontakt zur Bank
	const before = bank.requests.length;
	await rejectsWithCode(session.balance(GIRO, ctx), 'STORAGE');
	assert.equal(bank.requests.length, before);

	// Danach geht es mit dem Stand im Arbeitsspeicher weiter, ohne neue Erstanmeldung
	store.failing = false;
	bank.onAnswer = null;
	await session.balance(GIRO, ctx);
	assert.ok(!bank.trace().slice(before).some((step) => step.includes('HKSYN')), 'keine zweite Erstanmeldung');
	assert.equal(store.data.bankingInformation.upd.bankAccounts.length, 2);
	assert.equal(store.data.tanMethodId, 946);
});

test('msg.resetAuthBlock, das sich nicht speichern lässt, hebt die Sperre nicht auf', async () => {
	const store = new FailingStore();
	const first = await setup({ loginNeedsApproval: false }, {}, store);
	await first.session.accounts(first.ctx);
	first.bank.pin = 'neue-pin';
	const second = await setup(first.bank, {}, store);
	await assert.rejects(second.session.balance(GIRO, second.ctx), (err) => err.authFailure === true);

	store.failing = true;
	assert.throws(
		() => second.session.resetAuthBlock(),
		(err) => err.code === 'STORAGE' && /EACCES/.test(err.message) && /Anmeldesperre bleibt/.test(err.message),
	);
	await rejectsWithCode(second.session.balance(GIRO, second.ctx), 'STORAGE');
	assert.equal(first.bank.failedLogins, 1);
	assert.equal(store.data.authFailures, 1);

	// Das Speichern geht wieder: Die Sperre gilt weiter, bis msg.resetAuthBlock gelingt
	store.failing = false;
	await rejectsWithCode(second.session.balance(GIRO, second.ctx), 'AUTH_BLOCKED');
	assert.equal(first.bank.failedLogins, 1);
	first.bank.pin = '12345';
	second.session.resetAuthBlock();
	assert.equal((await second.session.balance(GIRO, second.ctx)).balance.amount, 1675.01);
});

test('Speichern fällt nach geänderten Bankparametern aus: der Abruf gelingt trotzdem, gespeichert wird später', async () => {
	const store = new FailingStore();
	const { bank, session, logs, ctx } = await setup({ loginNeedsApproval: false }, {}, store);
	await session.accounts(ctx);
	assert.equal(store.data.bankingInformation.bpd.version, 78);

	bank.bpdVersion = 79; // die Bank hat ihre Parameter geändert und schickt sie bei der nächsten Anmeldung neu
	bank.onAnswer = () => {
		store.failing = true;
	};
	const result = await session.statements(GIRO, '2026-11-01', undefined, ctx);
	assert.equal(result.transactions.length, 4);
	assert.equal(store.data.bankingInformation.bpd.version, 78, 'gespeichert ist noch der alte Stand');
	assert.ok(logs.some((l) => l.level === 'warn' && /nicht speichern/.test(l.text)));

	store.failing = false;
	bank.onAnswer = null;
	await session.balance(GIRO, ctx);
	assert.equal(store.data.bankingInformation.bpd.version, 79, 'beim nächsten Aufruf nachgeholt');
});

test('Speichern fällt aus, während die Bank einen Auftrag ablehnt: gemeldet wird der Fehler der Bank', async () => {
	const store = new FailingStore();
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false }, {}, store);
	await session.accounts(ctx);

	bank.bpdVersion = 79;
	bank.accounts = bank.accounts.filter((a) => a.iban !== GIRO); // die Bank kennt das Konto nicht mehr
	bank.onAnswer = () => {
		store.failing = true;
	};
	await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'BANK', `der Fehler der Bank wurde verdrängt: ${err.message}`);
		assert.match(err.message, /\[9010\] Konto unbekannt\./);
		assert.equal(err.authFailure, undefined);
		return true;
	});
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

test('HTTP-Fehler statt einer Antwort der Bank: Fehler REQUEST ohne den Text der Antwort, keine Sperre', async () => {
	// Die Antwort kann die HTML-Seite eines Proxys sein. lib-fints nennt seit 1.5.4 nur noch den Status.
	const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false });
	await session.accounts(ctx);
	bank.httpError = { status: 502, body: `<html><body>${'Bad Gateway\n'.repeat(500)}</body></html>` };
	const printed = await capturingConsole(['log', 'warn', 'error'], async () => {
		await assert.rejects(session.balance(GIRO, ctx), (err) => {
			assert.equal(err.code, 'REQUEST');
			assert.equal(err.message, 'Saldenabruf fehlgeschlagen: Request failed with status code 502');
			return true;
		});
	});
	assert.deepEqual(printed, [], 'auch auf der Konsole steht die Antwort nicht');
	assert.equal(store.data.authFailures, 0, 'ein HTTP-Fehler ist keine abgelehnte Anmeldung');
	bank.httpError = null;
	assert.equal((await session.balance(GIRO, ctx)).balance.amount, 1675.01);
});

test('Angabe, die nicht in eine FinTS-Nachricht passt: Fehler, bevor die Bank etwas davon sieht', async () => {
	// Was an der Bedienung der Bibliothek liegt, meldet sie weiterhin als Ausnahme – hier eine Benutzerkennung,
	// die länger ist, als FinTS erlaubt.
	const { bank, session, store, ctx } = await setup({}, { userId: 'x'.repeat(40) });
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /^Anmeldung\/Synchronisation fehlgeschlagen: .*'userId'.*maximum length/);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	assert.equal(bank.requests.length, 0);
	assert.equal(store.data.authFailures, 0);
});

test('fremde Fehler: Die Ursache steht dabei, Wiederholungen und lange Texte nicht', () => {
	const refused = new TypeError('fetch failed', {
		cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:443'), { code: 'ECONNREFUSED' }),
	});
	assert.equal(describeFailure(refused), 'fetch failed (ECONNREFUSED)');
	// So meldet lib-fints einen gescheiterten Austausch: die Meldung und darunter der ursprüngliche Fehler
	assert.equal(describeFailure({ message: 'fetch failed', cause: refused }), 'fetch failed (ECONNREFUSED)');
	const status = new Error('Request failed with status code 502');
	assert.equal(describeFailure({ message: status.message, cause: status }), 'Request failed with status code 502');
	const report = new Error('Failed to parse CAMT report 1: No balance information found', { cause: new Error('No balance information found') });
	assert.equal(describeFailure({ message: report.message, cause: report }), 'Failed to parse CAMT report 1: No balance information found');
	assert.equal(describeFailure(new Error('oben', { cause: new Error('darunter') })), 'oben (darunter)');
	assert.equal(describeFailure('nur ein Text'), 'nur ein Text');

	const long = describeFailure(new Error(`Seite eines Proxys\n${'Bad Gateway\n'.repeat(500)}`));
	assert.match(long, /^Seite eines Proxys Bad Gateway .*gekürzt, \d+ Zeichen/);
	assert.ok(long.length < 400 && !long.includes('\n'), `Meldung hat ${long.length} Zeichen`);
});

test('Bank antwortet nicht: Zeitüberschreitung statt ewigem Warten', async () => {
	const { session, ctx } = await setup({}, { requestTimeout: 1 });
	globalThis.fetch = () => new Promise(() => {});
	const started = Date.now();
	await rejectsWithCode(session.accounts(ctx), 'TIMEOUT');
	assert.ok(Date.now() - started < 3000);
});

test('Zeitüberschreitung: solange die alte Anfrage offen ist, beginnt keine neue', async () => {
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false }, { requestTimeout: 1 });
	await session.accounts(ctx);
	const before = bank.requests.length;

	const release = bank.hold(); // die Bank verarbeitet die Anfrage, ihre Antwort bleibt aber aus
	await rejectsWithCode(session.statements(GIRO, '2026-11-01', undefined, ctx), 'TIMEOUT');
	assert.equal(bank.requests.length, before + 1);

	// Nächster Auslöser, die alte Anfrage ist immer noch offen: kein Kontakt zur Bank
	await assert.rejects(session.statements(GIRO, '2026-11-01', undefined, ctx), (err) => {
		assert.equal(err.code, 'TIMEOUT');
		assert.match(err.message, /frühere Anfrage/);
		return true;
	});
	assert.equal(bank.requests.length, before + 1, 'keine neue Anfrage, solange die alte offen ist');

	// Die Antwort trifft ein: Der alte Dialog meldet sich ab, ohne den Auftrag noch zu schicken, auf dessen
	// Ergebnis niemand mehr wartet. Erst danach beginnt der neue.
	const next = session.statements(GIRO, '2026-11-01', undefined, ctx);
	release();
	assert.equal((await next).transactions.length, 4);
	assert.deepEqual(bank.trace().slice(before), [
		'HKIDN+HKVVB+HKTAN',
		'HKEND',
		'HKIDN+HKVVB+HKTAN',
		'HKCAZ+HKTAN',
		'HKEND',
	]);
});

test('verspätete Ablehnung der Anmeldung: zählt für die Anmeldesperre, ohne weiteren Versuch', async () => {
	const { bank, session, store, logs, ctx } = await setup({ loginNeedsApproval: false });
	await session.accounts(ctx);
	bank.pin = 'inzwischen-geaendert';

	const release = bank.hold();
	const deploy = new AbortController(); // der FinTS-Node wird neu deployt, der Bankzugang bleibt
	const pending = session.statements(GIRO, '2026-11-01', undefined, { ...ctx, signal: deploy.signal });
	await until(() => bank.failedLogins === 1); // die Bank hat die Anmeldung schon abgelehnt
	deploy.abort();
	await rejectsWithCode(pending, 'ABORTED');
	assert.ok(!store.data.authFailures, 'die Ablehnung ist noch nicht bekannt');

	const next = session.statements(GIRO, '2026-11-01', undefined, ctx);
	release();
	await rejectsWithCode(next, 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 1, 'kein zweiter Anmeldeversuch');
	assert.equal(store.data.authFailures, 1);
	assert.ok(logs.some((l) => l.level === 'warn' && /abgelehnt/.test(l.text)));
});

test('Abbruch im selben Augenblick wie die Antwort: eine Ablehnung der Bank geht nie verloren', async () => {
	// Der Abbruch trifft 0, 1, 2 … Verarbeitungsschritte nach der Antwort der Bank ein. Je nachdem endet
	// der Aufruf als abgebrochen oder mit dem Fehler der Bank – gezählt sein muss die Ablehnung immer.
	const outcomes = new Set();
	for (let hops = 0; hops <= 80; hops++) {
		const { bank, session, store, ctx } = await setup({}, { pin: 'falsch' });
		const deploy = new AbortController();
		bank.onAnswer = () => {
			let step = Promise.resolve();
			for (let i = 0; i < hops; i++) {
				step = step.then(() => {});
			}
			step.then(() => deploy.abort());
		};
		const error = await session.accounts({ ...ctx, signal: deploy.signal }).catch((err) => err);
		await tick(5);
		const where = `Abbruch ${hops} Schritte nach der Antwort, Ergebnis ${error.code}`;
		outcomes.add(error.code);
		assert.equal(bank.failedLogins, 1, where);
		assert.equal(store.data && store.data.authFailures, 1, `Ablehnung nicht gezählt (${where})`);
	}
	assert.deepEqual([...outcomes].sort(), ['ABORTED', 'BANK'], 'der Test deckt beide Seiten des Augenblicks ab');
});

test('Deploy während einer laufenden Anmeldung: die neue Sitzung wartet auf die Antwort und zählt die Ablehnung mit', async () => {
	const first = await setup({}, { pin: 'falsch' });
	const release = first.bank.hold();
	const pending = first.session.accounts(first.ctx);
	await until(() => first.bank.failedLogins === 1);
	first.session.close(); // Deploy: der Bankzugang wird neu angelegt
	await rejectsWithCode(pending, 'ABORTED');

	const second = await setup(first.bank, { pin: 'auch falsch' }, first.store);
	const next = second.session.accounts(second.ctx);
	await tick(50);
	assert.equal(first.bank.requests.length, 1, 'keine neue Anmeldung, solange die alte Anfrage offen ist');

	// Nach dem Deploy gibt es wie sonst genau einen weiteren Versuch – die verspätete Ablehnung zählt mit
	release();
	await rejectsWithCode(next, 'BANK');
	assert.equal(first.bank.failedLogins, 2);
	assert.equal(first.store.data.authFailures, 2, 'beide Ablehnungen sind gezählt');

	const third = await setup(first.bank, {}, first.store);
	await rejectsWithCode(third.session.accounts(third.ctx), 'AUTH_BLOCKED');
	assert.equal(first.bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');
});

test('msg.resetAuthBlock vor der verspäteten Ablehnung: sie zählt trotzdem', async () => {
	const first = await setup({}, { pin: 'falsch' });
	const release = first.bank.hold();
	const pending = first.session.accounts(first.ctx);
	await until(() => first.bank.failedLogins === 1);
	first.session.close(); // Deploy
	await rejectsWithCode(pending, 'ABORTED');

	// msg.resetAuthBlock erreicht den neuen Bankzugang, bevor die Bank geantwortet hat
	const second = await setup(first.bank, { pin: 'auch falsch' }, first.store);
	second.session.resetAuthBlock();
	release();
	await tick();
	assert.equal(first.store.data.authFailures, 1, 'die verspätete Ablehnung ist abgelegt');

	await rejectsWithCode(second.session.accounts(second.ctx), 'BANK');
	assert.equal(first.bank.failedLogins, 2);
	assert.equal(first.store.data.authFailures, 2, 'beide Ablehnungen sind gezählt');
	const third = await setup(first.bank, {}, first.store);
	await rejectsWithCode(third.session.accounts(third.ctx), 'AUTH_BLOCKED');
	assert.equal(first.bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');
});

test('msg.resetAuthBlock, während die zweite Anmeldung noch offen ist: nach deren Ablehnung gibt es keinen dritten Versuch', async () => {
	// Eine Ablehnung ist schon abgelegt
	const first = await setup({ loginNeedsApproval: false });
	await first.session.accounts(first.ctx);
	const { bank, store } = first;
	bank.pin = 'inzwischen-geaendert';
	const s1 = await setup(bank, {}, store);
	await assert.rejects(s1.session.balance(GIRO, s1.ctx), (err) => err.authFailure === true);
	assert.equal(store.data.authFailures, 1);

	// Neu deployt: Der zweite Versuch ist noch unterwegs, als wieder deployt wird
	const s2 = await setup(bank, {}, store);
	const release = bank.hold();
	const pending = s2.session.balance(GIRO, s2.ctx);
	await until(() => bank.failedLogins === 2);
	s2.session.close();
	await rejectsWithCode(pending, 'ABORTED');

	// msg.resetAuthBlock erreicht den neuen Bankzugang, bevor die Bank geantwortet hat
	const s3 = await setup(bank, {}, store);
	s3.session.resetAuthBlock();
	assert.equal(store.data.authFailures, 0);
	release();
	await tick();

	// Die Bank hat zweimal in Folge abgelehnt. Ein dritter Versuch würde den Zugang sperren.
	await rejectsWithCode(s3.session.balance(GIRO, s3.ctx), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');

	// Ein erneutes msg.resetAuthBlock hebt die Sperre auf, auch wenn die Sitzung den Zähler nicht selbst erhöht hat
	bank.pin = '12345';
	s3.session.resetAuthBlock();
	assert.equal(store.data.authFailures, 0);
	assert.equal((await s3.session.balance(GIRO, s3.ctx)).balance.amount, 1675.01);
});

test('msg.resetAuthBlock, während die eigene zweite Anmeldung noch unterwegs ist: ihre Ablehnung zählt vom alten Stand weiter', async () => {
	// Wie der Test davor, nur ohne Deploy dazwischen: msg.resetAuthBlock erreicht dieselbe Sitzung, die die Anmeldung
	// abgeschickt hat. Aufheben lässt sich nur, was die Bank schon beantwortet hat.
	for (const abandoned of [false, true]) {
		const first = await setup({ loginNeedsApproval: false });
		await first.session.accounts(first.ctx);
		const { bank, store } = first;
		bank.pin = 'inzwischen-geaendert';
		const s1 = await setup(bank, {}, store);
		await assert.rejects(s1.session.balance(GIRO, s1.ctx), (err) => err.authFailure === true);
		assert.equal(store.data.authFailures, 1);

		// Neu deployt: Der zweite Versuch ist unterwegs
		const s2 = await setup(bank, {}, store);
		const release = bank.hold();
		const trigger = new AbortController();
		let pending;
		try {
			pending = s2.session.balance(GIRO, { ...s2.ctx, signal: trigger.signal });
			await until(() => bank.failedLogins === 2);
			if (abandoned) {
				// Der FinTS-Node wird neu deployt oder gibt wegen Zeitüberschreitung auf; die Anfrage läuft weiter
				trigger.abort();
				await rejectsWithCode(pending, 'ABORTED');
			}
			s2.session.resetAuthBlock();
			assert.equal(store.data.authFailures, 0);
		} finally {
			release();
		}
		if (abandoned) {
			await tick();
		} else {
			await assert.rejects(pending, (err) => err.authFailure === true);
		}
		assert.equal(store.data.authFailures, 2, `beide Ablehnungen sind gezählt (${abandoned ? 'Aufruf verlassen' : 'Aufruf läuft noch'})`);
		await rejectsWithCode(s2.session.balance(GIRO, s2.ctx), 'AUTH_BLOCKED');

		// Auch nach einem weiteren Deploy gibt es keinen dritten Versuch
		const s3 = await setup(bank, {}, store);
		await rejectsWithCode(s3.session.balance(GIRO, s3.ctx), 'AUTH_BLOCKED');
		assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');

		// Ein erneutes msg.resetAuthBlock, jetzt ohne offene Anfrage, hebt die Sperre auf
		bank.pin = '12345';
		s3.session.resetAuthBlock();
		assert.equal((await s3.session.balance(GIRO, s3.ctx)).balance.amount, 1675.01);
	}
});

test('verlassene Statusabfrage, deren Ablehnung nach dem Aufheben der Sperre eintrifft: zählt vom alten Stand weiter', async () => {
	// Wie oben, nur trifft die Ablehnung nicht die Anmeldung selbst, sondern eine Statusabfrage danach: Die
	// PIN wird bei der Bank geändert, während der Node auf die Freigabe wartet.
	const first = await setup({ loginNeedsApproval: false });
	await first.session.accounts(first.ctx);
	const { bank, store } = first;
	bank.pin = 'inzwischen-geaendert';
	const s1 = await setup(bank, {}, store);
	await assert.rejects(s1.session.balance(GIRO, s1.ctx), (err) => err.authFailure === true);
	assert.equal(store.data.authFailures, 1);
	bank.pin = '12345';
	bank.loginNeedsApproval = 'always';
	bank.pollsUntilApproved = 5;

	let release = null;
	const s2 = await setup(bank, {}, store, {
		sleep: async () => {
			if (!release) {
				bank.pin = 'wieder-geaendert';
				release = bank.hold(); // die Antwort auf die Statusabfrage lässt auf sich warten
			}
		},
	});
	const trigger = new AbortController();
	try {
		const pending = s2.session.balance(GIRO, { ...s2.ctx, signal: trigger.signal });
		await until(() => bank.failedLogins === 2);
		trigger.abort(); // der Aufruf wird verlassen, die Statusabfrage läuft weiter
		await rejectsWithCode(pending, 'ABORTED');
		s2.session.resetAuthBlock();
		assert.equal(store.data.authFailures, 0);
	} finally {
		if (release) {
			release();
		}
	}
	await tick();
	assert.equal(store.data.authFailures, 2, 'die verspätete Ablehnung zählt vom Stand beim Absenden weiter');
	const s3 = await setup(bank, {}, store);
	await rejectsWithCode(s3.session.balance(GIRO, s3.ctx), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');
});

test('gelöschter Bankzugang: eine verspätete Antwort legt nichts mehr ab', async () => {
	const first = await setup({}, { pin: 'falsch' });
	const release = first.bank.hold();
	const pending = first.session.accounts(first.ctx);
	await until(() => first.bank.failedLogins === 1);
	first.session.close(); // Deploy
	await rejectsWithCode(pending, 'ABORTED');

	const second = await setup(first.bank, { pin: 'falsch' }, first.store);
	second.session.close();
	second.session.forget(); // zweiter Deploy: der Bankzugang wird gelöscht
	release();
	await tick();
	assert.equal(first.store.data, undefined, 'nach dem Löschen entsteht kein neuer Stand');
});

test('verspätete Ablehnung einer TAN: keine Anmeldesperre', async () => {
	const { bank, session, store, ctx } = await setup({ tanMethods: [SMART_TAN] });
	const deploy = new AbortController();
	let release;
	ctx.waitForTan = async () => {
		release = bank.hold(); // erst die Antwort auf die eingereichte TAN lässt auf sich warten
		return '000000';
	};
	const pending = session.accounts({ ...ctx, signal: deploy.signal });
	await until(() => bank.requests.some((r) => r.tan === '000000'));
	deploy.abort();
	await rejectsWithCode(pending, 'ABORTED');

	ctx.waitForTan = async () => '123456';
	const next = session.accounts(ctx);
	release();
	assert.equal((await next).accounts.length, 2);
	assert.ok(!store.data.authFailures, 'eine falsche TAN ist keine abgelehnte Anmeldung');
});

test('verspätete Ablehnung der Freigabe in der App: keine Anmeldesperre', async () => {
	const { bank, session, store, ctx } = await setup({ rejectApproval: true });
	const deploy = new AbortController();
	let release;
	const notify = (event) => {
		if (event.state === 'approval-required') {
			release = bank.hold(); // erst die Antwort auf die Statusabfrage lässt auf sich warten
		}
	};
	const pending = session.accounts({ notify, signal: deploy.signal });
	await until(() => bank.requests.some((r) => r.hktan && r.hktan.tanProcess === 'S'));
	deploy.abort();
	await rejectsWithCode(pending, 'ABORTED');

	bank.rejectApproval = false;
	const next = session.accounts(ctx);
	release();
	assert.equal((await next).accounts.length, 2);
	assert.ok(!store.data.authFailures, 'eine in der App abgelehnte Freigabe ist keine abgelehnte Anmeldung');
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

// ---------------------------------------------------------------- mehrere Konten in einem Dialog

const DEPOT = 'DE11700934000000777777';

/** Angemeldete Sitzung mit drei Konten; das dritte hat dieselben Buchungen wie das zweite. */
async function threeAccounts(bankOptions = {}, settings = {}, store = new MemoryStore()) {
	const bank = await createFakeBank({ loginNeedsApproval: false, pollsUntilApproved: 0, ...bankOptions });
	bank.accounts.push({ ...bank.accounts[1], iban: DEPOT, number: '777777' });
	bank.entries[DEPOT] = bank.entries[SPAR];
	bank.balances[DEPOT] = 7;
	const t = await setup(bank, settings, store);
	t.progress = [];
	t.ctx.progress = (finished) => t.progress.push(finished);
	await t.session.accounts(t.ctx);
	bank.requests.length = 0;
	t.events.length = 0;
	const all = (...selectors) => t.session.statementsOf(selectors.length > 0 ? selectors : [GIRO, SPAR, DEPOT], '2026-11-01', undefined, t.ctx);
	return { ...t, all };
}

const keys = (outcome) => outcome.results.map((r) => r.account.iban);
/** Führt fn aus, sobald die Bank den Umsatzabruf mit dieser Nummer verarbeitet hat und bevor ihre Antwort hinausgeht. */
function atOrder(bank, number, fn) {
	bank.onAnswer = () => {
		if (bank.requests.at(-1).ids.includes('HKCAZ') && bank.requests.filter((r) => r.ids.includes('HKCAZ')).length === number) {
			fn();
		}
	};
}

test('mehrere Konten: eine Anmeldung für alle, und jedes Ergebnis ist dasselbe wie einzeln abgerufen', async () => {
	const { bank, session, ctx, all, progress } = await threeAccounts();
	const together = await all();
	assert.equal(together.error, null);
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKTAN', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKEND']);
	assert.deepEqual(progress, [1, 2], 'der Fortschritt zählt mit, solange noch Konten ausstehen');

	bank.requests.length = 0;
	const oneByOne = [];
	for (const iban of [GIRO, SPAR, DEPOT]) {
		oneByOne.push(await session.statements(iban, '2026-11-01', undefined, ctx));
	}
	assert.deepEqual(together.results, oneByOne);
	assert.deepEqual(bank.trace().slice(0, 3), ['HKIDN+HKVVB+HKTAN', 'HKCAZ+HKTAN', 'HKEND']);

	bank.requests.length = 0;
	const balances = await session.balancesOf([DEPOT, GIRO], ctx);
	assert.equal(balances.error, null);
	assert.deepEqual(balances.results.map((r) => [r.account.iban, r.balance.amount]), [[DEPOT, 7], [GIRO, 1675.01]]);
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKTAN', 'HKSAL', 'HKSAL', 'HKEND']);
});

test('mehrere Konten, Freigabe je Anmeldung: eine für alle, und „approved“ kommt mit dem ersten Konto', async () => {
	const { bank, events, all, ctx, progress } = await threeAccounts({ loginNeedsApproval: 'always' });
	const order = [];
	ctx.notify = (event) => {
		events.push(event);
		order.push(event.state);
	};
	ctx.progress = (finished) => {
		progress.push(finished);
		order.push(finished);
	};
	assert.deepEqual(keys(await all()), [GIRO, SPAR, DEPOT]);
	assert.deepEqual(order, ['approval-required', 'approved', 1, 2]);
	assert.equal(events[0].step, 'login');
	assert.equal(bank.trace().filter((ids) => ids.includes('HKIDN')).length, 1);
});

test('mehrere Konten, nur eines verlangt eine Freigabe für den Auftrag: Sie wird einzeln gemeldet, und der Dialog geht weiter', async () => {
	const { events, all } = await threeAccounts({ loginNeedsApproval: 'always', statementsNeedApproval: [SPAR], documentsPerMessage: 1 });
	const outcome = await all();
	assert.equal(outcome.error, null);
	assert.deepEqual(outcome.results.map((r) => r.transactions.length), [4, 1, 1], 'auch in Teillieferungen vollständig');
	assert.deepEqual(
		events.map((e) => [e.state, e.step]),
		[['approval-required', 'login'], ['approved', undefined], ['approval-required', 'order'], ['approved', undefined]],
	);
});

test('mehrere Konten mit TAN-Eingabe: eine TAN für alle, und keine steht in der Debug-Ausgabe', async () => {
	const lines = [];
	const original = console.log;
	console.log = (...args) => lines.push(args.map(String).join(' '));
	try {
		const { bank, ctx, all } = await threeAccounts({ tanMethods: [{ id: 904, name: 'appTAN' }], tanVersion: 6, tan: '918273' }, { debug: true });
		bank.loginNeedsApproval = 'always';
		let asked = 0;
		ctx.waitForTan = async () => {
			asked += 1;
			return '918273';
		};
		const outcome = await all();
		assert.equal(outcome.error, null);
		assert.equal(outcome.results.length, 3);
		assert.equal(asked, 1);
	} finally {
		console.log = original;
	}
	const text = lines.join('\n');
	assert.match(text, /HKCAZ/);
	for (const secret of ['918273', '12345\'', 'vrnetkey1', 'PRODUCT123', 'SYSTEM-4711']) {
		assert.ok(!text.includes(secret), `${secret} steht in der Debug-Ausgabe`);
	}
});

test('mehrere Konten wie bei der Sparkasse: IBANs und TAN-Medien fragt die Bibliothek nur einmal je Abruf ab', async () => {
	const { bank, all } = await threeAccounts(
		{ updVersion: 0, tanMedia: ['Alle Geräte'], tanMethods: [{ id: 923, name: 'pushTAN 2.0', decoupled: true, mediaRequired: 2 }] },
		{ tanMediaName: 'Alle Geräte' },
	);
	assert.deepEqual(keys(await all()), [GIRO, SPAR, DEPOT]);
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKTAN', 'HKSPA', 'HKTAB', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKEND']);
	assert.ok(bank.requests.filter((r) => r.ids.includes('HKCAZ')).every((r) => r.hktan.tanMedia === 'Alle Geräte'));
});

test('lehnt die Bank den Auftrag für ein Konto ab: Die Konten davor bleiben, die danach werden nicht mehr abgerufen, keine Sperre', async () => {
	const { bank, session, ctx, all } = await threeAccounts({ orderAnswers: { [SPAR]: [9010, 'Auftrag abgelehnt.'] } });
	const outcome = await all();
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.code, 'BANK');
	assert.ok(outcome.error.bankAnswers.some((a) => a.code === 9010));
	assert.equal(bank.trace().filter((ids) => ids.includes('HKCAZ')).length, 2);

	const balances = await session.balancesOf([GIRO, SPAR, DEPOT], ctx);
	assert.deepEqual(keys(balances), [GIRO]);
	assert.equal(balances.error.code, 'BANK');

	// Ohne das betroffene Konto läuft der Abruf: Eine Ablehnung des Auftrags ist keine abgelehnte Anmeldung.
	assert.deepEqual(keys(await all(GIRO, DEPOT)), [GIRO, DEPOT]);
});

test('eine Bank, die nur einen Auftrag je Dialog annimmt: Das erste Konto kommt an, und einzeln abgerufen laufen alle', async () => {
	const { bank, session, ctx, all } = await threeAccounts({ ordersPerDialog: 1 });
	const outcome = await all();
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.code, 'BANK');
	assert.match(outcome.error.message, /9800.*Kein weiterer Auftrag/);
	assert.equal(bank.trace().filter((ids) => ids.includes('HKIDN')).length, 1, 'keine Wiederholung von selbst');
	for (const iban of [GIRO, SPAR, DEPOT]) {
		assert.equal((await session.statements(iban, '2026-11-01', undefined, ctx)).account.iban, iban);
	}
});

test('Umsätze eines späteren Kontos, die sich nicht lesen lassen: Der Fehler nennt dieses Konto', async () => {
	const { bank, all } = await threeAccounts({ camtDefects: { [SPAR]: 'no-balance' } });
	const outcome = await all();
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.code, 'REQUEST');
	assert.match(outcome.error.message, new RegExp(`für das Konto ${SPAR} geliefert, sie ließen sich aber nicht lesen`));
	assert.equal(bank.trace().at(-1), 'HKEND');
});

test('die Verbindung bricht beim zweiten Konto ab: Das erste bleibt, und niemand versucht es noch einmal', async () => {
	const { bank, all } = await threeAccounts();
	atOrder(bank, 1, () => {
		bank.failNextRequests = 1;
	});
	const outcome = await all();
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.code, 'REQUEST');
	assert.match(outcome.error.message, /ECONNREFUSED/);
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKTAN', 'HKCAZ+HKTAN']);
	assert.equal(bank.failNextRequests, 0);
});

test('Freigabe für ein späteres Konto bleibt aus oder wird abgelehnt: Die Konten davor bleiben, keine Sperre', async () => {
	const late = await threeAccounts({ statementsNeedApproval: [SPAR], pollsUntilApproved: 100000 }, { approvalTimeout: 10 });
	const timedOut = await late.all();
	assert.deepEqual(keys(timedOut), [GIRO]);
	assert.equal(timedOut.error.code, 'APPROVAL_TIMEOUT');

	const refused = await threeAccounts({ statementsNeedApproval: [SPAR], rejectApproval: true });
	const outcome = await refused.all();
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.code, 'BANK');
	assert.deepEqual(keys(await refused.all(GIRO)), [GIRO]);
});

test('mehrere Konten mit falscher PIN: ein einziger Fehlversuch, danach die Sperre', async () => {
	const { bank, store, all } = await threeAccounts();
	bank.pin = 'geändert';
	const outcome = await all();
	assert.deepEqual(outcome.results, []);
	assert.equal(outcome.error.code, 'BANK');
	assert.equal(outcome.error.authFailure, true);
	assert.equal(bank.failedLogins, 1);
	assert.equal(store.load().authFailures, 1);
	await rejectsWithCode(all(), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 1);
});

test('lehnt die Bank die Zugangsdaten erst beim zweiten Konto ab, zählt das für die Anmeldesperre – vom Stand nach der gelungenen Anmeldung aus', async () => {
	const { bank, store, all } = await threeAccounts();
	bank.pin = 'geändert';
	assert.equal((await all()).error.code, 'BANK');
	assert.equal(store.load().authFailures, 1);
	bank.pin = '12345';

	// Neue Sitzung wie nach einem Deploy: noch ein Versuch frei. Die Anmeldung gelingt, das erste Konto auch.
	const next = await setup(bank, {}, store);
	bank.orderAnswers = { [SPAR]: [9942, 'PIN gesperrt.'] };
	const outcome = await next.session.statementsOf([GIRO, SPAR], '2026-11-01', undefined, next.ctx);
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.authFailure, true);
	assert.equal(store.load().authFailures, 1, 'die gelungene Anmeldung hat den alten Zähler zurückgesetzt, die Ablehnung zählt neu');
	await rejectsWithCode(next.session.statementsOf([GIRO], '2026-11-01', undefined, next.ctx), 'AUTH_BLOCKED');
});

test('das Zeitlimit gilt je Konto: Mehrere Konten dürfen zusammen länger brauchen', async () => {
	const { bank, all } = await threeAccounts({}, { requestTimeout: 1 });
	bank.onAnswer = () => {
		if (bank.requests.at(-1).ids.includes('HKCAZ')) {
			setTimeout(bank.hold(), 450);
		}
	};
	const started = Date.now();
	const outcome = await all();
	assert.equal(outcome.error, null);
	assert.equal(outcome.results.length, 3);
	assert.ok(Date.now() - started > 1000, 'zusammen hat es länger gedauert als das Zeitlimit');
});

test('Zeitüberschreitung beim zweiten Konto: Das erste bleibt, das dritte wird nicht mehr abgerufen, und bis zur Antwort beginnt nichts Neues', async () => {
	const { bank, all } = await threeAccounts({}, { requestTimeout: 1 });
	let release;
	atOrder(bank, 2, () => {
		release = bank.hold();
	});
	const outcome = await all();
	assert.deepEqual(keys(outcome), [GIRO]);
	assert.equal(outcome.error.code, 'TIMEOUT');
	assert.equal(bank.requests.length, 3);

	bank.onAnswer = null;
	const next = all();
	await tick(50);
	assert.equal(bank.requests.length, 3, 'keine neue Anfrage, solange die alte offen ist');
	release();
	assert.deepEqual(keys(await next), [GIRO, SPAR, DEPOT]);
	assert.deepEqual(bank.trace().slice(0, 5), ['HKIDN+HKVVB+HKTAN', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKEND', 'HKIDN+HKVVB+HKTAN']);
	assert.equal(outcome.results.length, 1, 'die verspätete Antwort ändert am gemeldeten Ergebnis nichts');
});

test('Zeitüberschreitung beim zweiten Konto, und die verspätete Antwort lehnt die Zugangsdaten ab: Das zählt für die Anmeldesperre', async () => {
	const { bank, store, all } = await threeAccounts({ orderAnswers: { [SPAR]: [9942, 'PIN gesperrt.'] } }, { requestTimeout: 1 });
	let release;
	atOrder(bank, 2, () => {
		release = bank.hold();
	});
	assert.equal((await all()).error.code, 'TIMEOUT');
	release();
	await rejectsWithCode(all(), 'AUTH_BLOCKED');
	assert.equal(store.load().authFailures, 1);
	assert.equal(bank.requests.length, 3, 'kein weiterer Auftrag und keine neue Anmeldung');
});

test('Abbruch, während mehrere Konten abgerufen werden: eine Ausnahme ohne Ergebnis, und kein weiterer Auftrag geht hinaus', async () => {
	const { bank, session, all, progress } = await threeAccounts();
	let release;
	atOrder(bank, 2, () => {
		release = bank.hold();
		setImmediate(() => session.close());
	});
	await rejectsWithCode(all(), 'ABORTED');
	release();
	await until(() => bank.trace().at(-1) === 'HKEND');
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKTAN', 'HKCAZ+HKTAN', 'HKCAZ+HKTAN', 'HKEND']);
	assert.deepEqual(progress, [1], 'nach dem Abbruch meldet der Abruf nichts mehr');
});

test('ein unbekanntes Konto oder eines ohne diesen Abruf unter mehreren: Fehler, bevor die Bank etwas davon sieht', async () => {
	const { bank, all } = await threeAccounts();
	await rejectsWithCode(all(GIRO, 'DE00000000000000000000'), 'ACCOUNT');
	assert.equal(bank.requests.length, 0);

	const limited = await createFakeBank({ loginNeedsApproval: false });
	limited.accounts[1].transactions = ['HKSPA', 'HKSAL'];
	const other = await setup(limited);
	await other.session.accounts(other.ctx);
	limited.requests.length = 0;
	await assert.rejects(other.session.statementsOf([GIRO, SPAR], '2026-11-01', undefined, other.ctx), /DE29700934000000654321 bietet die Bank keinen Umsatzabruf an/);
	assert.equal(limited.requests.length, 0);
	assert.deepEqual((await other.session.balancesOf([GIRO, SPAR], other.ctx)).results.length, 2);
});

test('Produktversion: Die Bank knüpft den Verzicht auf die TAN daran; die feste kostet beim Umstieg eine für alle Konten, danach keine', async () => {
	const bank = await createFakeBank({ ...HVB_BANK, approvalPerVersion: true });
	const store = new MemoryStore();
	const start = async (settings) => {
		const t = await setup(bank, settings, store);
		t.ctx.waitForTan = async () => bank.tan;
		bank.requests.length = 0;
		return t;
	};
	const asked = (t) => t.events.filter((e) => e.state === 'tan-required').map((e) => e.step);
	const versions = () => [...new Set(bank.requests.flatMap((r) => r.segments).filter((s) => s.header.segId === 'HKVVB').map((s) => s.productVersion))];

	// Bis 0.3.0-beta.1 nannte der Node die Version des Pakets
	const before = await start({ productVersion: '0.2.5' });
	await before.session.accounts(before.ctx);
	before.events.length = 0;
	assert.equal((await before.session.balancesOf([GIRO, SPAR], before.ctx)).results.length, 2);
	assert.deepEqual(asked(before), []);
	before.session.close();

	const after = await start();
	const first = await after.session.balancesOf([GIRO, SPAR], after.ctx);
	assert.equal(first.error, null);
	assert.deepEqual(first.results.map((r) => r.account.iban), [GIRO, SPAR]);
	assert.deepEqual(asked(after), ['login']);
	assert.deepEqual(versions(), ['1.0.0']);
	assert.ok(!bank.trace().some((ids) => ids.includes('HKSYN')), 'keine neue Erstanmeldung');

	after.events.length = 0;
	assert.equal((await after.session.balancesOf([GIRO, SPAR], after.ctx)).results.length, 2);
	assert.equal((await after.session.statementsOf([GIRO, SPAR], '2026-11-01', undefined, after.ctx)).error, null);
	assert.deepEqual(asked(after), []);
	after.session.close();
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

test('geänderte Adresse, Bankleitzahl oder Benutzerkennung: der Zähler der Anmeldesperre bleibt', async () => {
	// Nach einer Ablehnung liegt es nahe, an den Angaben des Bankzugangs zu drehen. Das darf den Zähler nicht
	// auf null setzen: Die Bank zählt weiter, und mit derselben falschen PIN käme sonst ein Versuch zu viel.
	const first = await setup({ loginNeedsApproval: false }, { pin: 'falsch' });
	const { bank, store } = first;
	await rejectsWithCode(first.session.accounts(first.ctx), 'BANK');
	assert.equal(store.data.authFailures, 1);

	// Deploy mit geänderter Adresse: wie nach jedem Deploy ein weiterer Versuch – gezählt wird weiter
	const slash = 'https://fints.bank.test/cgi-bin/hbciservlet/';
	const second = await setup(bank, { pin: 'falsch', url: slash }, store);
	await rejectsWithCode(second.session.accounts(second.ctx), 'BANK');
	assert.equal(bank.failedLogins, 2);
	assert.equal(store.data.authFailures, 2, 'weitergezählt, nicht von vorn begonnen');

	// Jetzt hilft keine weitere Änderung mehr
	for (const change of [{}, { url: 'https://fints.bank.test/cgi-bin/hbciservlet' }, { blz: '70093401' }, { userId: 'alias-statt-netkey' }]) {
		const next = await setup(bank, { pin: 'falsch', url: slash, ...change }, store);
		await rejectsWithCode(next.session.accounts(next.ctx), 'AUTH_BLOCKED');
		assert.equal(bank.failedLogins, 2, `kein weiterer Versuch nach der Änderung ${JSON.stringify(change)}`);
		assert.equal(store.data.authFailures, 2);
	}

	// Erst das Aufheben der Sperre erlaubt es wieder; danach beginnt der Zugang mit den neuen Angaben von vorn
	bank.pin = 'falsch'; // die eingetragene PIN stimmt jetzt
	const fixed = await setup(bank, { pin: 'falsch' }, store);
	fixed.session.resetAuthBlock();
	const info = await fixed.session.accounts(fixed.ctx);
	assert.equal(info.accounts.length, 2);
	assert.equal(store.data.authFailures, 0);
});

test('Deploy mit geänderter Adresse während einer laufenden Anmeldung: die verspätete Ablehnung zählt mit', async () => {
	const first = await setup({}, { pin: 'falsch' });
	const { bank, store } = first;
	const release = bank.hold();
	let next;
	let second;
	try {
		const pending = first.session.accounts(first.ctx);
		await until(() => bank.failedLogins === 1);
		first.session.close(); // Deploy: der Bankzugang wird mit anderer Adresse neu angelegt
		await rejectsWithCode(pending, 'ABORTED');

		second = await setup(bank, { pin: 'falsch', url: 'https://fints.bank.test/cgi-bin/hbciservlet/' }, store);
		second.session.resetAuthBlock(); // lädt den Stand der neuen Sitzung, bevor die alte Antwort da ist
		next = second.session.accounts(second.ctx);
		await tick(50);
		assert.equal(bank.requests.length, 1, 'keine neue Anmeldung, solange die alte Anfrage offen ist');
	} finally {
		release();
	}
	await rejectsWithCode(next, 'BANK');
	assert.equal(bank.failedLogins, 2);
	assert.equal(store.data.authFailures, 2, 'beide Ablehnungen sind gezählt, obwohl sie zu verschiedenen Adressen gehören');
	const third = await setup(bank, {}, store);
	await rejectsWithCode(third.session.accounts(third.ctx), 'AUTH_BLOCKED');
	assert.equal(bank.failedLogins, 2, 'kein dritter Versuch bei der Bank');
});

test('abgelegter Stand mit unbekanntem Aufbau: Fehler STORAGE, keine Anmeldung, nichts wird überschrieben', async () => {
	// Gültiges JSON, aber kein Stand dieses Nodes – etwa von Hand bearbeitet oder von einer künftigen Fassung.
	// Als „nichts abgelegt“ behandelt, begänne der Zähler der Anmeldesperre stillschweigend bei null.
	const contents = [
		{},
		null,
		[],
		0,
		{ version: 2, salt: 'x', owner: {}, authFailures: 2 },
		{ version: 1, authFailures: 2 },
		{ version: 1, salt: 'x', owner: {}, authFailures: 'zwei' },
	];
	for (const content of contents) {
		const store = new MemoryStore(content);
		const t = await setup({ loginNeedsApproval: false }, {}, store);
		await assert.rejects(t.session.accounts(t.ctx), (err) => {
			assert.equal(err.code, 'STORAGE', JSON.stringify(content));
			assert.match(err.message, /nicht den erwarteten Aufbau/);
			return true;
		});
		assert.equal(t.bank.requests.length, 0, 'kein Kontakt zur Bank');
		assert.throws(() => t.session.resetAuthBlock(), (err) => err.code === 'STORAGE');
		assert.deepEqual(store.data, content, 'der Inhalt bleibt unverändert');
	}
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

test('resync bei aktiver Anmeldesperre: kein Kontakt zur Bank, die Bankdaten bleiben erhalten', async () => {
	const first = await setup({ loginNeedsApproval: false });
	await first.session.accounts(first.ctx);
	first.bank.pin = 'neue-pin';
	const second = await setup(first.bank, {}, first.store);
	await assert.rejects(second.session.statements(GIRO, '2026-11-01', undefined, second.ctx), (err) => err.authFailure === true);
	const before = first.bank.requests.length;

	await rejectsWithCode(second.session.accounts(second.ctx, { resync: true }), 'AUTH_BLOCKED');
	assert.equal(first.bank.requests.length, before);
	assert.equal(first.store.data.bankingInformation.upd.bankAccounts.length, 2, 'die Bankdaten sind noch da');
	assert.equal(first.store.data.tanMethodId, 946);

	// Nach dem Aufheben der Sperre wirkt resync wie gewohnt
	first.bank.pin = '12345';
	second.session.resetAuthBlock();
	const info = await second.session.accounts(second.ctx, { resync: true });
	assert.equal(info.accounts.length, 2);
	assert.equal(first.bank.trace()[before], 'HKIDN+HKVVB+HKSYN');
});

test('resync mit unvollständigen Einstellungen: die Bankdaten bleiben erhalten', async () => {
	const first = await setup({ loginNeedsApproval: false });
	await first.session.accounts(first.ctx);
	const second = await setup(first.bank, { productId: '' }, first.store);
	await rejectsWithCode(second.session.accounts(second.ctx, { resync: true }), 'CONFIG');
	assert.equal(first.store.data.bankingInformation.upd.bankAccounts.length, 2);
});

// Die HypoVereinsbank nennt in ihren Bankparametern zuerst einen Rechnernamen für HBCI ohne PIN/TAN, und unter
// ihm antwortet ein Webserver mit seiner Startseite (beobachtet am 10.12.2026, siehe test/fake-bank.js). Ob sie
// danach auch die Adresse für PIN/TAN nennt, ist nicht bekannt; hier folgt sie als zweiter Eintrag.
const CONFIGURED_URL = 'https://fints.bank.test/cgi-bin/hbciservlet';
const HVB_LIKE = {
	announced: [
		{ service: 2, address: 'hbci.bank.test' },
		{ service: 3, address: 'fints-neu.bank.test/cgi-bin/hbciservlet' },
	],
	onlyAt: CONFIGURED_URL,
};
// So legte lib-fints 1.6.0 die Adresse aus dem ersten Eintrag bei den Bankdaten ab.
const STALE_URL = 'https://hbci.bank.test';

test('lib-fints bleibt seit 1.7.0 bei der eingestellten Adresse, auch wenn die Bank andere nennt', async () => {
	// Bis 1.6.0 übernahm die Bibliothek den ersten Eintrag aus den Bankparametern, gleich für welche Zugangsart,
	// und die zweite Anmeldung der Erstanmeldung ging samt PIN dorthin. Der Node erzwingt die eingestellte
	// Adresse weiterhin selbst (_requestAddress); dieser Test hält nur fest, was die Bibliothek jetzt tut.
	const lib = await loader.load();
	const bank = await createFakeBank({ ...HVB_LIKE, strictEnvelope: false });
	globalThis.fetch = bank.fetch;
	const config = lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '0.2.4', CONFIGURED_URL, bank.blz, bank.userId, bank.pin);
	const client = new lib.FinTSClient(config);

	const response = await client.synchronize();

	assert.equal(response.success, true);
	assert.equal(config.followBankEndpoint, false, 'den Einträgen der Bank folgt die Bibliothek nur auf Wunsch');
	assert.deepEqual(bank.urls, [CONFIGURED_URL, CONFIGURED_URL]);
	assert.equal(config.bankingUrl, CONFIGURED_URL, 'auch die nächste Anmeldung geht an die eingestellte Adresse');
	assert.equal(config.bankingInformation.bpd.url, CONFIGURED_URL);
});

test('lib-fints schickt an die Adresse aus abgelegten Bankdaten, auch an eine fremde aus der Zeit von 1.6.0', async () => {
	// Davor schützt _requestAddress weiterhin. Liest eine neue Fassung der Bibliothek die abgelegte Adresse nicht
	// mehr, schlägt der Test fehl; die eingestellte Adresse zu erzwingen bleibt trotzdem richtig.
	const lib = await loader.load();
	const bank = await createFakeBank({ loginNeedsApproval: false, ...HVB_LIKE, strictEnvelope: false });
	globalThis.fetch = bank.fetch;
	const first = lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '0.2.4', CONFIGURED_URL, bank.blz, bank.userId, bank.pin);
	const firstClient = new lib.FinTSClient(first);
	await firstClient.synchronize();
	firstClient.selectTanMethod(946);
	assert.equal((await firstClient.synchronize()).success, true);
	const info = JSON.parse(JSON.stringify(first.bankingInformation));
	info.bpd.url = STALE_URL;

	const config = lib.FinTSConfig.fromBankingInformation('PRODUCT123', '0.2.4', info, bank.userId, bank.pin, 946);
	bank.urls.length = 0;
	const response = await new lib.FinTSClient(config).getAccountBalance(config.bankingInformation.upd.bankAccounts[0]);

	assert.equal(config.bankingUrl, STALE_URL);
	assert.deepEqual(bank.urls, [STALE_URL], 'die Anfrage samt PIN geht an die Adresse aus den Bankdaten');
	assert.equal(response.success, false);
	assert.equal(response.error.message, 'The reply of the bank is not a FinTS message');
});

test('Anfragen gehen an die eingestellte FinTS-URL, auch wenn die Bank andere Adressen nennt', async () => {
	const { bank, session, store, logs, ctx } = await setup({ loginNeedsApproval: false, ...HVB_LIKE });
	const info = await session.accounts(ctx);

	assert.equal(info.accounts.length, 2);
	assert.ok(bank.urls.length > 2, 'mehr als die erste Anmeldung und ihr Dialogende');
	assert.deepEqual([...new Set(bank.urls)], [CONFIGURED_URL]);
	assert.equal(info.bank.url, CONFIGURED_URL, 'msg.bank.url nennt die Adresse, an die die Anfragen gehen');
	assert.equal(store.data.bankingInformation.bpd.url, CONFIGURED_URL, 'auch bei den Bankdaten liegt seit lib-fints 1.7.0 die eingestellte Adresse');
	assert.deepEqual(logs.filter((l) => l.text.includes('Adresse')), [], 'im Log steht dazu nichts');

	const later = await setup(bank, {}, store);
	assert.equal((await later.session.statements(GIRO, '2026-11-01', undefined, later.ctx)).transactions.length, 4);
	assert.deepEqual([...new Set(bank.urls)], [CONFIGURED_URL]);
});

/** Ein Stand, wie 0.2.2 und 0.2.3 (lib-fints 1.6.0) ihn bei einer Bank wie der HypoVereinsbank abgelegt haben. */
async function staleAddressState() {
	const first = await setup({ loginNeedsApproval: false, ...HVB_LIKE });
	await first.session.accounts(first.ctx);
	first.store.data.bankingInformation.bpd.url = STALE_URL;
	first.bank.urls.length = 0;
	return first;
}

test('Stand aus 0.2.3 mit der Adresse der Bank in den Bankdaten: Anfragen gehen trotzdem an die eingestellte FinTS-URL', async () => {
	const { bank, store } = await staleAddressState();
	const { session, logs, ctx } = await setup(bank, {}, store);

	const statement = await session.statements(GIRO, '2026-11-01', undefined, ctx);
	const balance = await session.balance(GIRO, ctx);

	assert.equal(statement.transactions.length, 4);
	assert.equal(balance.balance.amount, 1675.01);
	assert.ok(bank.urls.length >= 4, 'zwei Dialoge mit Anmeldung, Auftrag und Ende');
	assert.deepEqual([...new Set(bank.urls)], [CONFIGURED_URL], 'keine Anfrage an die Adresse aus den Bankdaten');
	assert.equal((await session.accounts(ctx)).bank.url, CONFIGURED_URL, 'msg.bank.url nennt die Adresse, an die die Anfragen gehen');
	const noted = logs.filter((l) => l.text.includes('hbci.bank.test'));
	assert.equal(noted.length, 1, 'die abweichende Adresse steht einmal im Log, nicht bei jeder Anfrage');
	assert.equal(noted[0].level, 'log');
	assert.match(noted[0].text, /Bei den gespeicherten Bankdaten liegt eine andere Adresse \(https:\/\/hbci\.bank\.test\) als die eingestellte FinTS-URL/);
	// Die Bibliothek lässt die Adresse bei den Bankdaten, wie sie ist; der Node benutzt sie nicht.
	assert.equal(store.data.bankingInformation.bpd.url, STALE_URL);

	// Erst eine neue Erstanmeldung legt die eingestellte Adresse ab.
	await session.accounts(ctx, { resync: true });
	assert.equal(store.data.bankingInformation.bpd.url, CONFIGURED_URL);
	assert.deepEqual([...new Set(bank.urls)], [CONFIGURED_URL]);
});

test('Gegenprobe: An der Adresse aus den Bankdaten scheitert der Abruf wie die Anmeldung bei der HypoVereinsbank', async () => {
	// So lief es bis 0.2.2-beta.2 schon in der Erstanmeldung: Die Anfrage ging an den Rechner aus den
	// Bankparametern, und die Meldung des Nodes lautete wie hier (Lauf des Nutzers am 09.12.2026).
	const { bank, store } = await staleAddressState();
	const { session, ctx } = await setup(bank, {}, store);
	session._requestAddress = (wanted) => wanted;

	await assert.rejects(session.balance(GIRO, ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /HTML-Seite mit dem Titel „New Project -QHI“ \(HTTP 200, text\/html, 420 Zeichen\)/);
		return true;
	});
	assert.deepEqual(bank.urls, [STALE_URL]);
	assert.equal(bank.requests.filter((r) => r.ids.includes('HKSAL')).length, 0, 'die Bank sieht den Auftrag nicht');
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

test('Debug-Ausgabe und Lesefehler zugleich: Der Fehler wird erkannt, die PIN bleibt geschwärzt', async () => {
	const pin = 'Geheim+99';
	const { session, ctx } = await setup(
		{ loginNeedsApproval: false, pin, camtDefects: { [GIRO]: 'truncated' } },
		{ debug: true, pin },
	);
	const lines = await capturingConsole(['log', 'warn', 'error'], async () => {
		await rejectsWithCode(session.statements(GIRO, '2026-11-01', undefined, ctx), 'REQUEST');
	});
	const output = lines.join('\n');
	assert.match(output, /HKCAZ/);
	assert.match(output, /\*\*\*/);
	assert.ok(!output.includes('Geheim'), 'PIN im Log gefunden');
	assert.ok(!output.includes('parsing failed'), 'die Warnung der Bibliothek erscheint nicht zusätzlich');
});

test('Debug-Ausgabe: auch Benutzerkennung, Kunden-ID und Produkt-ID stehen nicht im Log', async () => {
	// Sie sind keine Geheimnisse wie die PIN, aber wer ein Debug-Log weitergibt, etwa in einer Fehlermeldung,
	// soll damit nicht seinen Anmeldenamen und seine Registrierungsnummer veröffentlichen.
	const { session, ctx } = await setup({ loginNeedsApproval: false }, { debug: true, customerId: 'KUNDE-0815' });
	const lines = await capturingConsole(['log', 'warn', 'error'], async () => {
		await session.statements(GIRO, '2026-11-01', undefined, ctx);
	});
	const output = lines.join('\n');
	assert.match(output, /HKCAZ/);
	for (const value of ['vrnetkey1', 'PRODUCT123', 'KUNDE-0815']) {
		assert.ok(!output.includes(value), `„${value}“ im Log gefunden`);
	}
	assert.match(output, /MUSTERMANN/, 'der übrige Nachrichtenverkehr bleibt lesbar');
});

test('Debug-Ausgabe: Die Kundensystem-ID steht nicht im Log, auch nicht in der Antwort, die sie zuteilt', async () => {
	// An ihr erkennt die Bank die Installation wieder. Ein Pluszeichen wird in FinTS als ?+ übertragen.
	for (const systemId of ['SYSTEM-4711', 'SYS+4711']) {
		const { bank, session, store, ctx } = await setup({ loginNeedsApproval: false, systemId }, { debug: true });
		const lines = await capturingConsole(['log', 'warn', 'error'], async () => {
			await session.statements(GIRO, '2026-11-01', undefined, ctx);
		});
		const output = lines.join('\n');
		assert.equal(store.data.bankingInformation.systemId, systemId);
		assert.match(output, /HISYN/);
		assert.match(output, /MUSTERMANN/, 'der übrige Nachrichtenverkehr bleibt lesbar');
		assert.ok(!output.includes('4711'), 'Kundensystem-ID im Log gefunden');
		// Geschwärzt ist nur die Ausgabe, nicht die Nachricht.
		assert.equal(bank.requests.at(-1).segments.find((s) => s.header.segId === 'HNSHK').secId.partyId, systemId);
	}
	// Teilt die Bank keine zu, steht dort 0: Die Null bleibt überall stehen.
	const { session, ctx } = await setup({ loginNeedsApproval: false, systemId: null }, { debug: true });
	const lines = await capturingConsole(['log', 'warn', 'error'], () => session.accounts(ctx));
	assert.match(lines.join('\n'), /70093400/);
});

test('Angaben, die sich mit FinTS nicht übertragen lassen: Fehler CONFIG ohne Kontakt zur Bank, der Wert steht nicht in der Meldung', async () => {
	const cases = [
		[{ pin: 'geheim€' }, /: PIN \(enthält Zeichen/],
		[{ pin: 'ge\theim' }, /: PIN \(enthält Zeichen/],
		[{ pin: '$(FINTS_PIN)' }, /: PIN \(die eingetragene Umgebungsvariable gibt es nicht\)/],
		[{ userId: '${KENNUNG}', productId: '${PRODUKT}' }, /: Produkt-ID \(die .*\), Benutzerkennung \(die .*\)$/],
		[{ customerId: 'Kunde–1' }, /: Kunden-ID \(enthält Zeichen/],
		[{ tanMediaName: '${MEDIUM}' }, /: TAN-Medium \(die eingetragene/],
	];
	for (const [settings, expected] of cases) {
		const { bank, session, ctx } = await setup({}, settings);
		await assert.rejects(session.accounts(ctx), (err) => {
			assert.equal(err.code, 'CONFIG');
			assert.match(err.message, expected);
			assert.ok(!Object.values(settings).some((value) => err.message.includes(value)));
			return true;
		});
		assert.equal(bank.requests.length, 0);
	}
	// Zeichen, die FinTS kennt, sind auch in der PIN erlaubt.
	const pin = 'Bär?+:\'@$ {x}';
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false, pin }, { pin });
	await session.accounts(ctx);
	assert.equal(bank.failedLogins, 0);
});

test('der Eingriff in die Konsole besteht nur während der Bankaufrufe, nicht beim Warten auf die Freigabe', async () => {
	const real = console.log;
	// Steht für das, was vor dem Eingriff in der Konsole stand; so landet die Debug-Ausgabe nicht im
	// Protokoll der Tests.
	const original = () => {};
	console.log = original;
	try {
		const duringWait = [];
		const duringCall = [];
		const { bank, session, ctx } = await setup(
			{ loginNeedsApproval: false, statementsNeedApproval: true, pollsUntilApproved: 2 },
			{ debug: true },
			new MemoryStore(),
			{
				sleep: async () => {
					duringWait.push(console.log === original);
				},
			},
		);
		bank.onAnswer = () => {
			duringCall.push(console.log !== original);
		};
		const result = await session.statements(GIRO, '2026-11-01', undefined, ctx);
		assert.equal(result.transactions.length, 4);
		assert.ok(duringCall.length > 3 && duringCall.every(Boolean), 'während eines Bankaufrufs wird die Konsole gefiltert');
		assert.deepEqual(duringWait, [true, true, true], 'während des Wartens ist die Konsole unberührt');
		assert.equal(console.log, original);
	} finally {
		console.log = real;
	}
});

test('Debug-Ausgabe zweier Sitzungen zugleich: Die Schwärzung hält, bis auch der letzte Aufruf zu Ende ist', async () => {
	const pin = 'Geheim+99';
	const first = await setup({ loginNeedsApproval: false, pin }, { debug: true, pin });
	const second = await setup(first.bank, { debug: true, pin }); // eigene Sitzung mit eigenem Stand, dieselbe Bank
	const lines = await capturingConsole(['log', 'warn', 'error'], async () => {
		const [a, b] = await Promise.all([first.session.accounts(first.ctx), second.session.accounts(second.ctx)]);
		assert.equal(a.accounts.length + b.accounts.length, 4);
	});
	const output = lines.join('\n');
	assert.match(output, /HKIDN/);
	assert.ok(!output.includes('Geheim'), 'PIN im Log gefunden');
	assert.ok(!output.includes('vrnetkey1'), 'Benutzerkennung im Log gefunden');
});

test('die Schwärzung endet mit dem Aufruf: Fremder Code, der den Eingriff des Nodes weiter aufruft, bekommt danach alles unverändert', async () => {
	const real = console.log;
	const printed = [];
	console.log = (...args) => printed.push(args);
	try {
		let chained;
		await withRedactedConsole(['geheim'], async () => {
			const ofNode = console.log;
			// Fremder Code hängt sich vor den Eingriff des Nodes und ruft ihn weiter auf – auch nach dem Aufruf
			chained = (...args) => ofNode(...args);
			console.log = chained;
			console.log('währenddessen geheim', { a: 1 });
		});
		assert.equal(console.log, chained, 'der fremde Eingriff bleibt');
		const object = { a: 1 };
		chained('danach geheim', object);
		assert.deepEqual(printed[0], ['währenddessen *** { a: 1 }']);
		assert.equal(printed[1][0], 'danach geheim');
		assert.equal(printed[1][1], object, 'weder formatiert noch geschwärzt');
	} finally {
		console.log = real;
	}
});

test('ohne Debug-Ausgabe bleibt die Konsole unberührt, auch während der Bankaufrufe', async () => {
	// Bis 0.2.0 griff der Node bei jedem Umsatzabruf ein, um eine Warnung der Bibliothek abzufangen.
	const methods = ['log', 'info', 'warn', 'error', 'debug'];
	const before = methods.map((method) => console[method]);
	const { bank, session, ctx } = await setup({ loginNeedsApproval: false, camtDefects: { [SPAR]: 'no-balance' } });
	const untouched = [];
	bank.onAnswer = () => {
		untouched.push(methods.every((method, index) => console[method] === before[index]));
	};
	assert.equal((await session.statements(GIRO, '2026-11-01', undefined, ctx)).transactions.length, 4);
	await rejectsWithCode(session.statements(SPAR, '2026-11-01', undefined, ctx), 'REQUEST');
	assert.ok(untouched.length > 5 && untouched.every(Boolean));
});

test('die Frist der Bibliothek bleibt ungenutzt: Sie bräche Anfragen ab, deren Antwort die Anmeldesperre braucht', async () => {
	// lib-fints kann Anfragen seit 1.6.0 nach einer Frist abbrechen (HttpClient.timeoutMs, für den ganzen
	// Prozess). Eine Ablehnung, die erst danach einträfe, käme dann nie an; siehe abandonedCalls.
	const { session, ctx } = await setup({ loginNeedsApproval: false }, { requestTimeout: 1 });
	await session.accounts(ctx);
	const lib = await loader.load();
	assert.equal(lib.HttpClient.timeoutMs, undefined);
});

test('fremder Eingriff in die Konsole während eines Aufrufs: er bleibt erhalten, und die Debug-Ausgabe warnt', async () => {
	const real = console.log;
	// Steht für das, was vor allen Eingriffen in der Konsole stand. Nicht das echte console.log: Dieser Test
	// lässt die Debug-Ausgabe absichtlich ungefiltert durch, und die soll nicht im Protokoll der Tests landen.
	const original = () => {};
	console.log = original;
	try {
		// Anderer Code ersetzt console.log, während die Bank antwortet, und lässt es so.
		let t = await setup({ loginNeedsApproval: false }, { debug: true });
		const foreign = () => {};
		t.bank.onAnswer = () => {
			console.log = foreign;
		};
		await t.session.accounts(t.ctx);
		assert.equal(console.log, foreign, 'der fremde Eingriff wird nicht zurückgenommen');
		assert.ok(
			t.logs.some((l) => l.level === 'warn' && /anderer Code die Konsole/.test(l.text)),
			'die Schwärzung war nicht mehr sicher: Das steht im Log des Nodes',
		);
		console.log = original;

		// Anderer Code hatte console.log schon vorher ersetzt und nimmt das während des Aufrufs zurück.
		t = await setup({ loginNeedsApproval: false }, { debug: true });
		const earlier = () => {};
		console.log = earlier;
		t.bank.onAnswer = () => {
			console.log = original;
		};
		await t.session.accounts(t.ctx);
		assert.equal(console.log, original, 'der schon entfernte fremde Eingriff lebt nicht wieder auf');

		// Ohne fremden Eingriff während des Aufrufs gibt es keine Warnung.
		t = await setup({ loginNeedsApproval: false }, { debug: true });
		const quiet = () => {};
		console.log = quiet;
		await t.session.accounts(t.ctx);
		assert.equal(console.log, quiet);
		assert.ok(!t.logs.some((l) => /anderer Code die Konsole/.test(l.text)));
	} finally {
		console.log = real;
	}
});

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

// Nachgebildet nach den Läufen des Nutzers gegen die HypoVereinsbank am 10.12.2026 (Namen und Nummern
// erfunden): das Verfahren 904 mit TAN-Eingabe, HITANS höchstens in Version 6, IBAN-Abfrage in Version 1,
// Saldenabruf höchstens in Version 6, als Adresse ein Rechnername für HBCI ohne PIN/TAN. Die Kontenliste
// beginnt mit einem Depot, jedes Konto trägt das Unterkontomerkmal „EUR“, und am Ende steht ein Eintrag ohne
// Konto. Die Bank verlangte die TAN bei der Erstanmeldung; Kontostand und Umsätze liefen danach ohne
// (Angabe des Nutzers, ohne Log). Mit welchen Rückmeldungen sie das beantwortet, ist deshalb nicht bekannt:
// Da antwortet die Testbank wie die Server der Atruvia.
const APP_TAN = { id: 904, name: 'appTAN-Verfahren', decoupled: false };
const HVB_ACCOUNT = { bic: 'HYVEDEMMXXX', subAccount: 'EUR', holder: 'ERIKA MUSTERMANN' };
const HVB_BANK = {
	...HVB_LIKE,
	tanMethods: [APP_TAN],
	tanVersion: 6,
	spaVersion: 1,
	balanceVersion: 6,
	customerEntry: true,
	loginNeedsApproval: true, // einmal, bis die TAN eingegeben ist
	accounts: [
		{ ...HVB_ACCOUNT, iban: 'DE11700934000000999999', number: '0000999999', product: 'Depot', type: 30, transactions: ['HKSPA', 'HKWPD'] },
		{ ...HVB_ACCOUNT, iban: GIRO, number: '0000123456', product: 'Kontokorrentkonto', type: 2, transactions: ['HKSAL', 'HKKAZ', 'HKSPA', 'HKCAZ'] },
		{ ...HVB_ACCOUNT, iban: 'DE29700934000000654321', number: '0000654321', product: 'Kontokorrentkonto', type: 2, transactions: ['HKSAL', 'HKSPA', 'HKCAZ', 'HKKAZ'] },
	],
};

test('wie die HypoVereinsbank: Erstanmeldung mit TAN, Depot und Unterkonten, HKTAN 6, HKSPA 1, HKSAL 6', async () => {
	const { bank, session, events, ctx } = await setup(HVB_BANK);
	let asked = 0;
	ctx.waitForTan = async () => {
		asked += 1;
		return '123456';
	};

	const info = await session.accounts(ctx);
	assert.deepEqual(info.tanMethods.map((m) => [m.id, m.decoupled, m.selected]), [[904, false, true]]);
	assert.deepEqual(events.map((e) => e.state), ['synchronizing', 'tan-required', 'approved']);
	assert.deepEqual(
		info.accounts.map((a) => [a.iban, a.bic, a.canStatements, a.canBalance]),
		[
			['DE11700934000000999999', 'HYVEDEMMXXX', false, false],
			[GIRO, 'HYVEDEMMXXX', true, true],
			['DE29700934000000654321', 'HYVEDEMMXXX', true, true],
		],
		'drei Konten, der Eintrag ohne Konto zählt nicht; das Depot bietet weder Umsätze noch Saldo',
	);
	assert.equal(bank.requests.find((r) => r.ids.includes('HKSPA')).segments.find((s) => s.header.segId === 'HKSPA').header.version, 1);

	const statement = await session.statements(GIRO, '2026-11-01', undefined, ctx);
	assert.equal(statement.transactions.length, 4);
	const balance = await session.balance(GIRO, ctx);
	assert.equal(balance.balance.amount, 1675.01);
	const hksal = bank.requests.find((r) => r.ids.includes('HKSAL')).segments.find((s) => s.header.segId === 'HKSAL');
	assert.equal(hksal.header.version, 6);
	assert.deepEqual([hksal.account.accountNumber, hksal.account.subAccountId, hksal.account.iban], ['0000123456', 'EUR', undefined], 'bis Version 6 mit Nummer und Unterkonto');
	await rejectsWithCode(session.statements('DE11700934000000999999', '2026-11-01', undefined, ctx), 'ACCOUNT');
	assert.equal(asked, 1, 'eine TAN für die Erstanmeldung, keine weitere für Umsätze und Kontostand');
	assert.deepEqual(events.map((e) => e.state).filter((s) => s === 'tan-required'), ['tan-required']);

	const tanSegments = bank.requests.filter((r) => r.hktan).map((r) => r.hktan.header.version);
	assert.deepEqual([...new Set(tanSegments)], [6], 'HKTAN geht in der Version hinaus, die die Bank anbietet');
	assert.deepEqual([...new Set(bank.urls)], [CONFIGURED_URL]);
});

// Wie die Sparkasse in den Läufen des Nutzers am 10.12.2026: Das TAN-Verfahren 923 „pushTAN 2.0“ (App-Freigabe,
// bis zu 180 Statusabfragen im Sekundentakt) verlangt die Bezeichnung eines TAN-Mediums, und eine unbekannte
// lehnt die Bank ab (0.2.2-beta.3). Mit „Alle Geräte“ gelang die Erstanmeldung (0.2.2-beta.4); diese
// Bezeichnung nennt auch die Liste der Bank, als einzige, obwohl die Bankparameter von fünf aktiven
// TAN-Medien sprechen.
const PUSH_TAN = { id: 923, name: 'pushTAN 2.0', decoupled: true, mediaRequired: 2, mediaCount: 5, challenge: 'Bitte Auftrag in Ihrer App freigeben.' };
const SPARKASSE_LIKE = { tanMethods: [PUSH_TAN], tanMedia: ['Alle Geräte'], decoupled: { max: 180, first: 1, next: 1 }, loginNeedsApproval: true };
// So stand es im Log des Nutzers.
const UNKNOWN_MEDIA =
	'Die Bank hat „Anmeldung/Synchronisation“ abgelehnt: [9955] Auftrag nicht ausgeführt - Die Gerätebezeichnung ist unbekannt. (MBV07390100255) · [9800] Dialog abgebrochen · [9050] Die Nachricht enthält Fehler. · [3920] Zugelassene Zwei-Schritt-Verfahren für den Benutzer. · [3905] Es wurde keine Challenge erzeugt.';
/** Die Bezeichnungen des TAN-Mediums in allen Anfragen mit HKTAN, die die Bank zum Verfahren 923 bekommen hat. */
const sentMedia = (bank) => bank.requests.filter((r) => r.secFunc === 923 && r.hktan).map((r) => r.hktan.tanMedia);

test('lib-fints schickt für ein Pflicht-TAN-Medium den erfundenen Namen „default“', async () => {
	// Hält fest, wovor _chooseTanMedia und _applyTanMedia schützen: Mit 0.2.2-beta.3 ging so die Anmeldung bei
	// der Sparkasse hinaus, und die Bank lehnte sie ab. Erfindet eine neue Fassung der Bibliothek keinen Namen
	// mehr, schlägt der Test fehl; ohne Bezeichnung anzumelden bleibt trotzdem falsch.
	const lib = await loader.load();
	const bank = await createFakeBank({ ...SPARKASSE_LIKE, strictEnvelope: false });
	globalThis.fetch = bank.fetch;
	const config = lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '0.2.2', 'https://fints.bank.test/cgi-bin/hbciservlet', bank.blz, bank.userId, bank.pin);
	const client = new lib.FinTSClient(config);
	assert.equal((await client.synchronize()).success, true);
	client.selectTanMethod(923);

	const response = await client.synchronize();

	assert.deepEqual(sentMedia(bank), ['default']);
	assert.equal(response.success, false);
	assert.deepEqual(response.bankAnswers.map((a) => a.code).sort(), [3905, 3920, 9050, 9800, 9955]);
});

test('wie die Sparkasse: ohne eingetragenes TAN-Medium gibt es keine Anmeldung mit dem TAN-Verfahren', async () => {
	const { bank, session, store, ctx } = await setup(SPARKASSE_LIKE);

	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'CONFIG', err.message);
		assert.match(err.message, /^Das TAN-Verfahren 923 „pushTAN 2\.0“ verlangt die Bezeichnung eines TAN-Mediums\./);
		assert.match(err.message, /im Bankzugang unter „TAN-Medium“ eintragen/);
		assert.match(err.message, /Sparkassen mit pushTAN meist „Alle Geräte“/);
		return true;
	});

	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN', 'HKEND'], 'nur die erste Anmeldung ohne TAN-Verfahren');
	assert.equal(bank.unknownMedia, 0);
	assert.equal(store.data.authFailures || 0, 0, 'nichts abgelehnt, also nichts gezählt');

	// Danach trägt der Nutzer die Bezeichnung ein und deployt: Es geht ohne Sperre weiter.
	const later = await setup(bank, { tanMediaName: 'Alle Geräte' }, store);
	assert.equal((await later.session.accounts(later.ctx)).accounts.length, 2);
});

test('wie die Sparkasse: mit eingetragenem TAN-Medium gelingt die Erstanmeldung, und jede Anfrage nennt es', async () => {
	const { bank, session, store, events, logs, ctx } = await setup(SPARKASSE_LIKE, { tanMediaName: 'Alle Geräte' });

	const info = await session.accounts(ctx);

	assert.equal(info.accounts.length, 2);
	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN', 'HKEND', 'HKIDN+HKVVB+HKTAN', 'HKTAN', 'HKTAN', 'HKTAN', 'HKSPA', 'HKTAB', 'HKEND']);
	const login = bank.requests.find((r) => r.secFunc === 923);
	assert.equal(login.hktan.tanMedia, 'Alle Geräte', 'schon die Anmeldung nennt die Bezeichnung');
	assert.ok(login.raw.includes("+Alle Ger\xe4te'"), 'als ISO 8859-1, das ä in einem Byte');
	assert.deepEqual(sentMedia(bank), ['Alle Geräte', 'Alle Geräte', 'Alle Geräte', 'Alle Geräte'], 'auch die Statusabfragen');
	assert.equal(bank.unknownMedia, 0);
	assert.deepEqual(info.tanMethods, [{ id: 923, name: 'pushTAN 2.0', decoupled: true, selected: true, tanMedia: ['Alle Geräte'] }]);
	assert.equal(store.data.tanMediaName, 'Alle Geräte');
	assert.deepEqual(events.filter((e) => e.state === 'approval-required').map((e) => e.challenge), ['Bitte Auftrag in Ihrer App freigeben.']);
	assert.ok(!logs.some((l) => l.text.includes('Liste der TAN-Medien')), 'die Liste nennt die Bezeichnung, also kein Hinweis');

	// Neue Sitzung mit dem abgelegten Stand, das Feld im Bankzugang inzwischen leer: Es gilt die Bezeichnung
	// aus der Erstanmeldung.
	const later = await setup(bank, {}, store);
	const statement = await later.session.statements(GIRO, '2026-11-01', undefined, later.ctx);
	const balance = await later.session.balance(GIRO, later.ctx);
	assert.equal(statement.transactions.length, 4);
	assert.equal(balance.balance.amount, 1675.01);
	assert.ok(sentMedia(bank).length > 4);
	assert.deepEqual([...new Set(sentMedia(bank))], ['Alle Geräte'], 'keine Anfrage ohne oder mit erfundener Bezeichnung');
	assert.equal(bank.unknownMedia, 0);
});

test('wie die Sparkasse: eine unbekannte Bezeichnung lehnt die Bank ab, und das zählt für die Anmeldesperre', async () => {
	const { bank, session, store, logs, ctx } = await setup(SPARKASSE_LIKE, { tanMediaName: 'Handy' });

	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'BANK', err.message);
		assert.equal(err.message, UNKNOWN_MEDIA, 'die Meldung, die der Nutzer von der Sparkasse bekam');
		return true;
	});

	assert.deepEqual(sentMedia(bank), ['Handy']);
	assert.equal(bank.unknownMedia, 1);
	assert.equal(store.data.authFailures, 1);
	assert.ok(logs.some((l) => l.level === 'warn' && l.text.includes('Anmeldung von der Bank abgelehnt')));
	await rejectsWithCode(session.accounts(ctx), 'AUTH_BLOCKED');
	assert.equal(bank.unknownMedia, 1, 'kein zweiter Versuch');
});

// Scheitert nach gelungener Anmeldung eine spätere Nachricht desselben Dialogs (die Abfrage der IBANs oder der
// TAN-Medien), meldet lib-fints das seit 1.7.0 mit der Antwort auf die Anmeldung: success ist false, und
// bankAnswers nennt die Rückmeldungen beider Nachrichten. Bis 1.6.0 galt die Anmeldung dann als gelungen.
for (const loginNeedsApproval of [true, false]) {
	const how = loginNeedsApproval ? 'nach einer Freigabe' : 'ohne Freigabe';

	test(`unlesbare Antwort auf die Abfrage der TAN-Medien ${how}: Die Meldung sagt, was ankam, und nichts zählt als Ablehnung`, async () => {
		const { bank, session, store, ctx } = await setup({ ...SPARKASSE_LIKE, loginNeedsApproval }, { tanMediaName: 'Alle Geräte' });
		bank.onAnswer = () => {
			bank.garbledAnswer = bank.requests[bank.requests.length - 1].ids.includes('HKTAB') ? REJECTION_PAGE : null;
		};
		await assert.rejects(session.accounts(ctx), (err) => {
			assert.equal(err.code, 'REQUEST');
			// Nicht „Die Bank hat geantwortet, die Antwort ließ sich aber nicht auswerten“: Zur gescheiterten
			// Nachricht hat sie nichts gesagt, auch wenn die Rückmeldungen zur Anmeldung dabeistehen.
			assert.match(err.message, /^Anmeldung\/Synchronisation fehlgeschlagen: Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite mit dem Titel „Request Rejected“ \(HTTP 200, 118 Zeichen\)/);
			assert.equal(err.authFailure, undefined);
			return true;
		});
		assert.equal(bank.trace().at(-1), 'HKTAB', 'danach schickt die Bibliothek in diesem Dialog nichts mehr');
		assert.equal(store.data.authFailures, 0);
		assert.equal(store.data.tanMethodId, undefined, 'die Erstanmeldung ist nicht abgeschlossen');

		bank.onAnswer = null;
		bank.garbledAnswer = null;
		assert.equal((await session.accounts(ctx)).accounts.length, 2, 'keine Sperre: Der nächste Auslöser meldet sich wieder an');
	});

	test(`lehnt die Bank die Abfrage der TAN-Medien ${how} ab, scheitert die Erstanmeldung mit ihrem Fehler, ohne Anmeldesperre`, async () => {
		const refused = [9210, 'Auftrag abgelehnt - Abfrage nicht zugelassen.'];
		const { bank, session, store, ctx } = await setup({ ...SPARKASSE_LIKE, loginNeedsApproval, tanMediaListAnswer: refused }, { tanMediaName: 'Alle Geräte' });
		await assert.rejects(session.accounts(ctx), (err) => {
			assert.equal(err.code, 'BANK');
			assert.match(err.message, /^Die Bank hat „Anmeldung\/Synchronisation“ abgelehnt: \[9210\] Auftrag abgelehnt - Abfrage nicht zugelassen\. · \[9050\]/);
			assert.ok(err.bankAnswers.some((a) => a.code === 3920), 'auch die Rückmeldungen zur Anmeldung stehen dabei');
			// Die PIN hatte die Bank angenommen: Die Anmeldung selbst ist gelungen.
			assert.equal(err.authFailure, undefined);
			return true;
		});
		assert.equal(store.data.authFailures, 0);

		bank.tanMediaListAnswer = null;
		assert.equal((await session.accounts(ctx)).accounts.length, 2, 'keine Sperre: Der nächste Auslöser meldet sich wieder an');
	});
}

test('lehnt die Bank die PIN erst bei der Abfrage der TAN-Medien ab, zählt das für die Anmeldesperre', async () => {
	const { bank, session, store, ctx } = await setup(
		{ ...SPARKASSE_LIKE, loginNeedsApproval: false, tanMediaListAnswer: [9931, 'Anmeldename oder PIN ist falsch.'] },
		{ tanMediaName: 'Alle Geräte' },
	);
	await assert.rejects(session.accounts(ctx), (err) => {
		assert.equal(err.code, 'BANK');
		assert.equal(err.authFailure, true);
		return true;
	});
	assert.equal(store.data.authFailures, 1);
	const before = bank.requests.length;
	await rejectsWithCode(session.accounts(ctx), 'AUTH_BLOCKED');
	assert.equal(bank.requests.length, before, 'kein weiterer Versuch bei der Bank');
});

test('unlesbare Antwort auf die Abfrage der IBANs: nach einer Freigabe scheitert die Erstanmeldung, ohne Freigabe gilt sie und die BIC fehlt vorerst', async () => {
	// lib-fints 1.7.0 behandelt die Abfrage der IBANs in synchronize() als entbehrlich, in synchronizeWithTan()
	// nicht. Ohne Freigabe gilt die Erstanmeldung deshalb wie bis 0.2.3 als gelungen; die Konten stehen dann so
	// da, wie die Benutzerparameter sie nennen, und die Bibliothek fragt im nächsten Dialog noch einmal.
	const garbleIbans = (bank) => {
		bank.onAnswer = () => {
			bank.garbledAnswer = bank.requests[bank.requests.length - 1].ids.includes('HKSPA') ? REJECTION_PAGE : null;
		};
	};
	const approved = await setup({ loginNeedsApproval: true });
	garbleIbans(approved.bank);
	await assert.rejects(approved.session.accounts(approved.ctx), (err) => {
		assert.equal(err.code, 'REQUEST');
		assert.match(err.message, /^Anmeldung\/Synchronisation fehlgeschlagen: Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite/);
		assert.equal(err.authFailure, undefined);
		return true;
	});
	assert.equal(approved.store.data.authFailures, 0);

	const direct = await setup({ loginNeedsApproval: false });
	garbleIbans(direct.bank);
	const info = await direct.session.accounts(direct.ctx);
	assert.deepEqual(info.accounts.map((a) => [a.iban, a.bic]), [[GIRO, undefined], [SPAR, undefined]]);
	direct.bank.onAnswer = null;
	direct.bank.garbledAnswer = null;
	assert.equal((await direct.session.balance(GIRO, direct.ctx)).balance.amount, 1675.01);
	assert.equal((await direct.session.accounts(direct.ctx)).accounts[0].bic, 'GENODEF1ISV', 'mit dem nächsten Dialog ist die BIC da');
});

test('ein TAN-Medium, das sich nicht übertragen lässt, weist der Node vor der Anmeldung ab', async () => {
	for (const name of ['Erikas iPhone – privat', 'Erikas „Handy“', 'x'.repeat(33)]) {
		const { bank, session, store, ctx } = await setup(SPARKASSE_LIKE, { tanMediaName: name });
		await assert.rejects(session.accounts(ctx), (err) => {
			assert.equal(err.code, 'CONFIG', err.message);
			assert.ok(err.message.startsWith(`Das TAN-Medium „${name}“ `), err.message);
			return true;
		});
		assert.ok(!bank.requests.some((r) => r.secFunc === 923), 'keine Anmeldung mit dem TAN-Verfahren');
		assert.equal(store.data.authFailures || 0, 0);
	}
});

test('bietet die Bank keine Liste der TAN-Medien an, bleibt es bei der eingetragenen Bezeichnung', async () => {
	// Ohne Liste hielt der Node die Bezeichnung bis 0.2.2-beta.3 zurück, und die Bibliothek schickte „default“.
	const options = { ...SPARKASSE_LIKE, offersTanMediaList: false };
	const { bank, session, store, ctx } = await setup(options, { tanMediaName: 'Alle Geräte' });

	const info = await session.accounts(ctx);

	assert.equal(info.accounts.length, 2);
	assert.ok(!bank.trace().includes('HKTAB'), 'die Bibliothek fragt die Liste nur ab, wenn die Bankparameter den Abruf nennen');
	assert.deepEqual(info.tanMethods[0].tanMedia, [], 'die Bank hat keine Liste geliefert');
	assert.equal(store.data.tanMediaName, 'Alle Geräte');

	const later = await setup(bank, { tanMediaName: 'Alle Geräte' }, store);
	assert.equal((await later.session.statements(GIRO, '2026-11-01', undefined, later.ctx)).transactions.length, 4);
	const unconfigured = await setup(bank, {}, store);
	assert.equal((await unconfigured.session.balance(GIRO, unconfigured.ctx)).balance.amount, 1675.01);
	assert.deepEqual([...new Set(sentMedia(bank))], ['Alle Geräte']);
	assert.equal(bank.unknownMedia, 0);
});

test('TAN-Medien, die bei der Bank nicht aktiv sind, stehen nicht zur Auswahl', async () => {
	// Bis lib-fints 1.6.0 kamen alle Namen aus der Liste der Bank, gleich welchen Status; seit 1.7.0 nur die aktiven.
	const options = { ...SPARKASSE_LIKE, listedTanMedia: ['Alle Geräte', { name: 'Altes Telefon', status: 2 }] };
	const { session, ctx } = await setup(options, { tanMediaName: 'Alle Geräte' });

	const info = await session.accounts(ctx);

	assert.deepEqual(info.tanMethods[0].tanMedia, ['Alle Geräte']);
	assert.deepEqual(session.tanOptions().tanMethods[0].tanMedia, ['Alle Geräte']);
});

test('nennt die Liste der Bank die angenommene Bezeichnung nicht, bleibt es bei ihr', async () => {
	// Die Anmeldung ist mit der Bezeichnung gelungen; das wiegt schwerer als die Liste. Wie lib-fints die Liste
	// einer echten Sparkasse liest, ist nicht beobachtet.
	const options = { ...SPARKASSE_LIKE, listedTanMedia: ['Sparkassen-Card', 'Mobiltelefon'] };
	const { bank, session, store, logs, ctx } = await setup(options, { tanMediaName: 'Alle Geräte' });

	const info = await session.accounts(ctx);

	assert.deepEqual(info.tanMethods[0].tanMedia, ['Sparkassen-Card', 'Mobiltelefon']);
	assert.equal(store.data.tanMediaName, 'Alle Geräte');
	const noted = logs.filter((l) => l.text.includes('Liste der TAN-Medien'));
	assert.equal(noted.length, 1);
	assert.match(noted[0].text, /mit dem TAN-Medium „Alle Geräte“ angenommen, nennt es aber nicht in ihrer Liste der TAN-Medien \(Sparkassen-Card, Mobiltelefon\)/);

	// Später gilt die angenommene Bezeichnung weiter …
	const later = await setup(bank, { tanMediaName: 'Alle Geräte' }, store);
	assert.equal((await later.session.balance(GIRO, later.ctx)).balance.amount, 1675.01);
	// … eine andere, die die Liste nicht nennt, weist der Node ab, bevor er die Bank fragt.
	const before = bank.requests.length;
	const changed = await setup(bank, { tanMediaName: 'Tablet' }, store);
	await assert.rejects(changed.session.balance(GIRO, changed.ctx), (err) => {
		assert.equal(err.code, 'CONFIG', err.message);
		assert.equal(err.message, 'Das TAN-Medium „Tablet“ kennt die Bank nicht. Verfügbar: Sparkassen-Card, Mobiltelefon');
		return true;
	});
	assert.equal(bank.requests.length, before);
	assert.equal(bank.unknownMedia, 0);
});

test('ist das TAN-Medium freigestellt, geht die Anmeldung ohne hinaus und die Aufträge danach mit', async () => {
	const optional = { ...SPARKASSE_LIKE, tanMethods: [{ ...PUSH_TAN, mediaRequired: 1 }], tanMedia: ['Alle Geräte', 'Tablet'] };
	const { bank, session, store, ctx } = await setup(optional, { tanMediaName: 'Tablet' });

	const info = await session.accounts(ctx);

	assert.deepEqual(info.tanMethods[0].tanMedia, ['Alle Geräte', 'Tablet']);
	assert.equal(bank.requests.find((r) => r.secFunc === 923).hktan.tanMedia, undefined, 'die Liste kommt erst nach der Anmeldung');
	assert.equal(store.data.tanMediaName, 'Tablet');
	const later = await setup(bank, { tanMediaName: 'Tablet' }, store);
	assert.equal((await later.session.statements(GIRO, '2026-11-01', undefined, later.ctx)).transactions.length, 4);
	assert.equal(bank.requests.at(-2).hktan.tanMedia, 'Tablet', 'der Umsatzabruf nennt das gewählte TAN-Medium');
	assert.equal(bank.unknownMedia, 0);

	// Eine Bezeichnung, die die Liste nicht nennt: Fehler nach der Anmeldung, mit den Namen der Bank.
	const other = await setup(optional, { tanMediaName: 'Handy' });
	await assert.rejects(other.session.accounts(other.ctx), (err) => {
		assert.equal(err.code, 'CONFIG', err.message);
		assert.equal(err.message, 'Das TAN-Medium „Handy“ kennt die Bank nicht. Verfügbar: Alle Geräte, Tablet');
		return true;
	});
	assert.equal(other.bank.unknownMedia, 0);
});

// Was die Sparkasse sonst anders macht als die anderen Banken, nach den Bankparametern und der Kontenliste aus
// dem Lauf vom 10.12.2026: Benutzerparameter mit Version 0, also bei jeder Anmeldung neu; Saldenabruf in
// Version 8, IBAN-Abfrage in Version 2; zwei CAMT-Formate für den Umsatzabruf; ein Depot ohne IBAN, dem die
// Bank den Saldenabruf erlaubt. Kontostand und Umsätze liefen dort am 10.12.2026 ohne weitere Freigabe (Angabe
// des Nutzers, ohne Log): In welchem Format die Bank liefert und was sie zum Saldo des Depots sagt, ist nicht
// bekannt.
const SPK_ORDERS = ['HKSPA', 'HKCAZ', 'HKKAZ', 'HKSAL', 'HKTAB'];
const SPK_ACCOUNT = { bic: 'GENODEF1ISV', holder: 'ERIKA MUSTERMANN', transactions: SPK_ORDERS };
const SPARKASSE_BANK = {
	...SPARKASSE_LIKE,
	spaVersion: 2,
	balanceVersion: 8,
	updVersion: 0,
	camtFormats: [CAMT_FORMAT_02, CAMT_FORMAT],
	accounts: [
		{ ...SPK_ACCOUNT, iban: 'DE11700934000000999999', number: '999999', product: 'Sparkassenbrief', type: 20 },
		{ number: '7000001', holder: 'ERIKA MUSTERMANN', product: 'Sparkassendepot', type: 30, transactions: ['HKSAL', 'HKTAB', 'HKWPD'] },
		{ ...SPK_ACCOUNT, iban: SPAR, number: '654321', product: 'Geldmarktkonto Privat', type: 1 },
		{ ...SPK_ACCOUNT, iban: GIRO, number: '123456', product: 'GiroKomfort', type: 1 },
	],
	balances: { [GIRO]: 1675.01, [SPAR]: 5100, DE11700934000000999999: 10000, 7000001: 250 },
};

for (const camtFormat of [CAMT_FORMAT_02, CAMT_FORMAT]) {
	test(`wie die Sparkasse: HKSAL 8, Depot ohne IBAN, Umsätze als ${camtFormat.slice(-14)}`, async () => {
		const { bank, session, events, ctx } = await setup({ ...SPARKASSE_BANK, camtFormat }, { tanMediaName: 'Alle Geräte' });
		const order = (id) => bank.requests.at(-2).segments.find((segment) => segment.header.segId === id);

		const info = await session.accounts(ctx);
		assert.deepEqual(
			info.accounts.map((a) => [a.key, a.product, a.canStatements, a.canBalance]),
			[
				['DE11700934000000999999', 'Sparkassenbrief', true, true],
				['7000001', 'Sparkassendepot', false, true],
				[SPAR, 'Geldmarktkonto Privat', true, true],
				[GIRO, 'GiroKomfort', true, true],
			],
		);

		const balance = await session.balance(GIRO, ctx);
		assert.equal(balance.balance.amount, 1675.01);
		assert.equal(order('HKSAL').header.version, 8);
		assert.equal(order('HKSAL').account.iban, GIRO, 'ab Version 7 nennt der Saldenabruf das Konto mit der IBAN');

		const statement = await session.statements(GIRO, '2026-11-01', undefined, ctx);
		assert.deepEqual(statement.transactions.map((t) => [t.bookingDate, t.amount, t.name]), [
			['2026-11-02', 2500, 'Arbeitgeber GmbH'],
			['2026-11-03', -12.5, 'Bäckerei Müller'],
			['2026-11-03', -12.5, 'Bäckerei Müller'],
			['2026-11-10', -799.99, 'Vermieter'],
		]);
		assert.deepEqual(order('HKCAZ').acceptedCamtFormats, [CAMT_FORMAT_02, CAMT_FORMAT], 'die Bibliothek nimmt jedes Format, das die Bank anbietet');

		// Das Depot hat keine IBAN; angesprochen wird es mit seiner Kontonummer.
		const depot = await session.balance('7000001', ctx);
		assert.equal(depot.balance.amount, 250);
		assert.equal(order('HKSAL').account.accountNumber, '7000001');
		assert.equal(order('HKSAL').account.iban, undefined);
		await rejectsWithCode(session.statements('7000001', '2026-11-01', undefined, ctx), 'ACCOUNT');

		// Weil die Benutzerparameter Version 0 tragen, kommen sie mit jeder Anmeldung neu, und die Bibliothek
		// fragt danach jedes Mal IBANs und TAN-Medien ab, bevor der Auftrag hinausgeht.
		assert.deepEqual(bank.trace().slice(-5), ['HKIDN+HKVVB+HKTAN', 'HKSPA', 'HKTAB', 'HKSAL', 'HKEND']);
		assert.equal(events.filter((e) => e.state === 'approval-required').length, 1, 'eine Freigabe, bei der Erstanmeldung');
		assert.deepEqual([...new Set(sentMedia(bank))], ['Alle Geräte']);
		assert.equal(bank.unknownMedia, 0);
	});
}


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

test('Debug-Ausgabe bei TAN-Eingabe: auch die TAN steht nicht im Log', async () => {
	const tan = '845127'; // kommt in den Testdaten sonst nirgends vor
	const { bank, session, ctx } = await setup({ tanMethods: [SMART_TAN], tan }, { debug: true });
	ctx.waitForTan = async () => tan;
	const lines = [];
	const original = console.log;
	console.log = (...args) => lines.push(args.join(' '));
	try {
		await session.accounts(ctx);
	} finally {
		console.log = original;
	}
	const output = lines.join('\n');
	const submit = bank.requests.find((r) => r.hktan && r.hktan.tanProcess === '2');
	assert.equal(submit.tan, tan, 'die TAN ist bei der Bank angekommen');
	assert.match(output, /HKTAN/);
	assert.ok(!output.includes(tan), 'TAN im Log gefunden');
});

test('Debug-Ausgabe: beginnt die TAN mit der PIN, bleibt kein Rest der TAN stehen', async () => {
	// Würde zuerst die kürzere PIN ersetzt, stünde von der TAN noch „Qz7Xk“ im Log.
	const pin = 'Geheim1';
	const tan = 'Geheim1Qz7Xk';
	const { session, ctx } = await setup({ tanMethods: [SMART_TAN], pin, tan }, { debug: true, pin });
	ctx.waitForTan = async () => tan;
	const lines = [];
	const original = console.log;
	console.log = (...args) => lines.push(args.join(' '));
	try {
		await session.accounts(ctx);
	} finally {
		console.log = original;
	}
	const output = lines.join('\n');
	assert.match(output, /HKTAN/);
	assert.ok(!output.includes('Geheim'), 'PIN im Log gefunden');
	assert.ok(!output.includes('Qz7Xk'), 'ein Rest der TAN steht im Log');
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

// ---------------------------------------------------------------- Auswahl im Editor (tanOptions)
//
// Der Editor bietet im Bankzugang an, was die Bank dem Zugang erlaubt. Dafür liest er den Stand; bei der Bank
// meldet er sich nie an. Bekannt sind die TAN-Verfahren nach der ersten Anmeldung der Erstanmeldung, auch wenn
// die Wahl danach mit einem Fehler endet.

const NOTHING_KNOWN = { blz: '70093400', complete: false, automatic: null, tanMethods: [] };
// Wie bei der Sparkasse des Nutzers: Die Bankparameter nennen vier chipTAN-Verfahren neben pushTAN, erlaubt
// ist dem Zugang nur pushTAN.
const CHIP_TAN = [
	{ id: 910, name: 'chipTAN manuell', decoupled: false, allowed: false },
	{ id: 911, name: 'chipTAN optisch', decoupled: false, allowed: false },
	{ id: 912, name: 'chipTAN-USB', decoupled: false, allowed: false },
	{ id: 913, name: 'chipTAN-QR', decoupled: false, allowed: false },
];
/** Der Stand, wie 0.2.2 ihn nach einer abgeschlossenen Erstanmeldung ablegt. */
const STATE_KEYS_0_2_2 = ['authFailures', 'bankingInformation', 'owner', 'salt', 'syncedAt', 'tanMediaName', 'tanMethodId', 'version'];

test('mehrere TAN-Verfahren, keines eindeutig: Die erlaubten stehen nach der ersten Anmeldung im Stand, obwohl der Abruf mit CONFIG endet', async () => {
	const { bank, session, store, ctx } = await setup({ tanMethods: [SMART_TAN, SMART_TAN_OPTISCH] });
	assert.deepEqual(session.tanOptions(), NOTHING_KNOWN, 'vor dem ersten Abruf ist nichts bekannt');
	assert.equal(store.data, undefined, 'und nachzusehen legt nichts ab');

	await rejectsWithCode(session.accounts(ctx), 'CONFIG');

	assert.deepEqual(bank.trace(), ['HKIDN+HKVVB+HKSYN', 'HKEND']);
	assert.deepEqual(store.data.allowedTanMethods.methods.map((m) => m.id), [962, 972]);
	assert.equal(store.data.bankingInformation, undefined, 'die Erstanmeldung ist nicht abgeschlossen');
	const options = session.tanOptions();
	assert.match(options.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
	assert.deepEqual(options, {
		blz: '70093400',
		complete: false,
		automatic: null, // keines eindeutig: Die Nummer muss im Bankzugang stehen
		tanMethods: [
			{ id: 962, name: 'Smart-TAN plus manuell', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] },
			{ id: 972, name: 'Smart-TAN plus optisch', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] },
		],
		at: options.at,
		bankName: 'VR-Bank Testhausen eG',
	});
	assert.equal(bank.requests.length, 2, 'die Auswahl fragt die Bank nicht');
	for (const secret of ['vrnetkey1', '12345', 'PRODUCT123']) {
		assert.ok(!JSON.stringify(options).includes(secret), 'keine Zugangsdaten in der Auswahl');
	}

	// Der Nutzer wählt im Editor ein Verfahren und deployt. Die neue Sitzung kennt die Auswahl aus der Ablage,
	// schon bevor sie etwas abgerufen hat.
	const later = await setup(bank, { tanMethodId: 972 }, store);
	assert.deepEqual(later.session.tanOptions(), options);
	later.ctx.waitForTan = async () => '123456';
	assert.equal((await later.session.accounts(later.ctx)).accounts.length, 2);

	// Abgeschlossen: Die Auswahl kommt jetzt aus den Bankdaten, und der Stand sieht aus wie bei 0.2.2.
	assert.deepEqual(Object.keys(store.data).sort(), STATE_KEYS_0_2_2);
	const done = later.session.tanOptions();
	assert.equal(done.complete, true);
	assert.equal(done.automatic, 972, 'ohne Eintrag bliebe es bei dem Verfahren der Erstanmeldung');
	assert.equal(done.at, store.data.syncedAt);
	assert.deepEqual(done.tanMethods, options.tanMethods);
});

test('genau ein Verfahren mit App-Freigabe unter mehreren: Die Auswahl nennt, was der Node ohne Eintrag nimmt', async () => {
	const { session, ctx } = await setup({ tanMethods: [SMART_TAN, SECUREGO, SMART_TAN_OPTISCH], loginNeedsApproval: false });
	await session.accounts(ctx);
	const options = session.tanOptions();
	assert.deepEqual(options.tanMethods.map((m) => [m.id, m.decoupled]), [[962, false], [946, true], [972, false]]);
	assert.equal(options.automatic, 946);
});

test('wie die Sparkasse: Schon vor dem TAN-Medium kennt der Stand das erlaubte Verfahren und die Pflichtangabe, danach die Bezeichnung', async () => {
	const { bank, session, store, ctx } = await setup({ ...SPARKASSE_LIKE, tanMethods: [...CHIP_TAN, PUSH_TAN] });

	await rejectsWithCode(session.accounts(ctx), 'CONFIG');

	const before = session.tanOptions();
	assert.deepEqual(before.tanMethods, [{ id: 923, name: 'pushTAN 2.0', decoupled: true, tanMediaRequirement: 'required', tanMedia: [] }], 'nur das erlaubte Verfahren, nicht die vier, die die Bankparameter sonst nennen');
	assert.equal(before.automatic, 923);
	assert.equal(before.complete, false);
	assert.ok(!bank.requests.some((r) => r.secFunc === 923), 'keine Anmeldung mit dem Verfahren');

	const later = await setup(bank, { tanMediaName: 'Alle Geräte' }, store);
	assert.equal((await later.session.accounts(later.ctx)).accounts.length, 2);
	const after = later.session.tanOptions();
	assert.equal(after.complete, true);
	assert.deepEqual(after.tanMethods, [{ id: 923, name: 'pushTAN 2.0', decoupled: true, tanMediaRequirement: 'required', tanMedia: ['Alle Geräte'] }]);
	assert.equal(store.data.allowedTanMethods, undefined);
	assert.equal(bank.unknownMedia, 0);
});

test('lehnt die Bank die Anmeldung mit dem Verfahren ab, bleibt die Auswahl im Stand, und die Ablehnung zählt wie bisher', async () => {
	const { bank, session, store, ctx } = await setup(SPARKASSE_LIKE, { tanMediaName: 'Handy' });

	await assert.rejects(session.accounts(ctx), (err) => err.code === 'BANK' && err.authFailure === true);

	assert.equal(store.data.authFailures, 1);
	assert.equal(session.tanOptions().tanMethods[0].tanMediaRequirement, 'required');
	assert.deepEqual(session.tanOptions().tanMethods[0].tanMedia, [], 'die Bezeichnungen nennt die Bank erst nach einer gelungenen Anmeldung');

	// Die Anmeldesperre greift; nachsehen lässt sich trotzdem, und zwar ohne die Bank zu fragen.
	const requests = bank.requests.length;
	await rejectsWithCode(session.accounts(ctx), 'AUTH_BLOCKED');
	assert.equal(session.tanOptions().tanMethods.length, 1);
	assert.equal(bank.requests.length, requests);
	assert.equal(store.data.authFailures, 1, 'nachsehen ändert am Zähler nichts');
});

test('nennt die Bank ihre TAN-Medien erst nach der Anmeldung und passt die eingetragene Bezeichnung nicht: Die Namen stehen trotzdem zur Auswahl', async () => {
	const optional = { ...SPARKASSE_LIKE, tanMethods: [{ ...PUSH_TAN, mediaRequired: 1 }], tanMedia: ['Alle Geräte', 'Tablet'] };
	const { session, store, ctx } = await setup(optional, { tanMediaName: 'Handy' });

	await rejectsWithCode(session.accounts(ctx), 'CONFIG');

	assert.equal(store.data.bankingInformation, undefined);
	assert.deepEqual(session.tanOptions().tanMethods, [
		{ id: 923, name: 'pushTAN 2.0', decoupled: true, tanMediaRequirement: 'optional', tanMedia: ['Alle Geräte', 'Tablet'] },
	]);
});

test('bietet die Bank keine Liste der TAN-Medien an, nennt die Auswahl die Bezeichnung, mit der die Anmeldung gelang', async () => {
	const { session, ctx } = await setup({ ...SPARKASSE_LIKE, offersTanMediaList: false }, { tanMediaName: 'Alle Geräte' });
	await session.accounts(ctx);
	assert.deepEqual(session.tanOptions().tanMethods[0].tanMedia, ['Alle Geräte']);

	// Nennt die Liste der Bank die angenommene Bezeichnung nicht, steht sie hinter den Namen der Bank.
	const listed = await setup({ ...SPARKASSE_LIKE, listedTanMedia: ['Sparkassen-Card', 'Mobiltelefon'] }, { tanMediaName: 'Alle Geräte' });
	await listed.session.accounts(listed.ctx);
	assert.deepEqual(listed.session.tanOptions().tanMethods[0].tanMedia, ['Sparkassen-Card', 'Mobiltelefon', 'Alle Geräte']);
});

test('Stand einer früheren Fassung: Die Auswahl kommt aus den abgelegten Bankdaten, ohne Kontakt zur Bank', async () => {
	// 0.2.2 legt nach der Erstanmeldung genau diese Angaben ab; mehr braucht die Auswahl nicht.
	const first = await setup({ loginNeedsApproval: false });
	await first.session.accounts(first.ctx);
	const { bank, store } = first;
	assert.deepEqual(Object.keys(store.data).sort(), STATE_KEYS_0_2_2);
	const stored = JSON.stringify(store.data);
	const requests = bank.requests.length;

	const upgraded = await setup(bank, {}, store); // Neustart mit der neuen Fassung
	assert.deepEqual(upgraded.session.tanOptions().tanMethods, [
		{ id: 946, name: 'SecureGo plus (Direktfreigabe)', decoupled: true, tanMediaRequirement: 'none', tanMedia: [] },
	]);
	assert.equal(upgraded.session.tanOptions().automatic, 946);
	assert.equal(bank.requests.length, requests);
	assert.equal(JSON.stringify(store.data), stored, 'nachsehen ändert die Ablage nicht');
});

test('Auswahl für einen anderen Zugang, aus einem unlesbaren Stand oder nach dem Löschen: nichts bekannt, nichts geändert', async () => {
	const first = await setup({ tanMethods: [SMART_TAN, SMART_TAN_OPTISCH] });
	await rejectsWithCode(first.session.accounts(first.ctx), 'CONFIG');
	const { bank, store } = first;
	assert.equal(first.session.tanOptions().tanMethods.length, 2);
	const stored = JSON.stringify(store.data);

	// Benutzerkennung, Bankleitzahl oder Adresse geändert und deployt: Was im Stand liegt, gilt einem anderen Zugang.
	for (const changed of [{ userId: 'anderer-nutzer' }, { blz: '70020270' }, { url: 'https://fints.andere-bank.test/fints' }]) {
		const other = await setup(bank, changed, store);
		assert.deepEqual(other.session.tanOptions(), { ...NOTHING_KNOWN, blz: changed.blz || '70093400' });
	}
	assert.equal(JSON.stringify(store.data), stored);

	// Ein Stand, der sich nicht lesen lässt oder einen unbekannten Aufbau hat: kein Fehler hier, den meldet der Abruf.
	const unreadable = new FailingStore();
	unreadable.unreadable = true;
	assert.deepEqual((await setup(bank, {}, unreadable)).session.tanOptions(), NOTHING_KNOWN);
	const foreign = new MemoryStore({ version: 2, konten: {} });
	const strange = await setup(bank, {}, foreign);
	assert.deepEqual(strange.session.tanOptions(), NOTHING_KNOWN);
	assert.deepEqual(foreign.data, { version: 2, konten: {} });
	await rejectsWithCode(strange.session.accounts(strange.ctx), 'STORAGE');

	// Eine Liste, die jemand von Hand verändert hat, bringt nichts zum Scheitern.
	const edited = JSON.parse(stored);
	edited.allowedTanMethods.methods = [null, { id: 'x' }, { id: 962 }];
	const tolerant = await setup(bank, {}, new MemoryStore(edited));
	assert.deepEqual(tolerant.session.tanOptions().tanMethods, [{ id: 962, name: '', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] }]);

	first.session.forget();
	assert.deepEqual(first.session.tanOptions(), NOTHING_KNOWN);
});

test('resync verwirft auch die vorab abgelegten TAN-Verfahren', async () => {
	const { bank, session, store, ctx } = await setup({ tanMethods: [SMART_TAN, SMART_TAN_OPTISCH] });
	await rejectsWithCode(session.accounts(ctx), 'CONFIG');
	assert.equal(session.tanOptions().tanMethods.length, 2);

	bank.failNextRequests = 1; // die Bank ist gerade nicht erreichbar
	await rejectsWithCode(session.accounts(ctx, { resync: true }), 'REQUEST');
	assert.equal(store.data.allowedTanMethods, undefined);
	assert.deepEqual(session.tanOptions(), NOTHING_KNOWN);

	// Mit der nächsten ersten Anmeldung steht die Auswahl wieder da.
	await rejectsWithCode(session.accounts(ctx), 'CONFIG');
	assert.deepEqual(session.tanOptions().tanMethods.map((m) => m.id), [962, 972]);
});

test('Speichern fällt nach der ersten Anmeldung aus: Die Wahl des Verfahrens läuft trotzdem, danach gibt es keinen Kontakt zur Bank', async () => {
	const store = new FailingStore();
	const { bank, session, logs, ctx } = await setup({ tanMethods: [SMART_TAN, SMART_TAN_OPTISCH] }, {}, store);
	bank.onAnswer = () => {
		store.failing = true;
	};

	await rejectsWithCode(session.accounts(ctx), 'CONFIG'); // nicht STORAGE: Gemeldet wird, woran es liegt

	assert.equal(store.data.allowedTanMethods, undefined, 'ablegen ließ es sich nicht');
	assert.equal(session.tanOptions().tanMethods.length, 2, 'die laufende Sitzung weiß es trotzdem');
	assert.ok(logs.some((l) => l.level === 'warn' && /nicht speichern/.test(l.text)));
	const requests = bank.requests.length;
	await rejectsWithCode(session.accounts(ctx), 'STORAGE');
	assert.equal(bank.requests.length, requests);

	store.failing = false;
	bank.onAnswer = null;
	await rejectsWithCode(session.accounts(ctx), 'CONFIG');
	assert.deepEqual(store.data.allowedTanMethods.methods.map((m) => m.id), [962, 972]);
});
