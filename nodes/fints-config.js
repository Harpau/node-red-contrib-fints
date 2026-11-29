'use strict';

module.exports = function (RED) {
	const os = require('node:os');
	const path = require('node:path');
	const { BankSession } = require('../lib/session');
	const { JsonFileStore, safeFileId } = require('../lib/store');
	const loader = require('../lib/loader');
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
				tanMediaName: String(n.tanMediaName || '').trim(),
				approvalTimeout: positiveInt(n.approvalTimeout) || 300,
				debug: !!n.debug,
			},
		});

		node.on('close', function (removed, done) {
			node.session.close();
			if (removed) {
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
