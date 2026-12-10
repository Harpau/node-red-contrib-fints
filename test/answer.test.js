'use strict';

// Antworten der Bank, die keine lesbare FinTS-Nachricht sind: was der Node der Bibliothek lib-fints gar
// nicht erst zu lesen gibt (refusal), wie er eine solche Antwort beschreibt (inspectAnswer, describeAnswer)
// und wie er mitliest (watchAnswers). Das Zusammenspiel mit der Bibliothek prüft test/session.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { watchAnswers, unreadableAnswer, inspectAnswer, describeAnswer, refusal } = require('../lib/answer');

const base64 = (text) => Buffer.from(text, 'latin1').toString('base64');
const head = (length) => `HNHBK:1:3+${String(length).padStart(12, '0')}+300+abc+1+abc:1'`;

/** Eine FinTS-Nachricht mit richtiger Länge im Kopf. */
function message(segments, tail = '') {
	const rest = `${segments}HNHBS:9:1+1'`;
	return head(head(0).length + rest.length) + rest + tail;
}

const INNER = "HIRMG:2:2+0010::Nachricht entgegengenommen.'HIRMS:3:2:3+0020::Auftrag ausgeführt.'";
// Die Hülle, in der eine Bank bei PIN/TAN antwortet: HNVSK mit einem kurzen Binärwert, HNVSD mit den Segmenten
const sealed = (content, declared = content.length) =>
	`HNVSK:998:3+PIN:1+998+1+1::0+1:20261209:120000+2:2:13:@8@00000000:5:1+280:70020270:user:V:0:0+0'HNVSD:999:1+@${declared}@${content}'`;

const HTML_PAGE =
	'<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Support ID: 4711</body></html>';

function describe(body, extra = {}) {
	return describeAnswer(inspectAnswer({ status: 200, body, ...extra }), 'Meldung der Bibliothek');
}

test('was die Bibliothek zu lesen bekommt: nur Nachrichten mit Nachrichtenkopf', () => {
	assert.equal(refusal(base64(message(INNER))), undefined);
	assert.equal(refusal(base64(message(sealed(INNER)))), undefined);
	// Zeilenumbrüche im Base64-Text überliest die Bibliothek, der Node auch
	assert.equal(refusal(base64(message(INNER)).replace(/(.{76})/g, '$1\r\n')), undefined);

	const noMessage = /keine FinTS-Nachricht/;
	assert.match(refusal(''), noMessage);
	assert.match(refusal(' \n'), noMessage);
	assert.match(refusal(HTML_PAGE), noMessage);
	assert.match(refusal('Service Unavailable'), noMessage);
	assert.match(refusal(message(INNER)), noMessage, 'eine Nachricht ohne Base64-Kodierung');
	assert.match(refusal(base64('irgendwelche anderen Daten')), noMessage);
	assert.match(refusal(base64(`\r\n${message(INNER)}`)), noMessage, 'Zeichen vor dem Nachrichtenkopf');
});

test('was die Bibliothek zu lesen bekommt: Binärdaten und maskierte At-Zeichen ja, ein At-Zeichen vor einer Zahl nicht', () => {
	const withText = (text) => base64(message(`HIRMG:2:2+0010::${text}'`));
	const ok = [
		'Hilfe unter info?@24bank.de', // maskiert, wie FinTS es verlangt
		'Hilfe unter info@bank.de', // nicht maskiert, aber keine Zahl dahinter: Daran scheitert die Bibliothek nicht
		'Fragen??', // ein maskiertes Fragezeichen am Ende
	];
	for (const text of ok) {
		assert.equal(refusal(withText(text)), undefined, text);
	}
	// Binärdaten dürfen alles enthalten, auch Segmentenden und At-Zeichen vor Ziffern
	const camt = "<Document>'@5 und info@24bank.de</Document>";
	assert.equal(refusal(base64(message(`HICAZ:4:1:3+DE02:BIC+camt+@${camt.length}@${camt}'`))), undefined);
	assert.equal(refusal(base64(message(`HITAN:5:7:3+4+@0@+noref'`))), undefined, 'leere Binärdaten');

	const stray = /At-Zeichen/;
	for (const text of ['Hilfe unter info@24bank.de', 'Preis @ 5 Euro', 'Rabatt @+3', 'Rabatt @-3', 'x@\t7']) {
		assert.match(refusal(withText(text)), stray, text);
	}
	// Auch im verschlüsselten Teil, den die Bibliothek wie eine eigene Nachricht zerlegt
	assert.match(refusal(base64(message(sealed(INNER.replace('entgegengenommen', 'info@24bank.de'))))), stray);
	// Hinter leeren Binärdaten liest die Bibliothek das Pluszeichen als Vorzeichen einer Länge
	assert.match(refusal(base64(message(`HITAN:5:7:3+4+@0@+20261209'`))), stray);
	// Im Segmentkopf trennt die Bibliothek, ohne auf Binärdaten zu achten
	assert.match(refusal(base64(message(`HIRMS:3:2:@7@3+002@1e30::Text'`))), stray);
	// Ohne gültige Längenangabe zerlegt sie den verschlüsselten Teil von einer anderen Stelle an
	assert.match(refusal(base64(message(sealed(INNER).replace(/HNVSD:999:1\+@\d+@/, 'HNVSD:999:1+@L@5@EN@@+3')))), /Längenangabe/);
});

test('alles, was der Node durchlässt, liest die Bibliothek zu Ende – sie bleibt an nichts davon hängen', () => {
	// lib-fints 1.6.0 gerät an manchen Texten in eine Endlosschleife (siehe lib/answer.js). Deshalb läuft ihr
	// Dekoder hier in einem eigenen Prozess mit Frist: Bliebe er hängen, hinge sonst der ganze Testlauf.
	const texts = [
		message(INNER),
		message(sealed(INNER)),
		message(sealed(INNER, INNER.length - 5)),
		message(sealed(INNER, INNER.length + 6)),
		message(INNER, '\r\n'),
		message("HIRMG:2:2+0010::Hilfe unter info@bank.de und service@bank.de.'"),
		message("HIRMG:2:2+0010::Wie geht's+0020::ok'"),
		message("HITAN:5:7:3+4+@0@+noref'"),
		message("HICAZ:4:1:3+DE02:BIC+camt+@12@<a>'@5 x</a>'"),
		message("HIRMG:2:2+0010::@@ und @x@ und @'"),
	];
	const allowed = texts.filter((text) => refusal(base64(text)) === undefined);
	assert.ok(allowed.length >= 8, 'die meisten dieser Nachrichten sind zwar fehlerhaft, aber ungefährlich');
	const script = `
		import('lib-fints').then(({ Message }) => {
			for (const text of ${JSON.stringify(allowed)}) {
				try { Message.decode(text); } catch (_err) { /* scheitern darf sie */ }
			}
			console.log('fertig');
		});`;
	const result = spawnSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '..'), timeout: 30000, encoding: 'utf8' });
	assert.equal(result.error, undefined, 'der Dekoder der Bibliothek ist nicht fertig geworden');
	assert.equal(result.stdout.trim(), 'fertig', result.stderr);
});

test('HTML-Seite statt einer Nachricht: Die Beschreibung nennt Art, Titel, Status und Größe, nicht den Inhalt', () => {
	const text = describe(HTML_PAGE, { contentType: 'text/html' });
	assert.equal(
		text,
		'Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite mit dem Titel „Request Rejected“ ' +
			'(HTTP 200, text/html, 118 Zeichen). Bitte die FinTS-URL im Bankzugang prüfen. ' +
			'Stimmt sie, zeigt die Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang, was ankam.',
	);
	assert.ok(!text.includes('4711'));

	assert.match(describe('<!DOCTYPE html><html><body>Wartung</body></html>'), /HTML-Seite ohne Titel \(HTTP 200, 48 Zeichen\)/);
	// Auszeichnung, Zeichenverweise und Zeilenumbrüche im Titel
	assert.match(describe('<html><title>\n  Bank &amp; S&ouml;hne &#8211; <b>Fehler</b> &copy;\n</title></html>'), /Titel „Bank & Söhne – Fehler &copy;“/);
	// Ein langer Titel wird gekürzt, ein langes Stück ohne Leerzeichen gar nicht genannt
	assert.match(describe(`<html><title>${'Wort '.repeat(40)}</title></html>`), /Titel „(Wort ){16}…“/);
	assert.match(describe(`<html><title>Anfrage ${'QUJD'.repeat(12)}</title></html>`), /HTML-Seite ohne Titel/);
	// Eine umgeleitete Anfrage: wohin, ohne den Abfrageteil
	assert.match(
		describe(HTML_PAGE, { redirectedTo: 'https://www.bank.test/wartung.html' }),
		/Zeichen\)\. Die Anfrage wurde umgeleitet nach https:\/\/www\.bank\.test\/wartung\.html\. Bitte die FinTS-URL/,
	);
});

test('was aus der Antwort zitiert wird, läuft durch die Schwärzung', () => {
	const redact = (text) => text.split('12345').join('***').split('vrnetkey1').join('***');
	const facts = inspectAnswer({
		status: 200,
		body: '<html><title>Fehler für vrnetkey1 mit PIN 12345</title></html>',
		redirectedTo: 'https://bank.test/fehler/vrnetkey1',
	});
	const text = describeAnswer(facts, '', redact);
	assert.match(text, /Titel „Fehler für \*\*\* mit PIN \*\*\*“/);
	assert.match(text, /umgeleitet nach https:\/\/bank\.test\/fehler\/\*\*\*\./);
	assert.match(describeAnswer(inspectAnswer({ status: 200, body: 'PIN 12345 falsch' }), '', redact), /„PIN \*\*\* falsch“/);
});

test('anderes als eine Nachricht: leer, Text, Daten, Nachricht ohne Base64', () => {
	assert.equal(describe(''), 'Die Antwort der Bank ist leer (HTTP 200, 0 Zeichen). Bitte die FinTS-URL im Bankzugang prüfen.');
	assert.match(describe('Service Unavailable', { contentType: 'text/plain' }), /sondern mit Text, der nicht Base64-kodiert ist: „Service Unavailable“ \(HTTP 200, text\/plain, 19 Zeichen\)/);
	// Langer Text wird nicht zitiert
	assert.match(describe('Fehler. '.repeat(40)), /nicht Base64-kodiert ist \(HTTP 200, 320 Zeichen\)/);
	assert.match(describe(base64('irgendwelche anderen Daten')), /ist Base64-kodiert, beginnt aber nicht mit einem Nachrichtenkopf \(HTTP 200, 36 Zeichen\)/);
	assert.match(describe(message(INNER)), /eine FinTS-Nachricht geschickt, die nicht Base64-kodiert ist \(HTTP 200, \d+ Zeichen\); so kann die Bibliothek/);
	// Eine HTML-Seite, die Base64-kodiert ankommt
	assert.match(describe(base64(HTML_PAGE)), /HTML-Seite mit dem Titel „Request Rejected“/);
});

test('FinTS-Nachricht, an der die Bibliothek scheitert: Die Beschreibung nennt, was am Aufbau auffällt', () => {
	// Zeichen hinter dem letzten Segment
	const trailing = message(INNER, '\r\n');
	assert.equal(
		describe(base64(trailing)),
		'Die FinTS-Nachricht der Bank lässt sich nicht lesen. Hinter dem letzten Segment steht noch etwas, das nicht zur ' +
			`Nachricht gehört: 2 Zeichen (CR, LF). Der Nachrichtenkopf nennt ${trailing.length - 2} Zeichen, angekommen sind ${trailing.length} ` +
			`(HTTP 200, ${trailing.length} Zeichen, 4 Segmente). Meldung der Bibliothek lib-fints: Meldung der Bibliothek. ` +
			'Mit der Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang steht die Antwort im Log.',
	);
	assert.match(describe(base64(message(INNER, ' '.repeat(12)))), /12 Zeichen \(Leerzeichen, Leerzeichen, Leerzeichen, Leerzeichen, Leerzeichen, Leerzeichen, Leerzeichen, Leerzeichen, …\)/);
	// Was dort steht, wird nicht genannt, wenn es mehr ist als Leerraum
	const withData = describe(base64(message(INNER, 'Kontoinhaber ERIKA')));
	assert.match(withData, /gehört: 18 Zeichen\. Der Nachrichtenkopf/);
	assert.ok(!withData.includes('ERIKA'));

	// Ein Hochkomma, das nicht maskiert ist, zerreißt ein Segment
	assert.match(describe(base64(message("HIRMG:2:2+0010::Wie geht's+0020::ok'"))), /Das 3\. Stück, hinter dem Segment HIRMG, beginnt nicht mit einem Segmentkopf/);
	// Dasselbe im verschlüsselten Teil
	assert.match(
		describe(base64(message(sealed(INNER.replace('entgegengenommen', "entgegen'genommen"))))),
		/Das 2\. Stück im verschlüsselten Teil, hinter dem Segment HIRMG, beginnt nicht mit einem Segmentkopf \(HTTP 200, \d+ Zeichen, 4 Segmente\)/,
	);
	// Die Längenangabe des verschlüsselten Teils reicht über sein Ende hinaus
	assert.match(
		describe(base64(message(sealed(INNER, INNER.length + 6)))),
		/Das 3\. Stück im verschlüsselten Teil, hinter dem Segment HIRMS, beginnt nicht mit einem Segmentkopf\. Der verschlüsselte Teil ist laut Längenangabe 88 Zeichen lang, bis zu seinem Ende sind es 94/,
	);
	// Nichts Auffälliges am Aufbau: Dann liegt es an einem Inhalt, und die Meldung der Bibliothek sagt, an welchem
	assert.match(describe(base64(message(sealed(INNER)))), /Am Aufbau fällt nichts auf \(HTTP 200, \d+ Zeichen, 4 Segmente\)\. Meldung der Bibliothek lib-fints: Meldung der Bibliothek\./);
});

test('FinTS-Nachricht, die der Node abweist: Die Beschreibung sagt, warum, und nennt keine Meldung der Bibliothek', () => {
	const body = base64(message("HIRMG:2:2+0010::Hilfe unter info@24bank.de.'"));
	const text = describeAnswer(inspectAnswer({ status: 200, body, refused: true }), 'unbenutzt');
	assert.match(text, /Sie enthält ein At-Zeichen, das weder maskiert ist noch Binärdaten einleitet \(im Segment HIRMG\) \(HTTP 200, \d+ Zeichen, 3 Segmente\)\./);
	assert.match(text, /An einer solchen Nachricht kann die Bibliothek lib-fints hängen bleiben; der Node hat sie ihr deshalb nicht übergeben\./);
	assert.ok(!text.includes('unbenutzt'));
	const noLength = base64(message(sealed(INNER).replace(/HNVSD:999:1\+@\d+@/, 'HNVSD:999:1+@L@')));
	assert.match(describeAnswer(inspectAnswer({ status: 200, body: noLength, refused: true }), ''), /Ihr verschlüsselter Teil beginnt nicht mit einer gültigen Längenangabe/);
});

// ---------------------------------------------------------------- Mitlesen

/**
 * Ein Client, der sich in dem, worauf es ankommt, verhält wie der von lib-fints: Er legt den Dialog ab, bevor
 * er sendet, und der Dialog holt die Antwort über fetch und liest sie mit text().
 */
function fakeClient({ beforeFetch } = {}) {
	const client = { currentDialog: undefined };
	client.exchange = async () => {
		client.currentDialog = {
			httpClient: {
				async sendMessage() {
					if (beforeFetch) {
						await beforeFetch(); // eine Bibliothek, die erst wartet und dann fetch aufruft
					}
					try {
						const response = await fetch('https://bank.test/fints', { method: 'POST' });
						if (!response.ok) {
							await response.text();
							throw new Error(`Request failed with status code ${response.status}`);
						}
						return { text: await response.text(), type: response.headers.get('content-type') };
					} catch (error) {
						throw Object.assign(new Error(error.message), { name: 'BankCommunicationError', cause: error });
					}
				},
			},
		};
		return client.currentDialog.httpClient.sendMessage();
	};
	return client;
}

const realFetch = globalThis.fetch;
test.afterEach(() => {
	globalThis.fetch = realFetch;
});

test('Mitlesen: fetch ist nur für den einen Aufruf ersetzt, und die Antwort kommt unverändert an', async () => {
	const body = base64(message(INNER));
	let during;
	const bankFetch = async () => {
		during = globalThis.fetch; // schon beim Aufruf steht wieder das Alte da
		return new Response(body, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
	};
	globalThis.fetch = bankFetch;
	const client = watchAnswers(fakeClient());
	const pending = client.exchange();
	assert.equal(globalThis.fetch, bankFetch, 'sobald der Aufruf wartet, ist fetch wieder das alte');
	const answer = await pending;
	assert.equal(during, bankFetch);
	assert.equal(globalThis.fetch, bankFetch);
	// Eine echte Response geht unverändert durch: Text und Kopfzeilen
	assert.deepEqual(answer, { text: body, type: 'text/plain; charset=utf-8' });
	assert.equal(typeof client.currentDialog.httpClient.sendMessage, 'function', 'der Dialog bleibt über den Client erreichbar');
});

test('Mitlesen: Eine abgewiesene Antwort scheitert beim Lesen, und zu dem Fehler gibt es den Befund', async () => {
	globalThis.fetch = async () => new Response(HTML_PAGE, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
	const client = watchAnswers(fakeClient());
	const error = await client.exchange().then(
		() => assert.fail('die Antwort hätte abgewiesen werden müssen'),
		(err) => err,
	);
	assert.match(error.message, /keine FinTS-Nachricht/);
	// Die Bibliothek gibt je nach Weg den Fehler oder seine Ursache weiter; der Befund hängt an beiden
	for (const key of [error, error.cause]) {
		const facts = unreadableAnswer(key);
		assert.equal(facts.kind, 'html');
		assert.equal(facts.title, 'Request Rejected');
		assert.equal(facts.contentType, 'text/html');
		assert.equal(facts.status, 200);
		assert.equal(facts.refused, true);
	}
	assert.equal(unreadableAnswer(new Error('anderer Fehler')), undefined);
	assert.equal(unreadableAnswer(undefined), undefined);
});

test('Mitlesen: HTTP-Fehler und Netzwerkfehler bleiben, wie die Bibliothek sie meldet', async () => {
	globalThis.fetch = async () => new Response(HTML_PAGE, { status: 502 });
	const client = watchAnswers(fakeClient());
	const httpError = await client.exchange().catch((err) => err);
	assert.equal(httpError.message, 'Request failed with status code 502');
	assert.equal(unreadableAnswer(httpError), undefined);
	assert.equal(unreadableAnswer(httpError.cause), undefined);

	globalThis.fetch = async () => {
		throw new TypeError('fetch failed');
	};
	const networkError = await client.exchange().catch((err) => err);
	assert.equal(networkError.message, 'fetch failed');
	assert.equal(unreadableAnswer(networkError), undefined);
});

test('Mitlesen: Fremde Anfragen laufen nie über den Eingriff', async () => {
	// Während der Dialog auf die Bank wartet, holt anderer Code etwas über fetch: Er bekommt seine Antwort
	// unverändert, auch wenn sie keine FinTS-Nachricht ist.
	let release;
	const held = new Promise((resolve) => {
		release = resolve;
	});
	const bankFetch = async (url) => {
		if (String(url).includes('bank.test')) {
			await held;
			return new Response(base64(message(INNER)), { status: 200 });
		}
		return new Response(HTML_PAGE, { status: 200 });
	};
	globalThis.fetch = bankFetch;
	const client = watchAnswers(fakeClient());
	const pending = client.exchange();
	const foreign = await fetch('https://example.test/seite.html');
	assert.equal(await foreign.text(), HTML_PAGE);
	release();
	await pending;
});

test('Mitlesen: Ruft die Bibliothek fetch nicht sofort auf oder fehlt ihr HTTP-Client, bleibt alles, wie es ist', async () => {
	const bankFetch = async () => new Response(HTML_PAGE, { status: 200 });
	globalThis.fetch = bankFetch;
	// Eine künftige Fassung, die vor fetch erst wartet: Der Node liest dann nichts mit und weist nichts ab
	const late = watchAnswers(fakeClient({ beforeFetch: () => new Promise((resolve) => setTimeout(resolve, 5)) }));
	const pending = late.exchange();
	assert.equal(globalThis.fetch, bankFetch, 'der Eingriff endet, sobald der Aufruf wartet');
	assert.deepEqual(await pending, { text: HTML_PAGE, type: 'text/plain;charset=UTF-8' });

	// Ein Dialog ohne httpClient
	const bare = watchAnswers({ currentDialog: undefined });
	bare.currentDialog = { isInitialized: false };
	assert.equal(bare.currentDialog.isInitialized, false);
	bare.currentDialog = undefined;
	assert.equal(bare.currentDialog, undefined);
});
