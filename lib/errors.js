'use strict';

/**
 * Fehler mit maschinenlesbarem Code. Codes:
 *   CONFIG            Einstellungen fehlen oder passen nicht zur Bank
 *   BANK              Die Bank hat den Auftrag abgelehnt (bankAnswers enthält die Rückmeldungen)
 *   AUTH_BLOCKED      Schutz vor PIN-Sperre: keine weiteren Anmeldeversuche
 *   APPROVAL_TIMEOUT  Freigabe in der App kam nicht rechtzeitig
 *   TAN_TIMEOUT       TAN wurde nicht rechtzeitig geliefert
 *   REQUEST           Bank nicht erreichbar oder Antwort nicht verständlich
 *   TIMEOUT           Bank hat nicht geantwortet
 *   ABORTED           Abruf wurde abgebrochen (Deploy, Node-RED-Stopp)
 *   ACCOUNT           Konto nicht gefunden oder nicht eindeutig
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
