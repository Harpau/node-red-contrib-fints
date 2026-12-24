'use strict';

/**
 * Antworten der Bank, die keine FinTS-Nachricht sind: abweisen, bevor die Bibliothek sich an ihnen versucht,
 * und sagen, was stattdessen ankam.
 *
 * Die Bibliothek meldet nur, woran sie gescheitert ist, etwa „The reply of the bank is not a FinTS message“
 * oder „Not all mandatory values are present in 'segHeader', expected a value for element 'segNr'“. Ob statt
 * einer FinTS-Nachricht eine HTML-Seite kam, ob die Nachricht nicht Base64-kodiert war oder ob ihr Aufbau nicht
 * stimmt, sagt das nicht, und die Antwort selbst gibt die Bibliothek nicht heraus. Der Node liest sie deshalb
 * mit (watchAnswers) und beschreibt sie (describeAnswer): Art, Größe, HTTP-Status, bei einer HTML-Seite den
 * Titel. Mehr vom Inhalt nennt er nicht: Der kann Kontodaten enthalten und, falls eine Fehlerseite die Anfrage
 * zitiert, die PIN.
 *
 * Der Bibliothek gibt der Node nur, was mit einem Nachrichtenkopf (HNHBK) beginnt (refusal). Alles andere
 * meldet er selbst als gescheiterten Austausch; damit ist auch eine leere Antwort ein Fehler. Seit 1.7.0 weist
 * lib-fints selbst ab, was nicht mit „HNHBK“ beginnt. Die Prüfung hier bleibt trotzdem: Mit ihr entscheidet der
 * Node, was mit Debug-Option von einer solchen Antwort im Log steht – lesbar, geschwärzt und ohne lange
 * Zeichenketten, in denen eine zitierte Anfrage samt PIN stecken kann (printable). Die Bibliothek gäbe den
 * Zeichensalat aus, der entsteht, wenn sie eine HTML-Seite als Base64 liest.
 *
 * Bis 0.2.3 wies der Node außerdem jede Nachricht ab, in der ein At-Zeichen stand, das weder maskiert war noch
 * Binärdaten einleitete: Der Dekoder von lib-fints 1.6.0 konnte an einer solchen Stelle in eine Endlosschleife
 * geraten, und die hielt ganz Node-RED an (dem Autor gemeldet als Issue 58). lib-fints 1.7.0 wertet nur noch
 * die genaue Form @<Ziffern>@ als Längenangabe und kommt immer ans Ende; eine Prüfung mit 180 000 fehlerhaften
 * Eingaben am 12.12.2026 fand keinen Hänger mehr (siehe CLAUDE.md, „Eigenheiten von lib-fints“). Die Prüfung
 * auf At-Zeichen ist deshalb entfallen: Eine Nachricht mit einer unmaskierten E-Mail-Adresse liest die
 * Bibliothek jetzt einfach.
 *
 * Über denselben Eingriff lässt sich die Anfrage berichtigen, bevor sie hinausgeht (prepare); lib/session.js
 * nutzt das für Signatur- und Verschlüsselungskopf (lib/envelope.js). Er bestimmt, wohin sie geht (address):
 * lib/session.js bleibt bei der eingestellten Adresse, auch wenn in abgelegten Bankdaten eine andere steht.
 * Und er sorgt dafür, dass fetch keiner Umleitung folgt (redirect: 'manual'): Bei 307 und 308 ginge die
 * Anfrage samt PIN sonst an eine Adresse, die niemand eingetragen hat. lib-fints setzt das seit 1.7.0 selbst;
 * der Node verlässt sich nicht darauf. Eine Umleitung kommt so als Antwort mit ihrem Status an (301 bis 303,
 * 307, 308), und die Fehlermeldung nennt ihr Ziel.
 *
 * Dafür verlässt sich der Node auf Einzelheiten von lib-fints (Stand 1.7.0):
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
// Steuerzeichen, C0 und C1
const CONTROL = /[\u0000-\u001f\u007f-\u009f]+/g;

const CHAR_NAMES = { 0: 'NUL', 9: 'Tab', 10: 'LF', 13: 'CR', 32: 'Leerzeichen' };

// Fehler aus lib-fints -> Befund zur Antwort, an der der Austausch gescheitert ist
const findings = new WeakMap();
// Fehler, mit denen das Abschicken einer Nachricht oder das Lesen ihrer Antwort gescheitert ist
const failures = new WeakSet();

function count(number) {
	return Number(number).toLocaleString('de-DE');
}

// ---------------------------------------------------------------- Mitlesen und Abweisen

/**
 * Führt send aus und liest dabei die eine Antwort mit, die es über fetch holt. fetch ist nur ersetzt, bis
 * send zum ersten Mal wartet, und spätestens mit dem ersten Aufruf wieder das alte. Die Anfrage geht mit
 * redirect: 'manual' hinaus: Einer Umleitung folgt fetch dann nicht, sie kommt als Antwort mit ihrem Status an.
 * @param {object} seen nimmt auf, was ankam: status, ok, contentType, location, body, refused
 * @param {() => Promise<any>} send
 * @param {object} [options]
 * @param {(body: string) => string} [options.prepare] bekommt den Inhalt der Anfrage, bevor sie hinausgeht,
 *   und gibt zurück, was stattdessen geschickt wird
 * @param {(wanted: string) => string} [options.address] bekommt die Adresse, an die die Bibliothek schicken
 *   will, und gibt zurück, wohin die Anfrage stattdessen geht
 * @param {(message: string) => void} [options.received] bekommt eine FinTS-Nachricht der Bank, dekodiert, bevor
 *   die Bibliothek sie liest und mit Debug-Option ausgibt
 */
function withWatchedFetch(seen, send, options = {}) {
	const before = globalThis.fetch;
	if (typeof before !== 'function') {
		return send();
	}
	const { prepare, address, received } = options;
	const watching = function (input, init, ...rest) {
		if (globalThis.fetch === watching) {
			globalThis.fetch = before;
		}
		// Erst die Adresse: Scheitert das, ist noch nichts unterwegs.
		const target = address ? address(String(input)) : input;
		const request = { ...init, redirect: 'manual' };
		if (prepare && typeof request.body === 'string') {
			request.body = prepare(request.body);
		}
		return Promise.resolve(before.call(this, target, request, ...rest)).then((response) => watchResponse(response, seen, String(target), received));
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

// HTTP-Status, mit denen ein Server auf eine andere Adresse verweist
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function isRedirect(status) {
	return REDIRECTS.has(status);
}

/**
 * Reicht die Antwort weiter und merkt sich, was die Bibliothek aus ihr liest. Was sie nicht lesen könnte,
 * bekommt sie nicht: Dann scheitert das Lesen mit einem Fehler, und die Bibliothek meldet einen
 * gescheiterten Austausch.
 */
function watchResponse(response, seen, requested, received) {
	if (!response || typeof response !== 'object') {
		return response;
	}
	seen.status = response.status;
	seen.ok = response.ok === true;
	try {
		const header = (name) => (response.headers && typeof response.headers.get === 'function' ? response.headers.get(name) : undefined);
		const mediaType = String(header('content-type') || '').split(';')[0].trim().toLowerCase();
		if (/^[\w.+-]{1,40}\/[\w.+-]{1,60}$/.test(mediaType)) {
			seen.contentType = mediaType;
		}
		const location = isRedirect(seen.status) ? header('location') : undefined;
		if (location) {
			// Das Ziel kann auch nur ein Pfad sein; genannt wird es ohne Abfrageteil.
			const target = new URL(location, requested);
			seen.location = `${target.origin}${target.pathname}`.slice(0, 200);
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
					if (received) {
						received(decodeBody(body));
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
 * @param {(message: string) => void} [options.received] bekommt jede FinTS-Nachricht der Bank, dekodiert, bevor
 *   die Bibliothek sie liest und mit Debug-Option ausgibt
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
	// Die Bibliothek reicht je nach Weg den Fehler selbst weiter oder seine Ursache.
	const errors = [err, err && err.cause].filter((error) => error && typeof error === 'object');
	for (const error of errors) {
		failures.add(error);
	}
	let facts;
	if (isRedirect(seen.status)) {
		facts = { kind: 'redirect', status: seen.status, location: seen.location };
	} else if (seen.ok !== true || typeof seen.body !== 'string') {
		return; // keine Antwort, ein anderer HTTP-Fehler, oder die Antwort brach beim Lesen ab
	} else {
		try {
			facts = inspectAnswer(seen);
		} catch (_err) {
			return; // dann bleibt es bei der Meldung, die es schon gibt
		}
	}
	for (const error of errors) {
		findings.set(error, facts);
	}
	if (options.debug && seen.refused) {
		// Was die Bibliothek nicht bekam, gibt sie auch nicht aus.
		console.error(`Antwort der Bank, die keine lesbare FinTS-Nachricht ist:\n${printable(seen.body, facts.kind)}`);
	}
}

/**
 * @param {any} error der Fehler aus lib-fints oder seine Ursache
 * @returns {object|undefined} der Befund von inspectAnswer, wenn der Austausch an einer Antwort der Bank
 *   gescheitert ist und der Node sie mitgelesen hat; bei einer Umleitung { kind: 'redirect', status, location }
 */
function unreadableAnswer(error) {
	return error && typeof error === 'object' ? findings.get(error) : undefined;
}

/**
 * @param {any} error der Fehler aus lib-fints oder seine Ursache
 * @returns {boolean} ob mit diesem Fehler der Austausch einer Nachricht gescheitert ist: Sie ließ sich nicht
 *   abschicken, oder ihre Antwort ließ sich nicht lesen. Die Bank hat dann zu dieser Nachricht nichts gesagt,
 *   was sich auswerten ließe.
 */
function exchangeFailed(error) {
	return !!error && typeof error === 'object' && failures.has(error);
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
 * Teilt einen Text an den Segmentenden, wie lib-fints 1.7.0 es tut: Ein Hochkomma zählt nicht, wenn ein
 * Fragezeichen es maskiert oder wenn es in Binärdaten steht (@Länge@Daten). Ein At-Zeichen, dem nicht genau
 * diese Form folgt, ist ein gewöhnliches Zeichen.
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
			if (lead) {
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
 * Warum die Bibliothek eine Antwort nicht bekommt – oder undefined, wenn sie sie bekommt. Sie bekommt nur,
 * was nach dem Dekodieren mit einem Nachrichtenkopf beginnt.
 * @param {string} body die Antwort, wie sie ankam
 */
function refusal(body) {
	if (!MESSAGE_HEAD.test(decodeBody(body))) {
		return 'Die Antwort der Bank ist keine FinTS-Nachricht: Sie beginnt nicht mit einem Nachrichtenkopf (HNHBK)';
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
 * @param {{status?: number, contentType?: string, body: string, refused?: boolean}} seen
 * @returns {object} kind: 'empty' leer, 'html' eine HTML-Seite, 'plain' eine FinTS-Nachricht ohne
 *   Base64-Kodierung, 'text' anderer Text, 'data' Base64-kodiert, aber keine FinTS-Nachricht, 'fints' eine
 *   FinTS-Nachricht, an der die Bibliothek gescheitert ist (message nennt, was an ihrem Aufbau auffällt).
 *   refused: Der Node hat die Antwort abgewiesen; sonst ist die Bibliothek an ihr gescheitert.
 */
function inspectAnswer(seen) {
	const raw = String(seen.body);
	const facts = {
		status: seen.status,
		contentType: seen.contentType,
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
 * @param {object} facts Befund von inspectAnswer oder zu einer Umleitung (siehe unreadableAnswer)
 * @param {string} reason Meldung der Bibliothek; steht nur dabei, wenn sie an einer FinTS-Nachricht gescheitert ist
 * @param {(text: string) => string} [redact] schwärzt, was aus der Antwort zitiert wird
 */
function describeAnswer(facts, reason, redact = (text) => text) {
	const message = facts.message || {};
	// Bei einer FinTS-Nachricht zählt ihre eigene Länge, nicht die ihrer Base64-Form
	const size = `${count(facts.kind === 'fints' ? message.length : facts.length)} Zeichen`;
	const frame = [`HTTP ${facts.status}`, facts.contentType, size].filter(Boolean).join(', ');
	const checkUrl = ' Bitte die FinTS-URL im Bankzugang prüfen.';
	// Stimmt die Adresse, hilft nur der Blick auf das, was ankam
	const seeLog = ' Stimmt sie, zeigt die Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang, was ankam.';
	switch (facts.kind) {
		case 'redirect': {
			// Das Ziel stammt aus der Antwort: geschwärzt, wie alles, was von dort zitiert wird
			const where = facts.location ? ` nach ${redact(facts.location)}` : ', die kein Ziel nennt';
			return (
				`Statt einer Antwort der Bank kam eine Umleitung (HTTP ${facts.status})${where}. Ihr folgt der Node nicht: ` +
				`Die Anfrage enthält die PIN und ginge sonst an eine Adresse, die niemand eingetragen hat.${checkUrl}`
			);
		}
		case 'empty':
			return `Die Antwort der Bank ist leer (${frame}).${checkUrl}`;
		case 'html': {
			const title = facts.title ? ` mit dem Titel „${redact(facts.title)}“` : ' ohne Titel';
			return `Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite${title} (${frame}).${checkUrl}${seeLog}`;
		}
		case 'text': {
			const quote = facts.quote ? `: „${redact(facts.quote)}“` : '';
			return `Die Bank hat nicht mit einer FinTS-Nachricht geantwortet, sondern mit Text, der nicht Base64-kodiert ist${quote} (${frame}).${checkUrl}${seeLog}`;
		}
		case 'data':
			return `Die Bank hat nicht mit einer FinTS-Nachricht geantwortet: Was ankam, ist Base64-kodiert, beginnt aber nicht mit einem Nachrichtenkopf (${frame}).${checkUrl}${seeLog}`;
		case 'plain':
			return `Die Bank hat eine FinTS-Nachricht geschickt, die nicht Base64-kodiert ist (${frame}); so kann die Bibliothek lib-fints sie nicht lesen.`;
		default: {
			const segments = message.segments === 1 ? '1 Segment' : `${count(message.segments || 0)} Segmente`;
			return (
				`Die FinTS-Nachricht der Bank lässt sich nicht lesen. ${describeMessage(message)} (${frame}, ${segments}). ` +
				`Meldung der Bibliothek lib-fints: ${reason}. ` +
				'Mit der Option „FinTS-Nachrichten ins Node-RED-Log schreiben“ im Bankzugang steht die Antwort im Log.'
			);
		}
	}
}

/**
 * Eine abgewiesene Antwort für die Debug-Ausgabe, ohne Steuerzeichen und höchstens 4000 Zeichen lang;
 * Base64-kodierte Daten erscheinen dekodiert. In Text und HTML bleiben lange Stücke aus dem Zeichenvorrat von
 * Base64 weg: Zitiert eine Fehlerseite die Anfrage, stünde darin die PIN in einer Form, die sich nicht
 * schwärzen lässt.
 */
function printable(body, kind) {
	let text = String(body);
	if (kind === 'data') {
		text = decodeBody(text);
	} else {
		text = text.replace(/[A-Za-z0-9+/=_-]{64,}/g, (run) => `[… ${count(run.length)} Zeichen ausgelassen …]`);
	}
	text = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]+/g, ' ');
	return text.length > 4000 ? `${text.slice(0, 4000)}\n[… gekürzt, ${count(text.length)} Zeichen …]` : text;
}

module.exports = { watchAnswers, unreadableAnswer, exchangeFailed, inspectAnswer, describeAnswer, refusal };
