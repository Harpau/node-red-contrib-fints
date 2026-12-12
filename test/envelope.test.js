'use strict';

// Signatur- und Verschlüsselungskopf ausgehender Nachrichten (lib/envelope.js): Der Node füllt sie so, wie
// hbci4java und python-fints es tun, bevor eine Nachricht hinausgeht. Ohne Netzwerk; die Nachrichten baut
// lib-fints selbst.

const test = require('node:test');
const assert = require('node:assert/strict');

const { standardEnvelope } = require('../lib/envelope');
const { createFakeBank } = require('./fake-bank');

const BLZ = '70093400';
const ZEROS = '\0'.repeat(8);

/** Die erste Nachricht einer Erstanmeldung, wie lib-fints sie baut. */
async function firstMessage({ user = 'vrnetkey1', pin = '12345', product = 'PRODUCT123', systemId } = {}) {
	const lib = await import('lib-fints');
	const config = lib.FinTSConfig.forFirstTimeUse(product, '0.2.2', 'https://fints.bank.test/cgi-bin/hbciservlet', BLZ, user, pin);
	if (systemId) {
		config.bankingInformation.systemId = systemId;
	}
	return { lib, text: new lib.Dialog(config, true).createCurrentCustomerMessage().encode() };
}

const encryptionHead = (text) => /'(HNVSK:[\s\S]*?:0:0\+0)'HNVSD:/.exec(text)[1];
const signatureHead = (text) => /@\d+@(HNSHK:[^']*)'/.exec(text)[1];
const sealedLength = (text) => Number(/HNVSD:999:1\+@(\d+)@/.exec(text)[1]);
const sealedData = (text) => /HNVSD:999:1\+@\d+@([\s\S]*)'HNHBS:/.exec(text)[1];
const declaredLength = (text) => Number(/^HNHBK:1:3\+(\d{12})\+/.exec(text)[1]);
const stamp = (text) => text.replace(/:\d{8}:\d{6}\+/g, ':DATUM:ZEIT+');

test('lib-fints füllt die Köpfe an vier Stellen anders als üblich, 1.7.0 wie 1.6.0 – der Node berichtigt sie', async () => {
	const { lib, text } = await firstMessage();
	// So baut die Bibliothek die Nachricht. Behebt eine spätere Fassung eine der Stellen selbst, schlägt diese
	// Prüfung fehl; dann berichtigt der Node dort nichts mehr, und die Erwartung hier ist anzupassen.
	assert.equal(
		stamp(encryptionHead(text)),
		`HNVSK:998:3+PIN:1+998+1+1+1:DATUM:ZEIT+2:2:13:@8@00000000:5:1+280:${BLZ}:vrnetkey1:S:0:0+0`,
	);
	assert.equal(
		stamp(signatureHead(text)),
		`HNSHK:2:4+PIN:1+999+1+1+1+1::0+1+1:DATUM:ZEIT+1:3:1+6:10:16+280:${BLZ}:vrnetkey1:S:0:0`,
	);

	const { message, changes } = standardEnvelope(text);
	// Kundensystem-ID, Schlüssel aus Null-Bytes und Schlüsselart V im Verschlüsselungskopf …
	assert.equal(
		stamp(encryptionHead(message)),
		`HNVSK:998:3+PIN:1+998+1+1::0+1:DATUM:ZEIT+2:2:13:@8@${ZEROS}:5:1+280:${BLZ}:vrnetkey1:V:0:0+0`,
	);
	// … und Hashalgorithmus 999 im Signaturkopf. Die Schlüsselart dort bleibt S.
	assert.equal(
		stamp(signatureHead(message)),
		`HNSHK:2:4+PIN:1+999+1+1+1+1::0+1+1:DATUM:ZEIT+1:999:1+6:10:16+280:${BLZ}:vrnetkey1:S:0:0`,
	);
	assert.deepEqual(changes.sort(), [
		'Hashalgorithmus 999 im Signaturkopf',
		'Kundensystem-ID im Verschlüsselungskopf',
		'Schlüssel aus Null-Bytes im Verschlüsselungskopf',
		'Schlüsselart V im Verschlüsselungskopf',
	]);

	// Die Längenangaben stimmen wieder: die der ganzen Nachricht und die des verschlüsselten Teils
	assert.equal(declaredLength(message), message.length);
	assert.equal(sealedLength(message), sealedData(message).length);
	assert.equal(declaredLength(text), text.length, 'und stimmten vorher');

	// Alles andere ist unverändert: Die Bibliothek liest aus beiden Nachrichten dasselbe, bis auf den Hashalgorithmus
	const before = lib.Message.decode(text).segments;
	const after = lib.Message.decode(message).segments;
	assert.deepEqual(after.map((s) => s.header.segId), ['HNHBK', 'HNSHK', 'HKIDN', 'HKVVB', 'HKSYN', 'HNSHA', 'HNHBS']);
	assert.equal(after[1].hash.algorithm, 999);
	before[0].messageLength = after[0].messageLength;
	before[1].hash.algorithm = 999;
	assert.deepEqual(JSON.parse(JSON.stringify(after)), JSON.parse(JSON.stringify(before)));
});

test('was schon stimmt, bleibt: Eine berichtigte Nachricht ändert sich kein zweites Mal', async () => {
	const { text } = await firstMessage();
	const once = standardEnvelope(text);
	const twice = standardEnvelope(once.message);
	assert.deepEqual(twice.changes, []);
	assert.equal(twice.message, once.message);
});

test('die Kundensystem-ID des Signaturkopfs steht danach auch im Verschlüsselungskopf', async () => {
	const { text } = await firstMessage({ systemId: 'SYSTEM-4711' });
	assert.match(signatureHead(text), /\+1::SYSTEM-4711\+1\+1:\d{8}/);
	const { message } = standardEnvelope(text);
	assert.match(encryptionHead(message), /^HNVSK:998:3\+PIN:1\+998\+1\+1::SYSTEM-4711\+1:\d{8}:\d{6}\+/);
});

test('Benutzerkennung und PIN mit Zeichen, die FinTS maskiert, kommen unverändert an', async () => {
	const user = "a:b+c'd?e@7";
	const pin = "P+I:N'@9?";
	const { lib, text } = await firstMessage({ user, pin });
	const { message, changes } = standardEnvelope(text);
	assert.equal(changes.length, 4);
	assert.equal(declaredLength(message), message.length);
	assert.equal(sealedLength(message), sealedData(message).length);
	const decoded = lib.Message.decode(message);
	assert.equal(decoded.findSegment('HNSHA').customSignature.pin, pin);
	assert.equal(decoded.findSegment('HKIDN').customerId, user);
	assert.equal(decoded.findSegment('HNSHK').key.userId, user);
	// im Verschlüsselungskopf steht die Benutzerkennung maskiert wie zuvor, dahinter die Schlüsselart V
	assert.ok(encryptionHead(message).endsWith(":a?:b?+c?'d??e?@7:V:0:0+0"));
});

test('Nachricht mit TAN-Verfahren und HKTAN: das Sicherheitsprofil bleibt, die vier Stellen stimmen', async () => {
	const lib = await import('lib-fints');
	const message = new lib.CustomerMessage('DLG1', 3);
	message.sign(280, BLZ, 'vrnetkey1', '12345', 'SYSTEM-4711', 946, '123456');
	message.addSegment({ header: { segId: 'HKTAN', segNr: 0, version: 7 }, tanProcess: '2', orderRef: 'REF1', nextTan: false });
	const text = message.encode();
	const result = standardEnvelope(text);
	assert.match(encryptionHead(result.message), new RegExp(`^HNVSK:998:3\\+PIN:2\\+998\\+1\\+1::SYSTEM-4711\\+1:\\d{8}:\\d{6}\\+2:2:13:@8@${ZEROS}:5:1\\+280:${BLZ}:vrnetkey1:V:0:0\\+0$`));
	assert.match(signatureHead(result.message), /^HNSHK:2:4\+PIN:2\+946\+1\+1\+1\+1::SYSTEM-4711\+1\+1:\d{8}:\d{6}\+1:999:1\+6:10:16\+/);
	const decoded = lib.Message.decode(result.message);
	assert.equal(decoded.findSegment('HNSHA').customSignature.tan, '123456');
	assert.equal(decoded.findSegment('HKTAN').orderRef, 'REF1');
	assert.equal(decoded.findSegment('HNHBK').dialogId, 'DLG1');
});

test('Nachrichten mit anderem Aufbau bleiben, wie sie sind', async () => {
	const lib = await import('lib-fints');
	// anonyme Dialoginitialisierung: ohne Signatur und ohne Verschlüsselungskopf
	const anonymous = new lib.Dialog(lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '0.2.2', 'https://fints.bank.test/x', BLZ), false)
		.createCurrentCustomerMessage()
		.encode();
	assert.doesNotMatch(anonymous, /HNVSK/);
	const { text } = await firstMessage();
	const untouched = [
		anonymous,
		'',
		'<html><body>keine Nachricht</body></html>',
		`${text}\r\n`, // etwas hinter dem Nachrichtenende
		text.replace('HNVSD:999:1+@', 'HNVSD:999:1+@9'), // Längenangabe des verschlüsselten Teils passt nicht
		text.replace(/^HNHBK:1:3\+\d{12}/, 'HNHBK:1:3+372'), // Länge im Nachrichtenkopf nicht zwölfstellig
	];
	for (const message of untouched) {
		const result = standardEnvelope(message);
		assert.equal(result.message, message);
		assert.deepEqual(result.changes, []);
	}
});

test('Gegenprobe: Ohne die Berichtigung lehnt die Testbank die Nachricht von lib-fints ab', async () => {
	// Die Testbank prüft die vier Stellen bei jeder signierten Anfrage (strictEnvelope). So fällt in allen
	// anderen Tests auf, wenn eine Nachricht unberichtigt hinausgeht. Hier spricht die Bibliothek ohne den
	// Node mit ihr.
	const realFetch = globalThis.fetch;
	const bank = await createFakeBank({ loginNeedsApproval: false });
	globalThis.fetch = bank.fetch;
	try {
		const lib = await import('lib-fints');
		const config = () => lib.FinTSConfig.forFirstTimeUse('PRODUCT123', '0.2.2', 'https://fints.bank.test/cgi-bin/hbciservlet', bank.blz, bank.userId, bank.pin);
		const refused = await new lib.FinTSClient(config()).synchronize();
		assert.equal(refused.success, false);
		assert.deepEqual(refused.bankAnswers.map((a) => a.code), [9800, 9010]);
		assert.deepEqual(bank.requests[0].envelope, { party: '1', key: '00000000', keyType: 'S', hash: '3', standard: false });

		// Eine Bank, die es hinnimmt – wie die Server der Atruvia in den echten Läufen
		bank.strictEnvelope = false;
		const accepted = await new lib.FinTSClient(config()).synchronize();
		assert.equal(accepted.success, true);
	} finally {
		globalThis.fetch = realFetch;
	}
});
