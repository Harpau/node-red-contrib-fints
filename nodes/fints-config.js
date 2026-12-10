'use strict';

module.exports = function (RED) {
	const os = require('node:os');
	const path = require('node:path');
	const { BankSession } = require('../lib/session');
	const { JsonFileStore, safeFileId } = require('../lib/store');
	const loader = require('../lib/loader');
	const { stillConfigured } = require('../lib/red');
	const pkg = require('../package.json');

	function positiveInt(value) {
		const number = Number(value);
		return Number.isInteger(number) && number > 0 ? number : undefined;
	}

	function FintsConfigNode(n) {
		RED.nodes.createNode(this, n);
		const node = this;
		const credentials = node.credentials || {};

		// Bankparameter und bereits gesehene Buchungen liegen neben den Flows im Benutzerverzeichnis.
		node.stateDir = path.join(RED.settings.userDir || path.join(os.homedir(), '.node-red'), 'fints');

		node.session = new BankSession({
			// Bleibt über ein Deploy hinweg gleich: So wartet die neue Sitzung, falls die alte noch
			// eine Anfrage an die Bank offen hat.
			id: node.id,
			loadLib: loader.load,
			// Eine beschädigte Datei ist dort ein Fehler, kein Neuanfang: Mit ihr ginge sonst der Zähler der
			// Anmeldesperre stillschweigend verloren.
			store: new JsonFileStore(path.join(node.stateDir, `bank-${safeFileId(node.id)}.json`)),
			log: (level, text) => node[level](text),
			settings: {
				blz: String(n.blz || '').replace(/\s+/g, ''),
				url: String(n.url || '').trim(),
				productId: String(credentials.productId || '').trim(),
				productVersion: pkg.version,
				userId: String(credentials.userId || '').trim(),
				pin: credentials.pin || '',
				customerId: String(n.customerId || '').trim(),
				tanMethodId: positiveInt(n.tanMethodId),
				// NFC: Ein Umlaut aus zwei Zeichen (a und Trema, etwa aus einem Dateinamen unter macOS) käme bei der
				// Bank nicht als „ä“ an.
				tanMediaName: String(n.tanMediaName || '').trim().normalize('NFC'),
				approvalTimeout: positiveInt(n.approvalTimeout) || 300,
				debug: !!n.debug,
			},
		});

		node.on('close', function (removed, done) {
			node.session.close();
			// Nur wenn der Bankzugang wirklich gelöscht wurde. Node-RED meldet removed auch beim Deaktivieren;
			// dann müssen die Bankdaten und der Zähler der Anmeldesperre bleiben.
			if (removed && !stillConfigured(RED, node)) {
				try {
					node.session.forget();
				} catch (err) {
					node.warn(`Gespeicherte Bankdaten konnten nicht gelöscht werden: ${err.message}`);
				}
			}
			done();
		});
	}

	RED.nodes.registerType('fints-config', FintsConfigNode, {
		credentials: {
			productId: { type: 'text' },
			userId: { type: 'text' },
			pin: { type: 'password' },
		},
	});
};
