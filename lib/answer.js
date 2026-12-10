'use strict';

/**
 * Antworten der Bank, die lib-fints nicht lesen kann: abweisen, bevor die Bibliothek sich an ihnen
 * versucht, und sagen, was stattdessen ankam.
 *
 * Zwei Gründe:
 *
 * 1. Die Bibliothek meldet nur, woran ihr Dekoder gescheitert ist, etwa „Not all mandatory values are
 *    present in 'segHeader', expected a value for element 'segNr'“. Ob statt einer FinTS-Nachricht eine
 *    HTML-Seite kam, ob die Nachricht nicht Base64-kodiert war oder ob ihr Aufbau nicht stimmt, sagt das
 *    nicht, und die Antwort selbst gibt die Bibliothek nicht heraus. Der Node liest sie deshalb mit
 *    (watchAnswers) und beschreibt sie (describeAnswer): Art, Größe, HTTP-Status, bei einer HTML-Seite den
 *    Titel. Mehr vom Inhalt nennt er nicht: Der kann Kontodaten enthalten und, falls eine Fehlerseite die
 *    Anfrage zitiert, die PIN.
 *
 * 2. Der Dekoder von lib-fints 1.6.0 kann an einer solchen Antwort hängen bleiben, statt zu scheitern:
 *    Steht hinter einem At-Zeichen, das weder maskiert ist noch Binärdaten einleitet, eine Zahl und folgt
 *    kein weiteres At-Zeichen, springt er im Text zurück und kommt nie ans Ende (parser.js und decoder.js,
 *    splitBySeparator). Das hält den ganzen Prozess an, also ganz Node-RED, und keine Frist greift mehr.
 *    Liest die Bibliothek etwas als Base64, das keines ist, entsteht Zeichensalat, und darin kann so eine
 *    Stelle vorkommen. Ausprobiert am 09.12.2026: An 3 bis 4 von 100 Antworten aus zufälligen Bytes blieb der
 *    Dekoder hängen. Bei einer HTML-Seite hängt es am Wortlaut: an 4500 Seiten aus erfundenem Fließtext nie,
 *    an der Seite „<html><head><title>Error</title></head><body>Bitte wenden Sie sich an die
 *    QDatenbank-Hotline.</body></html>“ jedes Mal – die Buchstaben „QDa“ ergeben dort ein At-Zeichen vor
 *    einer Ziffer. Der Node gibt der Bibliothek deshalb nur, was mit einem Nachrichtenkopf (HNHBK) beginnt
 *    und keine solche Stelle enthält (refusal). Alles andere meldet er selbst als gescheiterten Austausch.
 *
 * Damit ist auch eine leere Antwort ein Fehler. Die Bibliothek ließ sie gelten: Für sie ist das eine
 * Nachricht ohne Segmente und ohne Fehlercode, also ein Erfolg, und die erste Anmeldung endete in „kein
 * TAN-Verfahren gemeldet“.
 *
 * Über denselben Eingriff lässt sich die Anfrage berichtigen, bevor sie hinausgeht (prepare); lib/session.js
 * nutzt das für Signatur- und Verschlüsselungskopf (lib/envelope.js). Und er bestimmt, wohin sie geht
 * (address): Die Bibliothek schickt nach der ersten Antwort an die Adresse aus den Bankparametern, auch wenn
 * dort gar kein FinTS-Server für PIN/TAN antwortet; lib/session.js bleibt bei der eingestellten Adresse.
 *
 * Dafür verlässt sich der Node auf Einzelheiten von lib-fints (Stand 1.6.0):
 *   - FinTSClient legt jeden Dialog in currentDialog ab, bevor er ihn startet,
 *   - der Dialog schickt jede Nachricht über httpClient.sendMessage,
 *   - sendMessage ruft fetch auf, bevor es zum ersten Mal wartet, mit der Nachricht in Base64 als body,
 *   - und es liest die Antwort mit text().
 * Auf das Dritte stützt sich der Eingriff in fetch (withWatchedFetch): Er besteht nur, solange sendMessage
 * synchron läuft, also bis zu genau diesem einen Aufruf. Anderer Code kommt in dieser Zeit nicht zum Zug,
 * und keine fremde Anfrage läuft über den Eingriff. Trifft eine der Annahmen mit einer neuen Fassung der
 * Bibliothek nicht mehr zu, liest der Node nichts mit und weist nichts ab; es bleibt dann beim Verhalten der
 * Bibliothek. Die Tests zu den nicht lesbaren Antworten schlagen in diesem Fall fehl.
 */

const HTML_MARK = /<(?:!doctype\s+html|html|head|body|title)\b/i;
const MESSAGE_HEAD = /^HNHBK:\d{1,3}:\d{1,3}\+/;
// Segmentkopf: Kennung, Nummer, Version und wahlweise das Bezugssegment
const SEGMENT_HEAD = /^([A-Z][A-Z0-9]{3,5}):\d{1,3}:\d{1,3}(?::\d{1,3})?(?:\+|$)/;
// Der verschlüsselte Teil. Bei PIN/TAN ist er nur verpackt und enthält die eigentlichen Segmente.
const SEALED = /^HNVSD:\d{1,3}:\d{1,3}(?::\d{1,3})?\+@(\d+)@/;
// Beginn von Binärdaten: @Länge@
const BINARY_LEAD = /@(\d+)@/y;
// Was die Bibliothek hinter einem At-Zeichen als Länge liest (parseInt): Leerraum, Vorzeichen, Ziffer
const NUMBER_AFTER_AT = /@\s*[+-]?\d/y;
// Steuerzeichen, C0 und C1
const CONTROL = /[\u0000-\u001f\u007f-\u009f]+/g;

const CHAR_NAMES = { 0: 'NUL', 9: 'Tab', 10: 'LF', 13: 'CR', 32: 'Leerzeichen' };

// Fehler aus lib-fints -> Befund zur Antwort, an der der Austausch gescheitert ist
const findings = new WeakMap();

function count(number) {
	return Number(number).toLocaleString('de-DE');
}

// ---------------------------------------------------------------- Mitlesen und Abweisen

/**
 * Führt send aus und liest dabei die eine Antwort mit, die es über fetch holt. fetch ist nur ersetzt, bis
 * send zum ersten Mal wartet, und spätestens mit dem ersten Aufruf wieder das alte.
 * @param {object} seen nimmt auf, was ankam: status, ok, contentType, redirectedTo, body, refused
 * @param {() => Promise<any>} send
 * @param {object} [options]
 * @param {(body: string) => string} [options.prepare] bekommt den Inhalt der Anfrage, bevor sie hinausgeht,
 *   und gibt zurück, was stattdessen geschickt wird
 * @param {(wanted: string) => string} [options.address] bekommt die Adresse, an die die Bibliothek schicken
 *   will, und gibt zurück, wohin die Anfrage stattdessen geht
 */
function withWatchedFetch(seen, send, options = {}) {
	const before = globalThis.fetch;
	if (typeof before !== 'function') {
		return send();
	}
	const { prepare, address } = options;
	const watching = function (input, init, ...rest) {
		if (globalThis.fetch === watching) {
			globalThis.fetch = before;
		}
		// Erst die Adresse: Scheitert das, ist noch nichts unterwegs.
		const target = address ? address(String(input)) : input;
		let request = init;
		if (prepare && init && typeof init.body === 'string') {
			request = { ...init, body: prepare(init.body) };
		}
		return Promise.resolve(before.call(this, target, request, ...rest)).then((response) => watchResponse(response, seen));
	};
	globalThis.fetch = watching;
	try {
		return send();
	} finally {
		if (globalThis.fetch === watching) {
			globalThis.fetch = before;
		}
	}
}

/**
 * Reicht die Antwort weiter und merkt sich, was die Bibliothek aus ihr liest. Was sie nicht lesen könnte,
 * bekommt sie nicht: Dann scheitert das Lesen mit einem Fehler, und die Bibliothek meldet einen
 * gescheiterten Austausch.
 */
function watchResponse(response, seen) {
	if (!response || typeof response !== 'object') {
		return response;
	}
	seen.status = response.status;
	seen.ok = response.ok === true;
	try {
		const type = response.headers && typeof response.headers.get === 'function' ? response.headers.get('content-type') : undefined;
		const mediaType = String(type || '').split(';')[0].trim().toLowerCase();
		if (/^[\w.+-]{1,40}\/[\w.+-]{1,60}$/.test(mediaType)) {
			seen.contentType = mediaType;
		}
		if (response.redirected === true && response.url) {
			const target = new URL(response.url);
			seen.redirectedTo = `${target.origin}${target.pathname}`.slice(0, 200); // ohne Abfrageteil
		}
	} catch (_err) {
		// Was sich nicht lesen lässt, fehlt in der Beschreibung.
	}
	return new Proxy(response, {
		get(target, property) {
			const value = Reflect.get(target, property, target);
			if (typeof value !== 'function') {
				return value;
			}
			if (property !== 'text') {
				return value.bind(target);
			}
			return async () => {
				const body = await value.call(target);
				seen.body = body;
				if (seen.ok) {
					// Bei einem HTTP-Fehler dekodiert die Bibliothek nichts; da gibt es nichts abzuweisen.
					const reason = refusal(body);
					if (reason) {
						seen.refused = true;
						throw new Error(reason);
					}
				}
				return body;
			};
		},
	});
}

/**
 * Lässt den Node bei jedem Dialog dieses Clients mitlesen. Scheitert der Austausch an einer Antwort, nennt
 * unreadableAnswer zu dem Fehler den Befund.
 * @param {object} client ein FinTSClient von lib-fints
 * @param {object} [options]
 * @param {boolean} [options.debug] Was die Bibliothek nicht zu lesen bekam, steht dann auf der Konsole. Der
 *   Aufrufer muss die Konsole dafür schwärzen (withRedactedConsole).
 * @param {(body: string) => string} [options.prepare] bekommt jede Anfrage, bevor sie hinausgeht, so wie die
 *   Bibliothek sie abschickt (die Nachricht in Base64), und gibt zurück, was stattdessen geschickt wird
 * @param {(wanted: string) => string} [options.address] bekommt zu jeder Anfrage die Adresse, an die die
 *   Bibliothek sie schicken will, und gibt zurück, wohin sie stattdessen geht
 * @returns {object} der Client
 */
function watchAnswers(client, options = {}) {
	let current = client.currentDialog;
	Object.defineProperty(client, 'currentDialog', {
		configurable: true,
		enumerable: true,
		get: () => current,
		set(dialog) {
			current = dialog;
			watchDialog(dialog, options);
		},
	});
	return client;
}

function watchDialog(dialog, options) {
	const http = dialog && dialog.httpClient;
	if (!http || typeof http.sendMessage !== 'function') {
		return; // eine andere Fassung der Bibliothek: dann ohne Mitlesen
	}
	const send = http.sendMessage;
	http.sendMessage = async function (message) {
		const seen = {};
		try {
			return await withWatchedFetch(seen, () => send.call(this, message), options);
		} catch (err) {
			note(err, seen, options);
			throw err;
		}
	};
}

function note(err, seen, options) {
	if (seen.ok !== true || typeof seen.body !== 'string') {
		return; // keine Antwort, ein HTTP-Fehler, oder die Antwort brach beim Lesen ab
	}
	let facts;
	try {
		facts = inspectAnswer(seen);
	} catch (_err) {
		return; // dann bleibt es bei der Meldung, die es schon gibt
	}
	// Die Bibliothek reicht je nach Weg den Fehler selbst weiter oder seine Ursache.
	for (const error of [err, err && err.cause]) {
		if (error && typeof error === 'object') {
			findings.set(error, facts);
		}
	}
	if (options.debug && seen.refused) {
		// Was die Bibliothek nicht bekam, gibt sie auch nicht aus.
		console.error(`Antwort der Bank, die keine lesbare FinTS-Nachricht ist:\n${printable(seen.body, facts.kind)}`);
	}
}

/**
 * @param {any} error der Fehler aus lib-fints oder seine Ursache
 * @returns {object|undefined} der Befund von inspectAnswer, wenn der Austausch an einer Antwort der Bank
 *   gescheitert ist und der Node sie mitgelesen hat
 */
function unreadableAnswer(error) {
	return error && typeof error === 'object' ? findings.get(error) : undefined;
}

// ---------------------------------------------------------------- Untersuchen

function isEscaped(text, position) {
	let marks = 0;
	for (let index = position - 1; index >= 0 && text[index] === '?'; index--) {
		marks += 1;
	}
	return marks % 2 === 1;
}

/** Die Antwort so, wie lib-fints sie liest: Base64 dekodiert, ein Zeichen je Byte. */
function decodeBody(body) {
	return Buffer.from(String(body), 'base64').toString('latin1');
}

/**
 * Stelle, an der lib-fints hängen bleiben kann: ein At-Zeichen, das weder maskiert ist noch Binärdaten
 * einleitet und hinter dem die Bibliothek trotzdem eine Länge liest. Binärdaten überspringt sie als Ganzes,
 * ihr Inhalt zählt also nicht – außer beim verschlüsselten Teil, den sie danach wie eine Nachricht zerlegt.
 * @returns {number} Position im Text oder -1
 */
function strayAt(text) {
	for (let index = text.indexOf('@'); index >= 0; index = text.indexOf('@', index + 1)) {
		if (isEscaped(text, index)) {
			continue;
		}
		BINARY_LEAD.lastIndex = index;
		const lead = BINARY_LEAD.exec(text);
		if (lead) {
			// Bei der Länge 0 überspringt die Bibliothek nichts und prüft das zweite At-Zeichen wie jedes andere.
			if (Number(lead[1]) > 0) {
				index += lead[0].length - 1 + Number(lead[1]);
			}
			continue;
		}
		NUMBER_AFTER_AT.lastIndex = index;
		if (NUMBER_AFTER_AT.test(text)) {
			return index;
		}
	}
	return -1;
}

/**
 * Teilt einen Text an den Segmentenden, wie lib-fints es tut: Ein Hochkomma zählt nicht, wenn ein
 * Fragezeichen es maskiert oder wenn es in Binärdaten steht (@Länge@Daten).
 * @returns {{pieces: string[], rest: string}} die abgeschlossenen Stücke und was hinter dem letzten Ende steht
 */
function splitSegments(text) {
	const pieces = [];
	let start = 0;
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		if (char === '@' && !isEscaped(text, index)) {
			BINARY_LEAD.lastIndex = index;
			const lead = BINARY_LEAD.exec(text);
			if (lead && Number(lead[1]) > 0) {
				index += lead[0].length - 1 + Number(lead[1]);
			}
		} else if (char === "'" && !isEscaped(text, index)) {
			pieces.push(text.slice(start, index));
			start = index + 1;
		}
	}
	return { pieces, rest: text.slice(start) };
}

function segmentId(piece) {
	const match = SEGMENT_HEAD.exec(piece);
	return match ? match[1] : undefined;
}

/** Der verschlüsselte Teil einer Nachricht: die Längenangabe und was bis zum Segmentende folgt. */
function sealedPart(pieces) {
	const piece = pieces.find((candidate) => SEALED.test(candidate));
	if (!piece) {
		return undefined;
	}
	const lead = SEALED.exec(piece);
	return { declared: Number(lead[1]), data: piece.slice(lead[0].length), position: pieces.indexOf(piece) };
}

/**
 * Sucht in einer Folge von Segmenten etwas, woran lib-fints hängen bleiben kann:
 *   - ein At-Zeichen wie in strayAt beschrieben,
 *   - ein At-Zeichen vor dem ersten Pluszeichen eines Segments, also im Segmentkopf. Dort trennt die
 *     Bibliothek Kopf und Inhalt, ohne auf Binärdaten zu achten; was dahinter als Binärdaten galt, zählt
 *     für sie dann doch.
 * @returns {{segment?: string}|undefined} das Segment mit der Stelle, soweit es sich erkennen lässt
 */
function hazardIn(text) {
	const position = strayAt(text);
	if (position >= 0) {
		const start = text.lastIndexOf("'", position) + 1;
		return { segment: segmentId(text.slice(start, start + 24)) };
	}
	const { pieces, rest } = splitSegments(text);
	let previous;
	for (const piece of [...pieces, rest]) {
		const plus = piece.indexOf('+');
		if ((plus < 0 ? piece : piece.slice(0, plus)).includes('@')) {
			return { segment: previous };
		}
		previous = segmentId(piece) || previous;
	}
	return undefined;
}

/**
 * Sucht in einer Nachricht etwas, woran lib-fints hängen bleiben kann (siehe hazardIn), auch im
 * verschlüsselten Teil. Hat der keine gültige Längenangabe, zerlegt die Bibliothek ihn von einer anderen
 * Stelle an, und auch dann zählt für sie, was als Binärdaten galt.
 * @returns {{sealed?: boolean, segment?: string}|undefined} sealed: Die Längenangabe des verschlüsselten
 *   Teils fehlt; segment: das Segment mit dem At-Zeichen (oder das davor), soweit es sich erkennen lässt
 */
function findHazard(message) {
	const outside = hazardIn(message);
	if (outside) {
		return outside;
	}
	const { pieces, rest } = splitSegments(message);
	for (const piece of [...pieces, rest]) {
		if (!piece.startsWith('HNVSD')) {
			continue;
		}
		const lead = SEALED.exec(piece);
		if (!lead) {
			return { sealed: true };
		}
		const inside = hazardIn(piece.slice(lead[0].length, lead[0].length + Number(lead[1])));
		if (inside) {
			return inside;
		}
	}
	return undefined;
}

/**
 * Warum die Bibliothek eine Antwort nicht bekommt – oder undefined, wenn sie sie bekommt. Sie bekommt nur,
 * was nach dem Dekodieren mit einem Nachrichtenkopf beginnt und nichts enthält, woran sie hängen bleibt.
 * @param {string} body die Antwort, wie sie ankam
 */
function refusal(body) {
	const message = decodeBody(body);
	if (!MESSAGE_HEAD.test(message)) {
		return 'Die Antwort der Bank ist keine FinTS-Nachricht: Sie beginnt nicht mit einem Nachrichtenkopf (HNHBK)';
	}
	const hazard = findHazard(message);
	if (hazard) {
		return hazard.sealed
			? 'Der verschlüsselte Teil der FinTS-Nachricht beginnt nicht mit einer gültigen Längenangabe'
			: 'Die FinTS-Nachricht der Bank enthält ein At-Zeichen, das weder maskiert ist noch Binärdaten einleitet';
	}
	return undefined;
}

/** Das erste Stück, das nicht wie ein Segment beginnt: seine Nummer (ab 1) und das Segment davor. */
function firstBroken(pieces) {
	let previous;
	for (let index = 0; index < pieces.length; index++) {
		const id = segmentId(pieces[index]);
		if (!id) {
			return { number: index + 1, after: previous };
		}
		previous = id;
	}
	return undefined;
}

/** Zeichen, die hinter der Nachricht stehen. Genannt werden nur Leer- und Steuerzeichen, kein Inhalt. */
function describeRest(rest) {
	const blank = /^[\s\u0000-\u001f]*$/.test(rest);
	const result = { count: rest.length, blank };
	if (blank) {
		result.names = [...rest.slice(0, 8)].map((char) => {
			const code = char.charCodeAt(0);
			return CHAR_NAMES[code] || `0x${code.toString(16).padStart(2, '0')}`;
		});
	}
	return result;
}

/**
 * Aufbau einer FinTS-Nachricht, soweit er sich ohne Kenntnis der Segmente prüfen lässt.
 * @param {string} text die Nachricht, ein Zeichen je Byte
 */
function inspectMessage(text) {
	const facts = { length: text.length };
	const head = /^HNHBK:\d{1,3}:\d{1,3}\+(\d{1,12})\+/.exec(text);
	if (head && Number(head[1]) !== text.length) {
		facts.declaredLength = Number(head[1]);
	}
	const hazard = findHazard(text);
	if (hazard) {
		facts.hazard = hazard;
	}
	const { pieces, rest } = splitSegments(text);
	const outer = pieces.filter(Boolean);
	let segments = outer.filter(segmentId).length;
	let broken = firstBroken(outer);
	if (rest) {
		const id = segmentId(rest);
		if (id) {
			facts.unterminated = id;
		} else {
			facts.trailing = describeRest(rest);
		}
	}
	const sealed = sealedPart(outer);
	if (sealed) {
		if (sealed.data.length !== sealed.declared) {
			facts.envelope = { declared: sealed.declared, actual: sealed.data.length };
		}
		// Die Bibliothek liest so viele Zeichen, wie die Längenangabe nennt.
		const inside = splitSegments(sealed.data.slice(0, sealed.declared));
		const inner = [...inside.pieces, inside.rest].filter(Boolean);
		// Statt der Hülle (HNVSK und HNVSD) zählen die Segmente darin.
		segments += inner.filter(segmentId).length - (outer.some((piece) => piece.startsWith('HNVSK:')) ? 2 : 1);
		const innerBroken = firstBroken(inner);
		if (innerBroken && (!broken || sealed.position < broken.number - 1)) {
			broken = { ...innerBroken, sealed: true };
		}
	}
	facts.segments = segments;
	if (broken) {
		facts.broken = broken;
	}
	return facts;
}

// Zeichenverweise, wie sie im Titel einer deutschen Seite vorkommen
const ENTITIES = {
	amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
	auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
};

function decodeEntities(text) {
	return text.replace(/&(#\d{1,6}|#[xX][0-9a-fA-F]{1,5}|[a-zA-Z]{2,6});/g, (entity, name) => {
		if (name[0] !== '#') {
			return Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : entity;
		}
		const hex = name[1] === 'x' || name[1] === 'X';
		const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
		return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
	});
}

/**
 * Ein kurzer Text aus der Antwort, der sich nennen lässt: ohne Auszeichnung und Steuerzeichen, höchstens
 * max Zeichen. Ein langes Stück ohne Leerzeichen ist kein Satz, sondern womöglich ein Teil der Anfrage, und
 * bleibt deshalb weg.
 */
function quotable(text, max) {
	const plain = decodeEntities(String(text).replace(/<[^>]*>/g, ' '))
		.replace(CONTROL, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (!plain || /\S{40,}/.test(plain)) {
		return undefined;
	}
	return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}

function pageTitle(html) {
	const match = /<title\b[^>]*>([\s\S]{0,400}?)<\/title\s*>/i.exec(html.slice(0, 20000));
	return match ? quotable(match[1], 80) : undefined;
}

function isBase64(text) {
	const packed = text.replace(/\s+/g, '');
	return /^[A-Za-z0-9+/]+={0,2}$/.test(packed) && packed.length % 4 === 0;
}

/**
 * Untersucht eine Antwort, die mit einem HTTP-Status für Erfolg ankam und an der der Austausch gescheitert ist.
 * @param {{status?: number, contentType?: string, redirectedTo?: string, body: string, refused?: boolean}} seen
 * @returns {object} kind: 'empty' leer, 'html' eine HTML-Seite, 'plain' eine FinTS-Nachricht ohne
 *   Base64-Kodierung, 'text' anderer Text, 'data' Base64-kodiert, aber keine FinTS-Nachricht, 'fints' eine
 *   FinTS-Nachricht (message nennt, was an ihrem Aufbau auffällt). refused: Der Node hat die Antwort
 *   abgewiesen; sonst ist die Bibliothek an ihr gescheitert.
 */
function inspectAnswer(seen) {
	const raw = String(seen.body);
	const facts = {
		status: seen.status,
		contentType: seen.contentType,
		redirectedTo: seen.redirectedTo,
		length: raw.length,
		refused: seen.refused === true,
	};
	const text = raw.replace(/^﻿/, '').trim();
	if (text === '') {
		return { ...facts, kind: 'empty' };
	}
	const decoded = decodeBody(raw);
	if (MESSAGE_HEAD.test(decoded)) {
		return { ...facts, kind: 'fints', message: inspectMessage(decoded) };
	}
	if (HTML_MARK.test(text.slice(0, 4096))) {
		return { ...facts, kind: 'html', title: pageTitle(text) };
	}
	if (MESSAGE_HEAD.test(text)) {
		return { ...facts, kind: 'plain' };
	}
	if (!isBase64(text)) {
		return { ...facts, kind: 'text', quote: text.length <= 120 ? quotable(text, 120) : undefined };
	}
	if (HTML_MARK.test(decoded.slice(0, 4096))) {
		return { ...facts, kind: 'html', title: pageTitle(Buffer.from(text, 'base64').toString('utf8')) };
	}
	return { ...facts, kind: 'data' };
}

// ---------------------------------------------------------------- Beschreiben

function describeMessage(message) {
	const parts = [];
	if (message.hazard && message.hazard.sealed) {
		parts.push('Ihr verschlüsselter Teil beginnt nicht mit einer gültigen Längenangabe');
	} else if (message.hazard) {
		const where = message.hazard.segment ? ` (im Segment ${message.hazard.segment})` : '';
		parts.push(`Sie enthält ein At-Zeichen, das weder maskiert ist noch Binärdaten einleitet${where}`);
	}
	if (message.trailing) {
		const t = message.trailing;
		const what = t.blank ? `${count(t.count)} Zeichen (${t.names.join(', ')}${t.count > t.names.length ? ', …' : ''})` : `${count(t.count)} Zeichen`;
		parts.push(`Hinter dem letzten Segment steht noch etwas, das nicht zur Nachricht gehört: ${what}`);
	}
	if (message.unterminated) {
		parts.push(`Das letzte Segment (${message.unterminated}) ist nicht abgeschlossen`);
	}
	if (message.broken) {
		const b = message.broken;
		const where = b.sealed ? ' im verschlüsselten Teil' : '';
		const after = b.after ? `, hinter dem Segment ${b.after},` : '';
		parts.push(`Das ${b.number}. Stück${where}${after} beginnt nicht mit einem Segmentkopf`);
	}
	if (message.envelope) {
		const e = message.envelope;
		parts.push(`Der verschlüsselte Teil ist laut Längenangabe ${count(e.declared)} Zeichen lang, bis zu seinem Ende sind es ${count(e.actual)}`);
	}
	if (message.declaredLength !== undefined) {
		parts.push(`Der Nachrichtenkopf nennt ${count(message.declaredLength)} Zeichen, angekommen sind ${count(message.length)}`);
	}
	if (parts.length === 0) {
		parts.push('Am Aufbau fällt nichts auf');
	}
	return parts.join('. ');
}

/**
 * Sagt in wenigen Sätzen, was statt einer lesbaren FinTS-Nachricht ankam.
 * @param {object} facts Befund von inspectAnswer
 * @param {string} reason Meldung der Bibliothek; steht nur dabei, wenn sie an einer FinTS-Nachricht gescheitert ist
 * @param {(text: string) => string} [redact] schwärzt, was aus der Antwort zitiert wird
 */
function describeAnswer(facts, reason, redact = (text) => text) {
	const message = facts.message || {};
	// Bei einer FinTS-Nachricht zählt ihre eigene Länge, nicht die ihrer Base64-Form
	const size = `${count(facts.kind === 'fints' ? message.length : facts.length)} Zeichen`;
	const frame = [`HTTP ${facts.status}`, facts.contentType, size].filter(Boolean).join(', ');
	const detour = facts.redirectedTo ? ` Die Anfrage wurde umgeleitet nach ${redact(facts.redirectedTo)}.` : '';
	const checkUrl = ' Bitte die FinTS-URL im Bankzugang prüfen.';
	// Stimmt die Adresse, hilft nur der Blick auf das, was ankam
	const seeLog = ' Stimmt sie, zeigt die Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang, was ankam.';
	switch (facts.kind) {
		case 'empty':
			return `Die Antwort der Bank ist leer (${frame}).${detour}${checkUrl}`;
		case 'html': {
			const title = facts.title ? ` mit dem Titel „${redact(facts.title)}“` : ' ohne Titel';
			return `Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite${title} (${frame}).${detour}${checkUrl}${seeLog}`;
		}
		case 'text': {
			const quote = facts.quote ? `: „${redact(facts.quote)}“` : '';
			return `Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit Text, der nicht Base64-kodiert ist${quote} (${frame}).${detour}${checkUrl}${seeLog}`;
		}
		case 'data':
			return `Die Bank hat nicht mit einer FinTS-Nachricht geantwortet: Was ankam, ist Base64-kodiert, beginnt aber nicht mit einem Nachrichtenkopf (${frame}).${detour}${checkUrl}${seeLog}`;
		case 'plain':
			return `Die Bank hat eine FinTS-Nachricht geschickt, die nicht Base64-kodiert ist (${frame}); so kann die Bibliothek lib-fints sie nicht lesen.${detour}`;
		default: {
			const segments = message.segments === 1 ? '1 Segment' : `${count(message.segments || 0)} Segmente`;
			const cause = facts.refused
				? 'An einer solchen Nachricht kann die Bibliothek lib-fints hängen bleiben; der Node hat sie ihr deshalb nicht übergeben.'
				: `Meldung der Bibliothek lib-fints: ${reason}.`;
			return (
				`Die FinTS-Nachricht der Bank lässt sich nicht lesen. ${describeMessage(message)} (${frame}, ${segments}).${detour} ${cause} ` +
				'Mit der Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang steht die Antwort im Log.'
			);
		}
	}
}

/**
 * Eine abgewiesene Antwort für die Debug-Ausgabe, ohne Steuerzeichen. Eine FinTS-Nachricht erscheint
 * dekodiert und ganz, mit einem Segment je Zeile, so wie die Bibliothek sie ausgibt. Von allem anderen
 * erscheinen höchstens 4000 Zeichen, Base64-kodierte Daten dekodiert. In Text und HTML bleiben lange Stücke
 * aus dem Zeichenvorrat von Base64 weg: Zitiert eine Fehlerseite die Anfrage, stünde darin die PIN in einer
 * Form, die sich nicht schwärzen lässt.
 */
function printable(body, kind) {
	let text = String(body);
	if (kind === 'fints') {
		text = decodeBody(text).split("'").join('\n');
	} else if (kind === 'data') {
		text = decodeBody(text);
	} else {
		text = text.replace(/[A-Za-z0-9+/=_-]{64,}/g, (run) => `[… ${count(run.length)} Zeichen ausgelassen …]`);
	}
	text = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]+/g, ' ');
	// Eine FinTS-Nachricht ganz, wie die Bibliothek sie ausgäbe; alles andere nur im Anfang
	return kind !== 'fints' && text.length > 4000 ? `${text.slice(0, 4000)}\n[… gekürzt, ${count(text.length)} Zeichen …]` : text;
}

module.exports = { watchAnswers, unreadableAnswer, inspectAnswer, describeAnswer, refusal };
