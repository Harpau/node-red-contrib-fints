'use strict';

/**
 * Fehler mit maschinenlesbarem Code. Codes:
 *   CONFIG            Angaben im Bankzugang oder in der Nachricht fehlen, sind ungültig oder passen nicht zur Bank
 *   BANK              Die Bank hat den Auftrag abgelehnt (bankAnswers enthält die Rückmeldungen)
 *   AUTH_BLOCKED      Schutz vor PIN-Sperre: keine weiteren Anmeldeversuche
 *   APPROVAL_TIMEOUT  Freigabe in der App kam nicht rechtzeitig
 *   TAN_TIMEOUT       TAN wurde nicht rechtzeitig geliefert
 *   REQUEST           Bank nicht erreichbar oder Antwort nicht verständlich, auch Umsätze, die sich nicht lesen
 *                     lassen. Kam statt einer lesbaren FinTS-Nachricht etwas anderes an, sagt die Meldung, was
 *                     es war
 *   TIMEOUT           Bank hat nicht geantwortet, oder eine frühere Anfrage ist noch unbeantwortet
 *   ABORTED           Abruf wurde abgebrochen (Deploy, Node-RED-Stopp); endet still, ohne Fehlermeldung
 *   ACCOUNT           Konto nicht gefunden oder nicht eindeutig
 *   STORAGE           Der Stand des Bankzugangs lässt sich nicht lesen oder speichern, oder die Liste der
 *                     ausgegebenen Buchungen lässt sich nicht lesen; dann keine Anmeldung
 *
 * Kein FintsError, aber derselbe Platz in msg.fintsError.code:
 *   ERROR             Alles, was kein FintsError ist (etwa ein Fehler des Dateisystems); setzt nodes/fints-request.js
 *
 * Jeder Code außer ABORTED steht auch in der README und im Hilfetext von nodes/fints-request.html;
 * test/editor.test.js prüft das.
 */
class FintsError extends Error {
	constructor(code, message, extra) {
		super(message);
		this.name = 'FintsError';
		this.code = code;
		if (extra) {
			Object.assign(this, extra);
		}
	}
}

function formatAnswers(answers) {
	return (answers || [])
		.filter((a) => a && a.code >= 3000)
		.sort((a, b) => b.code - a.code)
		.map((a) => `[${a.code}] ${a.text}`)
		.join(' · ');
}

class BankError extends FintsError {
	constructor(operation, bankAnswers) {
		const details = formatAnswers(bankAnswers) || 'keine Begründung geliefert';
		super('BANK', `Die Bank hat „${operation}“ abgelehnt: ${details}`, {
			bankAnswers: (bankAnswers || []).map((a) => ({ code: a.code, text: a.text, params: a.params })),
		});
		this.name = 'BankError';
	}
}

module.exports = { FintsError, BankError, formatAnswers };
