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

/**
 * @param {string} file
 * @param {object} [page] die Seite, in der das Skript läuft: $ (jQuery) und configNodes, die Konfigurationsknoten
 *   im Editor. Ohne Angabe genügt, was zum Laden des Skripts nötig ist.
 */
function loadEditorFile(file, page = {}) {
	const html = fs.readFileSync(path.join(__dirname, '..', 'nodes', file), 'utf8');
	const script = /<script type="text\/javascript">([\s\S]*?)<\/script>/.exec(html)[1];
	const registered = {};
	const RED = {
		nodes: {
			registerType: (type, definition) => (registered[type] = definition),
			eachConfig: (callback) => (page.configNodes || []).forEach((node) => callback(node)),
		},
		validators: {
			regex: (re) => (value) => re.test(value),
			number: () => (value) => value !== '' && !Number.isNaN(Number(value)),
		},
	};
	vm.runInNewContext(script, { RED, $: page.$ || (() => ({ on() {}, val() {}, toggle() {}, is() {} })) });
	const template = (name) => {
		const match = new RegExp(`<script type="text/html" data-template-name="${name}">([\\s\\S]*?)</script>`).exec(html);
		return match && match[1];
	};
	const help = (name) => new RegExp(`<script type="text/html" data-help-name="${name}">`).test(html);
	return { registered, template, help, script };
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
		const runtime = loadRuntime(file);
		assert.equal(runtime.type, type);
		assert.deepEqual(Object.keys((runtime.options && runtime.options.credentials) || {}).sort(), Object.keys(definition.credentials || {}).sort());
	});
}

/** Lädt die Laufzeit-Datei eines Nodes und hält fest, was sie bei Node-RED anmeldet. */
function loadRuntime(file) {
	const runtime = { routes: [] };
	require(path.join('..', file))({
		nodes: { registerType: (name, _ctor, options) => ((runtime.type = name), (runtime.options = options)) },
		settings: {},
		util: {},
		auth: { needsPermission: (permission) => ({ permission }) },
		httpAdmin: { get: (route, ...handlers) => runtime.routes.push({ method: 'get', route, handlers }) },
	});
	return runtime;
}

test('fints-config: Der Admin-Endpunkt für die Auswahl verlangt eine Berechtigung, und es gibt nur diesen einen', () => {
	const { routes } = loadRuntime('nodes/fints-config.js');
	assert.deepEqual(routes.map((r) => `${r.method} ${r.route}`), ['get /fints-config/:id/tan-methods']);
	// Lesend: Wer in Node-RED nur lesen darf, bekommt die Auswahl; ohne Anmeldung am Editor bekommt sie niemand.
	assert.deepEqual(routes[0].handlers[0], { permission: 'fints-config.read' });
	assert.equal(typeof routes[0].handlers[1], 'function');
	assert.equal(routes[0].handlers.length, 2);
});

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
	assert.match(defaults.approvalTimeout.validate('9', {}), /mindestens 10 Sekunden/, 'Node-RED zeigt den Text als Hinweis');
});

test('Pflichtfelder: Der Dialog markiert sie, und die Meldungen nennen sie, wie sie im Formular heißen', () => {
	for (const [type, file] of [['fints-config', 'fints-config.html'], ['fints-request', 'fints-request.html']]) {
		const { registered, template } = loadEditorFile(file);
		const { defaults, credentials = {}, category } = registered[type];
		const prefix = category === 'config' ? 'node-config-input-' : 'node-input-';
		const fields = Object.entries({ ...defaults, ...credentials });
		const checked = fields.filter(([, field]) => field.required || field.validate);
		for (const [name, { label }] of checked) {
			const shown = new RegExp(`<label for="${prefix}${name}"><i [^>]*></i> ([^<]+)</label>`).exec(template(type));
			assert.equal(label, shown && shown[1], name);
		}
		assert.deepEqual(
			fields.filter(([, field]) => field.required).map(([name]) => name),
			type === 'fints-config' ? ['blz', 'url', 'productId', 'userId', 'pin'] : ['bank'],
		);
	}
});

test('Die Debug-Option sagt, dass Kontodaten ins Log kommen, im Formular und in der Hilfe', () => {
	const { template, help } = loadEditorFile('fints-config.html');
	assert.match(template('fints-config'), /Im Log stehen dann auch Kontonummern, Namen und Umsätze/);
	assert.ok(help('fints-config'));
	const html = fs.readFileSync(path.join(__dirname, '..', 'nodes', 'fints-config.html'), 'utf8');
	assert.match(html.slice(html.indexOf('data-help-name')), /<dt>FinTS-Nachrichten ins Node-RED-Log schreiben<\/dt>/);
});

// ---------------------------------------------------------------- Dialog des Bankzugangs
//
// Ein kleines Stück jQuery und DOM, gerade so viel, wie das Skript des Bankzugangs benutzt. Damit lässt sich
// ohne Browser prüfen, was der Dialog aus den Antworten von Node-RED macht: was er einträgt, was er zur Auswahl
// stellt und dass die freie Eingabe bleibt. Wie es aussieht, zeigt nur ein Browser.

/**
 * @param {object} [responses] Antworten von Node-RED je Adresse; für jede andere Adresse scheitert die Anfrage,
 *   wie bei einem Bankzugang, der noch nicht deployt ist (404)
 */
function fakePage(responses = {}) {
	const form = loadEditorFile('fints-config.html').template('fints-config');
	const blank = (tag, visible = true) => ({ tag, value: tag === 'select' ? null : '', text: '', visible, children: [], handlers: {} });
	const elements = new Map();
	for (const match of form.matchAll(/<(input|select|div)\b([^>]*)>/g)) {
		const id = /\bid="([^"]+)"/.exec(match[2]);
		if (id) {
			elements.set(id[1], blank(match[1], !/display:\s*none/.test(match[2])));
		}
	}
	const wrap = (element) => {
		const api = {
			element,
			val(...args) {
				if (args.length === 0) {
					return element.value;
				}
				const value = String(args[0]);
				// Eine Auswahl nimmt nur an, was sie als Eintrag hat – wie im Browser.
				element.value = element.tag !== 'select' || element.children.some((o) => o.value === value) ? value : null;
				return api;
			},
			text(...args) {
				if (args.length === 0) {
					return element.text;
				}
				element.text = String(args[0]);
				return api;
			},
			show: () => ((element.visible = true), api),
			hide: () => ((element.visible = false), api),
			toggle: (on) => ((element.visible = !!on), api),
			empty: () => ((element.children = []), (element.value = element.tag === 'select' ? null : element.value), api),
			append(child) {
				element.children.push(child.element);
				if (element.tag === 'select' && element.value === null) {
					element.value = child.element.value; // ohne Wahl zeigt der Browser den ersten Eintrag
				}
				return api;
			},
			on: (event, handler) => ((element.handlers[event] = [...(element.handlers[event] || []), handler]), api),
			trigger: (event) => ((element.handlers[event] || []).forEach((handler) => handler.call(element)), api),
		};
		return api;
	};
	const requested = [];
	const $ = (selector) => {
		if (selector === '<option></option>') {
			return wrap(blank('option'));
		}
		const element = /^#/.test(selector) && elements.get(selector.slice(1));
		assert.ok(element, `Das Skript sucht „${selector}“; im Formular gibt es das nicht`);
		return wrap(element);
	};
	$.getJSON = (url) => {
		requested.push(url);
		const handlers = { done: [], always: [] };
		const request = { done: (fn) => (handlers.done.push(fn), request), always: (fn) => (handlers.always.push(fn), request) };
		setImmediate(() => {
			if (Object.hasOwn(responses, url)) {
				handlers.done.forEach((fn) => fn(JSON.parse(JSON.stringify(responses[url]))));
			}
			handlers.always.forEach((fn) => fn());
		});
		return request;
	};
	const el = (id) => {
		assert.ok(elements.has(id), `kein Element ${id}`);
		return elements.get(id);
	};
	return {
		$,
		el,
		requested,
		/** Was im Dialog zu sehen ist: Wert des Felds oder der Auswahl, null, wenn das Element verborgen ist. */
		shown: (id) => (el(id).visible ? el(id).value : null),
		options: (id) => el(id).children.map((o) => [o.value, o.text]),
		/** Der Nutzer wählt einen Eintrag oder tippt in ein Feld. */
		enter: (id, value) => wrap(el(id)).val(value).trigger('change'),
		settle: () => new Promise((resolve) => setImmediate(() => setImmediate(resolve))),
	};
}

/** Öffnet den Dialog eines Bankzugangs wie der Editor: Felder füllen, dann oneditprepare. */
async function openBankDialog({ node = {}, credentials = {}, configNodes = [], responses = {} } = {}) {
	const page = fakePage(responses);
	const self = { id: 'dieser', type: 'fints-config', name: '', blz: '', tanMethodId: '', tanMediaName: '', ...node };
	const definition = loadEditorFile('fints-config.html', { $: page.$, configNodes: [...configNodes, self] }).registered['fints-config'];
	for (const field of ['blz', 'tanMethodId', 'tanMediaName']) {
		page.el(`node-config-input-${field}`).value = String(self[field]);
	}
	page.el('node-config-input-productId').value = credentials.productId || '';
	definition.oneditprepare.call(self);
	return page;
}

const PRODUCT = 'node-config-input-productId';
const PRODUCT_CHOICE = 'fints-config-productId-choice';
const PRODUCT_NOTE = 'fints-config-productId-note';

test('Bankzugang, Produkt-ID: vorbelegt, wenn alle anderen Bankzugänge dieselbe tragen', async () => {
	const page = await openBankDialog({
		configNodes: [
			// in dieser Sitzung des Editors schon geöffnet oder angelegt: Der Wert steht im Editor
			{ id: 'vr', type: 'fints-config', name: 'VR-Bank', credentials: { productId: 'ABC123', userId: 'geheim', has_pin: true } },
			// noch nicht geöffnet: Node-RED liefert den Wert
			{ id: 'hvb', type: 'fints-config', name: '', blz: '70020270' },
			// ein fremder Konfigurationsknoten geht den Dialog nichts an
			{ id: 'mqtt', type: 'mqtt-broker', credentials: { productId: 'FREMD' } },
		],
		responses: { 'credentials/fints-config/hvb': { productId: ' ABC123 ', userId: 'auch-geheim', has_pin: true } },
	});
	assert.equal(page.shown(PRODUCT), '', 'bis die Antwort da ist, bleibt das Feld leer');
	await page.settle();

	assert.equal(page.shown(PRODUCT), 'ABC123');
	assert.equal(page.el(PRODUCT_NOTE).visible, true);
	assert.match(page.el(PRODUCT_NOTE).text, /^Übernommen aus: VR-Bank, FinTS 70020270\./);
	assert.equal(page.shown(PRODUCT_CHOICE), null, 'nichts zu wählen');
	assert.deepEqual(page.requested.filter((url) => url.startsWith('credentials/')), ['credentials/fints-config/hvb'], 'nur für den Bankzugang, dessen Wert der Editor noch nicht kennt');
	assert.ok(!JSON.stringify([...page.requested, page.el(PRODUCT_NOTE).text]).includes('geheim'), 'von den anderen Bankzugängen zählt nur die Produkt-ID');

	// Das Feld bleibt frei überschreibbar.
	page.enter(PRODUCT, 'EIGENE');
	assert.equal(page.shown(PRODUCT), 'EIGENE');
});

test('Bankzugang, Produkt-ID: bei verschiedenen Produkt-IDs eine Auswahl statt einer Vorbelegung', async () => {
	const page = await openBankDialog({
		configNodes: [
			{ id: 'a', type: 'fints-config', name: 'Erste', credentials: { productId: 'AAA' } },
			{ id: 'b', type: 'fints-config', name: 'Zweite', credentials: { productId: 'BBB' } },
			{ id: 'c', type: 'fints-config', name: 'Dritte', credentials: { productId: 'AAA' } },
			{ id: 'd', type: 'fints-config', name: 'ohne', credentials: { productId: '' } },
		],
	});
	await page.settle();

	assert.equal(page.shown(PRODUCT), '', 'welche gemeint ist, weiß der Dialog nicht');
	assert.equal(page.el(PRODUCT_NOTE).visible, false);
	assert.deepEqual(page.options(PRODUCT_CHOICE), [
		['', 'übernehmen aus …'],
		['AAA', 'Erste, Dritte: AAA'],
		['BBB', 'Zweite: BBB'],
	]);
	assert.equal(page.shown(PRODUCT_CHOICE), '');

	page.enter(PRODUCT_CHOICE, 'BBB');
	assert.equal(page.shown(PRODUCT), 'BBB');
	assert.equal(page.shown(PRODUCT_CHOICE), '', 'die Auswahl steht wieder auf ihrem ersten Eintrag');
});

test('Bankzugang, Produkt-ID: Was schon im Feld steht, bleibt', async () => {
	const others = [{ id: 'a', type: 'fints-config', name: 'Erste', credentials: { productId: 'AAA' } }];

	// dieselbe wie überall: nichts anzubieten
	const same = await openBankDialog({ credentials: { productId: 'AAA' }, configNodes: others });
	await same.settle();
	assert.equal(same.shown(PRODUCT), 'AAA');
	assert.equal(same.shown(PRODUCT_CHOICE), null);
	assert.equal(same.el(PRODUCT_NOTE).visible, false);

	// eine andere: Sie bleibt stehen, die vorhandene steht zur Auswahl
	const different = await openBankDialog({ credentials: { productId: 'XYZ' }, configNodes: others });
	await different.settle();
	assert.equal(different.shown(PRODUCT), 'XYZ');
	assert.deepEqual(different.options(PRODUCT_CHOICE).map((o) => o[0]), ['', 'AAA']);

	// Wer schneller tippt, als Node-RED antwortet, wird nicht überschrieben.
	const typing = await openBankDialog({ configNodes: [{ id: 'a', type: 'fints-config', name: 'Erste' }], responses: { 'credentials/fints-config/a': { productId: 'AAA' } } });
	typing.enter(PRODUCT, 'SELBST');
	await typing.settle();
	assert.equal(typing.shown(PRODUCT), 'SELBST');

	// Der erste Bankzugang, oder Node-RED gibt die Zugangsdaten der anderen nicht heraus: Es bleibt beim leeren Feld.
	for (const configNodes of [[], [{ id: 'a', type: 'fints-config', name: 'Erste' }]]) {
		const alone = await openBankDialog({ configNodes });
		await alone.settle();
		assert.equal(alone.shown(PRODUCT), '');
		assert.equal(alone.shown(PRODUCT_CHOICE), null);
		assert.equal(alone.el(PRODUCT_NOTE).visible, false);
	}
});

const METHOD = 'node-config-input-tanMethodId';
const METHOD_CHOICE = 'fints-config-tanMethod-choice';
const MEDIA = 'node-config-input-tanMediaName';
const MEDIA_CHOICE = 'fints-config-tanMedia-choice';
const TAN_HINT = 'fints-config-tan-hint';
const OTHER = '__andere__';
// at: eine Uhrzeit, die auch in Tokio und New York auf den 10.12. fällt
const tanMethodsOf = (answer) => ({ 'fints-config/dieser/tan-methods': { blz: '70093400', complete: false, automatic: null, at: '2026-12-10T10:05:00.000Z', bankName: 'Testbank', ...answer } });
const SMART = { id: 962, name: 'Smart-TAN plus manuell', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] };
const OPTISCH = { id: 972, name: 'Smart-TAN plus optisch', decoupled: false, tanMediaRequirement: 'none', tanMedia: [] };
const PUSH = { id: 923, name: 'pushTAN 2.0', decoupled: true, tanMediaRequirement: 'required', tanMedia: [] };

test('Bankzugang, TAN-Verfahren: vor dem ersten Abruf bleiben die Felder, wie sie sind, und ein Hinweis sagt, wann die Auswahl kommt', async () => {
	// Ein Bankzugang, der noch nicht deployt ist: Node-RED kennt ihn nicht und antwortet mit 404.
	for (const responses of [{}, tanMethodsOf({ tanMethods: [] })]) {
		const page = await openBankDialog({ node: { blz: '70093400', tanMethodId: '946', tanMediaName: 'Alle Geräte' }, responses });
		assert.equal(page.el(TAN_HINT).visible, false, 'solange Node-RED nicht geantwortet hat, steht da kein Hinweis');
		await page.settle();
		assert.deepEqual(page.requested, ['fints-config/dieser/tan-methods']);
		assert.equal(page.shown(METHOD), '946');
		assert.equal(page.shown(MEDIA), 'Alle Geräte');
		assert.equal(page.shown(METHOD_CHOICE), null);
		assert.equal(page.shown(MEDIA_CHOICE), null);
		assert.equal(page.el(TAN_HINT).visible, true);
		assert.match(page.el(TAN_HINT).text, /steht hier zur Auswahl, sobald der Bankzugang deployt und ein Abruf gelaufen ist/);
	}
});

test('Bankzugang, TAN-Verfahren: mehrere erlaubte Verfahren stehen zur Auswahl, die Wahl landet im Feld', async () => {
	const page = await openBankDialog({ node: { blz: '70093400' }, responses: tanMethodsOf({ tanMethods: [SMART, OPTISCH] }) });
	await page.settle();

	assert.deepEqual(page.options(METHOD_CHOICE), [
		['', 'nicht festlegen: nicht eindeutig, bitte wählen'],
		['962', '962 – Smart-TAN plus manuell (TAN-Eingabe)'],
		['972', '972 – Smart-TAN plus optisch (TAN-Eingabe)'],
		[OTHER, 'andere Nummer …'],
	]);
	assert.equal(page.shown(METHOD_CHOICE), '');
	assert.equal(page.shown(METHOD), null, 'das Feld tritt hinter die Auswahl zurück');
	assert.match(page.el(TAN_HINT).text, /^Auswahl nach den Angaben der Bank \(Testbank\) vom 10\.12\.2026, \d\d:05 Uhr; die Erstanmeldung ist noch nicht abgeschlossen\./);
	assert.match(page.el(TAN_HINT).text, /keines ist eindeutig: bitte eines wählen\.$/);

	page.enter(METHOD_CHOICE, '972');
	assert.equal(page.el(METHOD).value, '972', 'gespeichert wird, was im Feld steht');
	assert.equal(page.shown(METHOD), null);
	assert.match(page.el(TAN_HINT).text, /Für „Smart-TAN plus optisch“ lässt die Bank kein TAN-Medium zu; das Feld bleibt leer\.$/);
	assert.equal(page.shown(MEDIA), '', 'ohne Namen von der Bank bleibt das Feld für das TAN-Medium, wie es ist');
	assert.equal(page.shown(MEDIA_CHOICE), null);

	// Freie Eingabe: „andere Nummer“ gibt das Feld frei.
	page.enter(METHOD_CHOICE, OTHER);
	assert.equal(page.shown(METHOD), '972');
	page.enter(METHOD, '999');
	assert.match(page.el(TAN_HINT).text, /Das TAN-Verfahren 999 nennt die Bank für diesen Zugang nicht\.$/);

	// Wieder geöffnet, mit einer Nummer, die die Bank nicht nennt: Sie bleibt im Feld stehen.
	const reopened = await openBankDialog({ node: { blz: '70093400', tanMethodId: '999' }, responses: tanMethodsOf({ tanMethods: [SMART, OPTISCH] }) });
	await reopened.settle();
	assert.equal(reopened.shown(METHOD_CHOICE), OTHER);
	assert.equal(reopened.shown(METHOD), '999');
});

test('Bankzugang, TAN-Medium wie bei der Sparkasse: erst der Hinweis auf die Pflichtangabe, nach der Erstanmeldung die Namen der Bank', async () => {
	// Nach dem ersten Abruf, der mit CONFIG endete: Das Verfahren ist bekannt, seine TAN-Medien noch nicht.
	const before = await openBankDialog({ node: { blz: '70093400' }, responses: tanMethodsOf({ automatic: 923, tanMethods: [PUSH] }) });
	await before.settle();
	assert.deepEqual(before.options(METHOD_CHOICE)[0], ['', 'nicht festlegen: der Node nimmt 923 – pushTAN 2.0 (Freigabe in der App)']);
	assert.equal(before.shown(MEDIA), '', 'einzutragen ist die Bezeichnung von Hand');
	assert.equal(before.shown(MEDIA_CHOICE), null);
	assert.match(before.el(TAN_HINT).text, /„pushTAN 2\.0“ verlangt die Bezeichnung eines TAN-Mediums\. Welche Bezeichnungen es gibt, nennt die Bank erst nach der ersten gelungenen Anmeldung mit dem Verfahren; Sparkassen führen für pushTAN in der Regel „Alle Geräte“\.$/);

	// Nach der Erstanmeldung nennt die Bank ihre TAN-Medien.
	const listed = { ...PUSH, tanMedia: ['Alle Geräte', 'Tablet'] };
	const after = await openBankDialog({ node: { blz: '70093400', tanMediaName: 'Alle Geräte' }, responses: tanMethodsOf({ complete: true, automatic: 923, tanMethods: [listed] }) });
	await after.settle();
	assert.deepEqual(after.options(MEDIA_CHOICE), [
		['', 'nicht festlegen'],
		['Alle Geräte', 'Alle Geräte'],
		['Tablet', 'Tablet'],
		[OTHER, 'andere Bezeichnung …'],
	]);
	assert.equal(after.shown(MEDIA_CHOICE), 'Alle Geräte');
	assert.equal(after.shown(MEDIA), null);
	assert.match(after.el(TAN_HINT).text, /vom 10\.12\.2026, \d\d:05 Uhr\. „pushTAN 2\.0“ verlangt die Bezeichnung eines TAN-Mediums\.$/);

	after.enter(MEDIA_CHOICE, 'Tablet');
	assert.equal(after.el(MEDIA).value, 'Tablet');
	after.enter(MEDIA_CHOICE, OTHER);
	assert.equal(after.shown(MEDIA), 'Tablet', 'freie Eingabe');
	after.enter(MEDIA, 'Erikas Handy');
	assert.equal(after.el(MEDIA).value, 'Erikas Handy');

	// Genau ein Name: Ohne Eintrag nimmt der Node ihn selbst.
	const single = await openBankDialog({ node: { blz: '70093400' }, responses: tanMethodsOf({ complete: true, automatic: 923, tanMethods: [{ ...PUSH, tanMedia: ['Alle Geräte'] }] }) });
	await single.settle();
	assert.deepEqual(single.options(MEDIA_CHOICE)[0], ['', 'nicht festlegen: der Node nimmt „Alle Geräte“']);
	assert.equal(single.shown(MEDIA_CHOICE), '');
});

test('Bankzugang, TAN-Verfahren: Die Auswahl gilt nur der Bankleitzahl, für die sie abgelegt ist', async () => {
	// Im Dialog steht schon eine andere Bank als deployt.
	const page = await openBankDialog({ node: { blz: '70020270', tanMethodId: '904' }, responses: tanMethodsOf({ automatic: 923, tanMethods: [PUSH] }) });
	await page.settle();
	assert.equal(page.shown(METHOD_CHOICE), null);
	assert.equal(page.shown(METHOD), '904');
	assert.match(page.el(TAN_HINT).text, /sobald der Bankzugang deployt und ein Abruf gelaufen ist/);

	page.enter('node-config-input-blz', ' 70093400 ');
	assert.equal(page.shown(METHOD_CHOICE), OTHER, 'mit der deployten Bankleitzahl steht die Auswahl da; 904 nennt diese Bank nicht');
	assert.equal(page.shown(METHOD), '904');
});

test('Bankzugang: Was von der Bank stammt, kommt nur als Text in den Dialog', () => {
	const { script } = loadEditorFile('fints-config.html');
	assert.ok(!/\.html\(/.test(script), 'kein .html()');
	assert.deepEqual([...script.matchAll(/\$\('<[^']*'\)/g)].map((m) => m[0]), ["$('<option></option>')"], 'HTML entsteht nur für leere Einträge einer Auswahl');
	assert.ok(!/\.append\(\s*['"`]/.test(script), 'angehängt werden nur Elemente, kein zusammengesetzter Text');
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
