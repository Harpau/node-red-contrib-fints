'use strict';

/**
 * Signatur- und Verschlüsselungskopf einer ausgehenden FinTS-Nachricht so füllen, wie es für PIN/TAN üblich ist.
 *
 * lib-fints 1.6.0 weicht dort an vier Stellen von dem ab, was hbci4java (die Bibliothek hinter Hibiscus) und
 * python-fints schicken (beider Quelltexte gelesen am 10.12.2026):
 *   - Im Verschlüsselungskopf (HNVSK) fehlt die Kundensystem-ID: `+1+` statt `+1::0+`. Die Segmentdefinition
 *     der Bibliothek nennt das Element `partyID`, gesetzt wird `partyId`.
 *   - Die Schlüsselart im Schlüsselnamen dort ist `S` (Signierschlüssel) statt `V` (Chiffrierschlüssel).
 *   - Der Schlüssel dort besteht aus acht Ziffern `0` statt aus acht Null-Bytes.
 *   - Der Signaturkopf (HNSHK) nennt den Hashalgorithmus 3 statt 999.
 * Die Server der Atruvia nehmen das hin. Die HypoVereinsbank antwortete auf die erste signierte Nachricht
 * eines echten Zugangs mit einer HTML-Seite statt mit FinTS (Dezember 2026); ob es an diesen Stellen liegt,
 * ließ sich ohne echte Anmeldung nicht klären. Der Node schickt deshalb, was die anderen Programme schicken.
 *
 * Berichtigt wird der Text der fertigen Nachricht, unmittelbar bevor er hinausgeht (siehe withWatchedFetch
 * in lib/answer.js). Was schon stimmt, bleibt unverändert: Behebt eine spätere Fassung der Bibliothek eine der
 * Stellen selbst, ändert der Node dort nichts mehr. Eine Nachricht mit anderem Aufbau als erwartet – etwa
 * eine ohne Signatur – bleibt, wie sie ist.
 *
 * Die Nachricht enthält die PIN. Sie wird hier nur umgebaut: nichts davon gelangt in eine Meldung, ein Log
 * oder einen Fehlertext.
 */

// Beginn von Binärdaten: @Länge@
const BINARY_LEAD = /@(\d+)@/y;
const ZERO_KEY = '\0'.repeat(8);

/**
 * Teilt einen Text an einem Trennzeichen. Ein Trennzeichen zählt nicht, wenn ein Fragezeichen es maskiert
 * oder wenn es in Binärdaten steht.
 * @returns {string[]} alle Teile, auch leere
 */
function split(text, separator) {
	const parts = [];
	let start = 0;
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		if (char === '?') {
			index += 1; // das nächste Zeichen ist maskiert
		} else if (char === '@') {
			BINARY_LEAD.lastIndex = index;
			const lead = BINARY_LEAD.exec(text);
			if (lead) {
				index += lead[0].length - 1 + Number(lead[1]);
			}
		} else if (char === separator) {
			parts.push(text.slice(start, index));
			start = index + 1;
		}
	}
	parts.push(text.slice(start));
	return parts;
}

/** Der Signaturkopf: Hashalgorithmus 999. Gibt den Kopf und die Kundensystem-ID darin zurück. */
function standardSignatureHead(segment, changes) {
	const elements = split(segment, '+');
	// Kopf, Sicherheitsprofil, Sicherheitsfunktion, Kontrollreferenz, Bereich, Rolle, Sicherheitsidentifikation,
	// Referenznummer, Datum und Uhrzeit, Hashalgorithmus, Signaturalgorithmus, Schlüsselname
	if (elements.length < 12) {
		return { segment };
	}
	const systemId = split(elements[6], ':')[2];
	const hash = split(elements[9], ':');
	if (hash.length >= 3 && hash[1] !== '999') {
		hash[1] = '999';
		elements[9] = hash.join(':');
		changes.add('Hashalgorithmus 999 im Signaturkopf');
	}
	return { segment: elements.join('+'), systemId };
}

/** Der Verschlüsselungskopf: Kundensystem-ID, Schlüssel aus Null-Bytes, Schlüsselart V. */
function standardEncryptionHead(segment, systemId, changes) {
	const elements = split(segment, '+');
	// Kopf, Sicherheitsprofil, Sicherheitsfunktion, Rolle, Sicherheitsidentifikation, Datum und Uhrzeit,
	// Verschlüsselungsalgorithmus, Schlüsselname, Komprimierung
	if (elements.length < 9) {
		return segment;
	}
	const party = split(elements[4], ':');
	if (!party[2]) {
		elements[4] = `${party[0]}:${party[1] || ''}:${systemId || '0'}`;
		changes.add('Kundensystem-ID im Verschlüsselungskopf');
	}
	const algorithm = split(elements[6], ':');
	if (algorithm[3] === '@8@00000000') {
		algorithm[3] = `@8@${ZERO_KEY}`;
		elements[6] = algorithm.join(':');
		changes.add('Schlüssel aus Null-Bytes im Verschlüsselungskopf');
	}
	const key = split(elements[7], ':');
	// Bankkennung (Land, Bankleitzahl), Benutzerkennung, Schlüsselart, Schlüsselnummer, Schlüsselversion
	if (key.length === 6 && key[3] === 'S') {
		key[3] = 'V';
		elements[7] = key.join(':');
		changes.add('Schlüsselart V im Verschlüsselungskopf');
	}
	return elements.join('+');
}

/**
 * @param {string} message die fertige Nachricht, ein Zeichen je Byte
 * @returns {{message: string, changes: string[]}} die Nachricht mit berichtigten Köpfen und was geändert
 *   wurde. Ohne Änderung ist es dieselbe Nachricht.
 */
function standardEnvelope(message) {
	const unchanged = { message, changes: [] };
	// Nachrichtenkopf, Verschlüsselungskopf, verschlüsselte Daten, Nachrichtenende – und nichts dahinter
	const segments = split(message, "'");
	if (segments.length !== 5 || segments[4] !== '') {
		return unchanged;
	}
	const [head, encryptionHead, sealed, tail] = segments;
	const lead = /^HNVSD:\d{1,3}:\d{1,3}\+@(\d+)@/.exec(sealed);
	const length = /^(HNHBK:\d{1,3}:\d{1,3}\+)(\d{12})(\+.*)$/s.exec(head);
	if (!lead || !length || !encryptionHead.startsWith('HNVSK:') || !tail.startsWith('HNHBS:')) {
		return unchanged;
	}
	const data = sealed.slice(lead[0].length);
	if (data.length !== Number(lead[1])) {
		return unchanged;
	}

	const changes = new Set();
	let systemId;
	const inner = split(data, "'").map((segment) => {
		if (!segment.startsWith('HNSHK:')) {
			return segment;
		}
		const signature = standardSignatureHead(segment, changes);
		systemId = systemId === undefined ? signature.systemId : systemId;
		return signature.segment;
	});
	const newEncryptionHead = standardEncryptionHead(encryptionHead, systemId, changes);
	if (changes.size === 0) {
		return unchanged;
	}
	const newData = inner.join("'");
	const newSealed = `${sealed.slice(0, sealed.indexOf('+') + 1)}@${newData.length}@${newData}`;
	const rest = `'${newEncryptionHead}'${newSealed}'${tail}'`;
	// Die Länge der ganzen Nachricht steht zwölfstellig im Nachrichtenkopf; ihre eigene Länge ändert sich nicht.
	const total = head.length + rest.length;
	const newHead = `${length[1]}${String(total).padStart(12, '0')}${length[3]}`;
	return { message: newHead + rest, changes: [...changes] };
}

module.exports = { standardEnvelope };
