'use strict';

// Prüft die Editor-Dateien (HTML) ohne Browser: Das Skript muss sich ausführen lassen, und zu jeder
// Eigenschaft muss es das passende Eingabefeld geben – ein Tippfehler in einer ID fiele sonst erst
// im Editor auf, weil der Wert dann stillschweigend nicht gespeichert wird.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pkg = require('../package.json');

function loadEditorFile(file) {
	const html = fs.readFileSync(path.join(__dirname, '..', 'nodes', file), 'utf8');
	const script = /<script type="text\/javascript">([\s\S]*?)<\/script>/.exec(html)[1];
	const registered = {};
	const RED = {
		nodes: { registerType: (type, definition) => (registered[type] = definition) },
		validators: {
			regex: (re) => (value) => re.test(value),
			number: () => (value) => value !== '' && !Number.isNaN(Number(value)),
		},
	};
	vm.runInNewContext(script, { RED, $: () => ({ on() {}, val() {}, toggle() {}, is() {} }) });
	const template = (name) => {
		const match = new RegExp(`<script type="text/html" data-template-name="${name}">([\\s\\S]*?)</script>`).exec(html);
		return match && match[1];
	};
	const help = (name) => new RegExp(`<script type="text/html" data-help-name="${name}">`).test(html);
	return { registered, template, help };
}

for (const [type, file] of Object.entries(pkg['node-red'].nodes)) {
	test(`${type}: Editor-Definition passt zu Formular und Laufzeit`, () => {
		assert.ok(fs.existsSync(path.join(__dirname, '..', file)), `${file} fehlt`);
		const { registered, template, help } = loadEditorFile(path.basename(file).replace(/\.js$/, '.html'));
		assert.deepEqual(Object.keys(registered), [type]);
		const definition = registered[type];
		const form = template(type);
		assert.ok(form, 'Formular fehlt');
		assert.ok(help(type), 'Hilfetext fehlt');

		const prefix = definition.category === 'config' ? 'node-config-input-' : 'node-input-';
		const fields = [...Object.keys(definition.defaults), ...Object.keys(definition.credentials || {})];
		for (const field of fields) {
			assert.ok(form.includes(`id="${prefix}${field}"`), `Eingabefeld für „${field}“ fehlt`);
		}
		// Umgekehrt: kein Eingabefeld ohne Eigenschaft
		const ids = [...form.matchAll(new RegExp(`id="${prefix}([^"]+)"`, 'g'))].map((m) => m[1]);
		assert.deepEqual(ids.sort(), [...fields].sort());

		// Die Laufzeit registriert denselben Typ mit denselben Credentials
		let runtimeType;
		let runtimeOptions;
		require(path.join('..', file))({
			nodes: { registerType: (name, _ctor, options) => ((runtimeType = name), (runtimeOptions = options)) },
			settings: {},
			util: {},
		});
		assert.equal(runtimeType, type);
		assert.deepEqual(Object.keys((runtimeOptions && runtimeOptions.credentials) || {}).sort(), Object.keys(definition.credentials || {}).sort());
	});
}

test('fints-config: Eingabeprüfung für BLZ, URL und Zahlenfelder', () => {
	const { defaults } = loadEditorFile('fints-config.html').registered['fints-config'];
	assert.equal(defaults.blz.validate('70093400'), true);
	assert.equal(defaults.blz.validate(' 70093400 '), true);
	assert.equal(defaults.blz.validate('7009340'), false);
	assert.equal(defaults.blz.validate('7009340a'), false);
	assert.equal(defaults.url.validate('https://fints2.atruvia.de/cgi-bin/hbciservlet'), true);
	assert.equal(defaults.url.validate('http://fints2.atruvia.de/cgi-bin/hbciservlet'), false, 'nur verschlüsselt');
	assert.equal(defaults.url.validate('fints2.atruvia.de'), false);
	assert.equal(defaults.tanMethodId.validate(''), true);
	assert.equal(defaults.tanMethodId.validate('946'), true);
	assert.equal(defaults.tanMethodId.validate('SecureGo'), false);
	assert.equal(defaults.approvalTimeout.validate('300'), true);
	assert.equal(defaults.approvalTimeout.validate('10'), true);
	assert.equal(defaults.approvalTimeout.validate('9'), false, 'die Laufzeit wartet mindestens 10 Sekunden');
	assert.equal(defaults.approvalTimeout.validate('0'), false);
	assert.equal(defaults.approvalTimeout.validate(''), false);
});

test('fints-request: Beschriftung und Vorgaben', () => {
	const definition = loadEditorFile('fints-request.html').registered['fints-request'];
	assert.equal(definition.inputs, 1);
	assert.equal(definition.outputs, 2);
	assert.equal(definition.outputLabels.length, 2);
	assert.equal(definition.defaults.bank.type, 'fints-config');
	assert.equal(definition.label.call({ operation: 'transactions' }), 'FinTS Umsätze');
	assert.equal(definition.label.call({ operation: 'balance' }), 'FinTS Kontostand');
	assert.equal(definition.label.call({ name: 'Girokonto', operation: 'balance' }), 'Girokonto');
	assert.equal(definition.defaults.days.validate('30'), true);
	assert.equal(definition.defaults.days.validate('dreißig'), false);
});

test('Fehlercodes: jeder Code aus dem Quelltext steht in der README, im Hilfetext und in lib/errors.js', () => {
	const root = path.join(__dirname, '..');
	// ERROR vergibt der Node für alles, was kein FintsError ist; test/nodes.test.js prüft das.
	const codes = new Set(['ERROR']);
	for (const dir of ['lib', 'nodes']) {
		for (const file of fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.js'))) {
			const source = fs.readFileSync(path.join(root, dir, file), 'utf8');
			for (const match of source.matchAll(/(?:FintsError|super)\(\s*'([A-Z_]+)'/g)) {
				codes.add(match[1]);
			}
		}
	}
	for (const expected of ['CONFIG', 'BANK', 'AUTH_BLOCKED', 'TAN_TIMEOUT', 'ABORTED']) {
		assert.ok(codes.has(expected), `${expected} im Quelltext nicht gefunden – sucht der Test noch richtig?`);
	}
	codes.delete('ABORTED'); // Deploy oder Stopp: der Abruf endet still, ohne Fehlermeldung

	const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
	const html = fs.readFileSync(path.join(root, 'nodes', 'fints-request.html'), 'utf8');
	const help = /<script type="text\/html" data-help-name="fints-request">([\s\S]*?)<\/script>/.exec(html)[1];
	const errors = fs.readFileSync(path.join(root, 'lib', 'errors.js'), 'utf8');
	for (const code of codes) {
		assert.ok(readme.includes(`| \`${code}\` |`), `${code} fehlt in der Fehlertabelle der README`);
		assert.ok(help.includes(`<code>${code}</code>`), `${code} fehlt im Hilfetext des Nodes`);
		assert.match(errors, new RegExp(`^ \\* {3}${code} `, 'm'), `${code} fehlt in der Liste in lib/errors.js`);
	}
});

test('Beispiel-Flow: gültiges JSON, nur bekannte Node-Typen, keine Zugangsdaten', () => {
	const dir = path.join(__dirname, '..', 'examples');
	const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
	assert.ok(files.length > 0);
	for (const file of files) {
		const text = fs.readFileSync(path.join(dir, file), 'utf8');
		const flow = JSON.parse(text);
		const ids = new Set(flow.map((n) => n.id));
		assert.equal(ids.size, flow.length, 'IDs müssen eindeutig sein');
		// Nur Nodes, die Node-RED selbst mitbringt, und die eigenen: Das Beispiel soll sich ohne weiteres Paket importieren lassen.
		const core = ['tab', 'inject', 'debug', 'catch', 'comment', 'function', 'template', 'http in', 'http response'];
		const known = new Set([...core, ...Object.keys(pkg['node-red'].nodes)]);
		for (const node of flow) {
			assert.ok(known.has(node.type), `unbekannter Typ ${node.type}`);
			for (const targets of node.wires || []) {
				for (const target of targets) {
					assert.ok(ids.has(target), `Verbindung zu unbekanntem Node ${target}`);
				}
			}
			if (node.type === 'fints-request') {
				assert.ok(ids.has(node.bank), 'Bankzugang fehlt im Beispiel');
			}
			assert.equal(node.credentials, undefined);
			if (node.type === 'fints-config') {
				// Kein Beispiel mit einer bestimmten Bank: Wer es importiert und nur seine Zugangsdaten einträgt,
				// würde sich sonst dort anmelden.
				assert.equal(node.blz, '', 'Bankleitzahl im Beispiel muss leer sein');
				assert.equal(node.url, '', 'FinTS-URL im Beispiel muss leer sein');
			}
		}
		assert.ok(!/"(pin|userId|productId)"/.test(text));
	}
});
