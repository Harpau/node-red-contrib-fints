'use strict';

// lib-fints ist ein reines ES-Modul, Node-RED-Nodes sind CommonJS: deshalb dynamischer Import.
let loader = () => import('lib-fints');

module.exports = {
	load: () => loader(),
	// Für Tests: andere Bibliothek (oder Attrappe) unterschieben.
	setLoader(fn) {
		loader = fn;
	},
};
