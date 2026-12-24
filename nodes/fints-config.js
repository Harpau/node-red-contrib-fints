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

	/**
	 * Eine Angabe aus dem Bankzugang, ohne Leerzeichen am Rand – die Bibliothek schickt sie auch so. NFC: Ein Umlaut
	 * aus zwei Zeichen (a und Trema, etwa aus einem Dateinamen unter macOS) käme bei der Bank nicht als „ä“ an.
	 */
	function text(value) {
		return String(value === undefined || value === null ? '' : value).trim().normalize('NFC');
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
				productId: text(credentials.productId),
				productVersion: pkg.version,
				userId: text(credentials.userId),
				pin: text(credentials.pin),
				customerId: text(n.customerId),
				tanMethodId: positiveInt(n.tanMethodId),
				tanMediaName: text(n.tanMediaName),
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

	// Für die Auswahl im Editor: welche TAN-Verfahren und TAN-Medien die Bank diesem Zugang erlaubt, soweit der
	// abgelegte Stand es weiß. Der Stand wird dafür nur gelesen. Bei der Bank meldet sich von hier aus nichts
	// an: Das liefe am Flow und an der Anmeldesperre vorbei. Zugangsdaten stehen nicht in der Antwort.
	RED.httpAdmin.get('/fints-config/:id/tan-methods', RED.auth.needsPermission('fints-config.read'), function (req, res) {
		const node = RED.nodes.getNode(req.params.id);
		res.set('Cache-Control', 'no-store');
		if (!node || node.type !== 'fints-config' || !node.session) {
			// noch nicht deployt, deaktiviert oder kein Bankzugang
			res.status(404).json({ error: 'not_found' });
			return;
		}
		try {
			res.json(node.session.tanOptions());
		} catch (err) {
			// Einen unlesbaren Stand behandelt tanOptions selbst; hier landet nur Unerwartetes.
			node.warn(`Die Auswahl der TAN-Verfahren ließ sich nicht ermitteln: ${err && err.message ? err.message : err}`);
			res.status(500).json({ error: 'unexpected' });
		}
	});
};
