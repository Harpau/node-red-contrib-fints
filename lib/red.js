'use strict';

/**
 * Steht ein Node noch in der Konfiguration von Node-RED?
 *
 * Node-RED ruft `close` mit `removed = true` nicht nur für gelöschte Nodes auf, sondern auch, wenn ein
 * Node oder sein Tab nur deaktiviert wird. Wer bei `removed` seine Dateien löscht, löscht sie also auch
 * beim Deaktivieren. Beim Schließen gilt schon die neue Konfiguration: Ein deaktivierter Node steht noch
 * darin, ein gelöschter nicht.
 *
 * Ein Node in einem Subflow läuft je Instanz unter einer eigenen ID; in der Konfiguration steht er unter
 * der ID seiner Vorlage (`_alias`). Solange es die Vorlage gibt, gilt er als vorhanden.
 *
 * @param {object} RED
 * @param {{id: string, _alias?: string}} node
 */
function stillConfigured(RED, node) {
	let found = false;
	RED.nodes.eachNode((config) => {
		if (config.id === node.id || (node._alias && config.id === node._alias)) {
			found = true;
		}
	});
	return found;
}

module.exports = { stillConfigured };
