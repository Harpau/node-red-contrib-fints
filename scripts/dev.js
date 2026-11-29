#!/usr/bin/env node
'use strict';

/**
 * Startet ein lokales Node-RED zum Ausprobieren: npm run dev
 *
 * Die Nodes werden direkt aus dem Ordner nodes/ dieses Arbeitsverzeichnisses geladen; nach einer
 * Änderung genügt ein Neustart. Flows, Zugangsdaten und die vom Node gespeicherten Bankdaten liegen
 * in .node-red-dev/ – der Ordner steht in .gitignore und darf nie ins Repository.
 *
 * Der Editor ist nur von diesem Rechner aus erreichbar (127.0.0.1), weil er ohne Anmeldung läuft.
 * Port ändern: PORT=1890 npm run dev
 */

const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.join(__dirname, '..');
const userDir = path.join(root, '.node-red-dev');
const port = process.env.PORT || '1880';

let red;
try {
	red = require.resolve('node-red/red.js');
} catch (_err) {
	console.error('Node-RED ist nicht installiert. Bitte zuerst "npm ci" ausführen.');
	process.exit(1);
}

console.log(`Node-RED startet auf http://127.0.0.1:${port}/ – Daten in ${userDir}`);
console.log('Beispiel-Flow: im Editor über Import die Datei examples/Konten und Umsaetze abrufen.json laden.');

const child = spawn(
	process.execPath,
	[
		red,
		'--userDir', userDir,
		'--port', port,
		'--define', 'uiHost=127.0.0.1',
		'--define', `nodesDir=${path.join(root, 'nodes')}`,
	],
	{ stdio: 'inherit' },
);

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => child.kill(signal));
}
child.on('exit', (code) => process.exit(code === null ? 0 : code));
