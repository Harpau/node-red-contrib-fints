'use strict';

const { EventEmitter } = require('node:events');

/**
 * Mehrere Aufträge in einem einzigen Dialog mit der Bank: eine Anmeldung, dann ein Auftrag je Konto, dann die
 * Abmeldung. Verlangt die Bank für jede Anmeldung eine Freigabe, genügt damit eine für alle Konten.
 *
 * lib-fints bietet das nicht an: Jeder Abruf ihres Clients (getAccountStatements, getAccountBalance) führt einen
 * eigenen Dialog. Ihr Dialog kann mehrere Aufträge nacheinander ausführen, die Klassen der Aufträge gibt die
 * Bibliothek aber nicht heraus. Der Node lässt den Client die Aufträge deshalb wie gewohnt zusammenstellen, fängt
 * sie ab, bevor ein Dialog beginnt, und legt sie in einen gemeinsamen.
 *
 * Dafür verlässt sich der Node auf Einzelheiten von lib-fints (Stand 1.7.0):
 *   - Der Client übergibt jeden Auftrag an startCustomerOrderInteraction, eine Methode, die er selbst nicht als
 *     öffentlich führt, und zwar genau einen je Abruf,
 *   - Dialog ist exportiert, und addCustomerInteraction reiht Aufträge vor der Abmeldung ein,
 *   - der Dialog trägt jede Antwort in responses ein, solange currentInteraction noch der beantwortete Auftrag
 *     ist. Nach Aufträgen getrennt gibt er die Antworten nicht heraus: responses ist nach der Segmentkennung
 *     geordnet, und zwei Umsatzabrufe haben dieselbe,
 *   - bei einer Ablehnung oder einem gescheiterten Austausch hört er auf; spätere Aufträge gehen nicht hinaus,
 *   - interactions nennt, was noch aussteht, currentInteractionIndex, was gerade läuft.
 * Trifft das mit einer neuen Fassung nicht mehr zu, endet der Abruf mit einem Fehler, statt je Konto einen
 * eigenen Dialog zu beginnen; test/orders.test.js schlägt dann fehl.
 */

/** Wie die Map des Dialogs, meldet aber jede Antwort, bevor sie eine mit derselben Segmentkennung verdrängt. */
class ObservedResponses extends Map {
	constructor(observe) {
		super();
		this._observe = observe;
	}

	set(segId, response) {
		this._observe(response);
		return super.set(segId, response);
	}
}

/**
 * Ereignis „finished“ nach jedem erledigten Auftrag, mit der Zahl der bis dahin erledigten – nicht mehr nach stop().
 */
class OrderBatch extends EventEmitter {
	/**
	 * @param {object} lib das Modul lib-fints
	 * @param {object} client ein FinTSClient
	 * @param {Array<(client: object) => Promise<any>>} requests je Auftrag der Abruf, wie er am Client selbst
	 *   aufgerufen würde, etwa (c) => c.getAccountStatements(account)
	 */
	constructor(lib, client, requests) {
		super();
		/** Antworten der erledigten Aufträge, in der Reihenfolge der Aufträge und ohne Lücke */
		this.answers = [];
		this._lib = lib;
		this._client = client;
		this._requests = requests;
		this._orders = [];
		this._dialog = null;
		this._last = null;
		this._stopped = false;
	}

	/**
	 * Meldet sich an und führt die Aufträge aus, bis alle erledigt sind, einer scheitert oder die Bank eine
	 * Freigabe verlangt.
	 * @returns {Promise<object>} die letzte Antwort der Bank vor der Abmeldung. Ob die Abmeldung gelingt, spielt
	 *   keine Rolle; so hält es auch die Bibliothek.
	 */
	async start() {
		await this._collect();
		if (this._stopped) {
			throw new Error('Der Abruf wurde abgebrochen, bevor er begonnen hat');
		}
		const dialog = new this._lib.Dialog(this._client.config, false);
		dialog.responses = new ObservedResponses((response) => this._answered(response));
		this._dialog = dialog;
		// Der Client muss den Dialog kennen, bevor er beginnt: Darüber liest der Node die Antworten mit
		// (lib/answer.js), und die Anmeldesperre sieht dort nach, ob die Anmeldung gelungen ist.
		this._client.currentDialog = dialog;
		for (const order of this._orders) {
			dialog.addCustomerInteraction(order);
		}
		await dialog.start();
		return this._outcome();
	}

	/** Setzt den Dialog nach einer Freigabe oder mit einer TAN fort; Ergebnis wie bei start(). */
	async resume(reference, tan) {
		await this._dialog.continue(reference, tan);
		return this._outcome();
	}

	/**
	 * Niemand wartet mehr auf das Ergebnis. Was gerade läuft, geht zu Ende, und der Dialog meldet sich ab; Aufträge,
	 * die noch nicht begonnen haben, gehen nicht mehr hinaus.
	 */
	stop() {
		this._stopped = true;
		this.removeAllListeners();
		const dialog = this._dialog;
		if (dialog) {
			const running = dialog.currentInteractionIndex;
			dialog.interactions = dialog.interactions.filter((entry, index) => index <= running || !this._orders.includes(entry));
		}
	}

	async _collect() {
		const orders = this._orders;
		// Ein Aufsatz auf dem Client, nicht der Client selbst: An ihm ändert sich nichts.
		const collector = Object.create(this._client, {
			startCustomerOrderInteraction: { value: async (order) => void orders.push(order) },
		});
		for (const request of this._requests) {
			await request(collector);
		}
		if (orders.length !== this._requests.length) {
			throw new Error(`lib-fints hat ${orders.length} statt ${this._requests.length} Aufträge zusammengestellt`);
		}
	}

	_answered(response) {
		const current = this._dialog.currentInteraction;
		if (current === this._dialog.interactions.at(-1)) {
			return; // die Abmeldung
		}
		this._last = response;
		if (response.success && !response.requiresTan && this._orders.includes(current)) {
			this.answers.push(response);
			this.emit('finished', this.answers.length);
		}
	}

	_outcome() {
		if (!this._last) {
			throw new Error('lib-fints hat keine Antwort der Bank festgehalten');
		}
		return this._last;
	}
}

module.exports = { OrderBatch };
