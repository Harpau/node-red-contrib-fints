'use strict';

/**
 * Simulierte FinTS-Bank für die Tests.
 *
 * Sie verhält sich in den Punkten, auf die es ankommt, wie die Server der Atruvia, über die
 * Volks- und Raiffeisenbanken laufen:
 *   - einziges TAN-Verfahren ist 946 „SecureGo plus (Direktfreigabe)“, entkoppelt, HKTAN Version 7
 *   - ein TAN-Medium darf nicht angegeben werden
 *   - Umsätze gibt es nur als CAMT (HKCAZ, camt.052.001.08), nicht als MT940 (HKKAZ)
 *   - die erste Anmeldung ohne TAN-Verfahren liefert nur Bankparameter, keine Konten
 *
 * Nachgebildet nach dem, was lib-fints 1.6.0 und 1.7.0 umsetzen, nicht an einer echten Bank beobachtet:
 *   - Teillieferungen: Passt ein Ergebnis nicht in eine Nachricht, meldet die Bank 3040 mit einem
 *     Aufsetzpunkt und liefert den Rest, wenn der Auftrag mit diesem Aufsetzpunkt wiederholt wird
 *     (documentsPerMessage). Welche Menge eine echte Bank in eine Nachricht packt, ist nicht bekannt.
 *   - Nachrichtennummern: Die Nachrichten eines Dialogs sind fortlaufend nummeriert, und das
 *     Nachrichtenende (HNHBS) nennt dieselbe Nummer wie der Kopf (HNHBK). Sonst bricht die Bank den
 *     Dialog ab. Ob und mit welchem Rückmeldecode eine echte Bank das tut, ist nicht bekannt.
 *
 * Antworten, die keine lesbare FinTS-Nachricht sind (garbledAnswer, alterAnswer), sind ausgedacht, ebenso
 * die Umleitung (redirect) und die abgelehnte Abfrage der TAN-Medien (tanMediaListAnswer).
 *
 * An der HypoVereinsbank beobachtet (Läufe des Nutzers am 09. und 10.12.2026, der letzte mit Debug-Ausgabe):
 *   - Die Bankparameter nennen als Adresse (HIKOM) zuerst einen Rechnernamen mit der Zugangsart 2,
 *     hbci.hypovereinsbank.de, nicht die Adresse für PIN/TAN (announced). Ob weitere Einträge folgen, ist
 *     nicht bekannt: lib-fints 1.6.0, mit dem das Log entstand, las nur den ersten. Die Testbank kann bis zu
 *     neun nennen, wie FinTS es erlaubt; lib-fints liest sie seit 1.7.0 alle.
 *   - Dem Zugang erlaubt die Bank das Verfahren 904 „appTAN-Verfahren“ mit TAN-Eingabe; HITANS bietet sie
 *     höchstens in Version 6 an (tanVersion).
 *   - Seit 0.2.2-beta.3 gelingt die Erstanmeldung (Lauf am 10.12.2026). Auf die Anmeldung mit HKTAN antwortet
 *     die Bank 0030 „Auftrag empfangen - Sicherheitsfreigabe erforderlich“ mit einem HITAN in Version 6,
 *     nach der TAN mit 1050 und der Kontenliste: ein Depot ohne Umsatz- und Saldenabruf und zwei
 *     Kontokorrentkonten, jedes mit dem Unterkontomerkmal „EUR“ (subAccount, transactions), dahinter ein
 *     Eintrag ohne Konto (customerEntry). Die IBAN-Abfrage läuft in Version 1 (spaVersion), den Saldenabruf
 *     bietet die Bank höchstens in Version 6 an (balanceVersion). Nachgebildet sind diese Formen; die
 *     Rückmeldecodes und die Reihenfolge der Segmente bleiben die der Atruvia.
 *   - Kontostand und Umsätze liefen danach ohne weitere TAN (Angabe des Nutzers vom 10.12.2026, ohne Log);
 *     das entspricht loginNeedsApproval: true. Welche Rückmeldungen die Bank dabei schickt, ist nicht bekannt.
 *   - Der Verzicht hängt an der Produktversion (Angaben des Nutzers vom 27.12.2026): Mit 0.3.0 verlangte die Bank
 *     bei jedem Abruf eine TAN, nach dem Rückweg auf 0.2.5 keine und mit 0.3.0 keine mehr, nachdem dort einmal eine
 *     eingegeben war. Die TAN galt der Anmeldung, und eine genügte für alle Konten (approvalPerVersion).
 *   - lib-fints 1.6.0 schickte nach der ersten Antwort dorthin statt an die eingestellte FinTS-URL und legte
 *     die Adresse bei den Bankdaten ab; ein Stand aus dieser Zeit trägt sie noch. Dort antwortet kein
 *     FinTS-Server, sondern ein Webserver mit seiner Startseite: HTTP 200, text/html, 420 Zeichen, Titel
 *     „New Project -QHI“ (onlyAt, OTHER_SERVER_PAGE). Betroffen war die zweite Anmeldung der Erstanmeldung,
 *     die mit dem TAN-Verfahren; die erste und ihr Dialogende kamen noch richtig an. lib-fints 1.7.0 bleibt
 *     bei der eingestellten Adresse.
 *   - Mit 0.2.1 lautete die Meldung dazu „Not all mandatory values are present in 'segHeader', expected a
 *     value for element 'segNr'“: So meldete der Dekoder von lib-fints 1.6.0 unter anderem eine HTML-Seite.
 *
 * An einer bayerischen Sparkasse beobachtet (Läufe des Nutzers am 10.12.2026; der zweite mit Debug-Ausgabe):
 *   - Mit 0.2.2-beta.3 lehnte die Bank die Anmeldung mit dem TAN-Verfahren ab, weil sie die Bezeichnung des
 *     TAN-Mediums im HKTAN nicht kannte: 9955 „Auftrag nicht ausgeführt - Die Gerätebezeichnung ist unbekannt.
 *     (MBV07390100255)“, 9800 „Dialog abgebrochen“, 9050, 3920 und 3905 „Es wurde keine Challenge erzeugt.“
 *     Geschickt hatte lib-fints 1.6.0 den erfundenen Namen „default“ (tanMethods: mediaRequired, tanMedia).
 *     Beobachtet sind die Codes und Texte; zu welchem Segment die Bank sie meldet, ist nachgebildet.
 *   - Mit 0.2.2-beta.4 und der Bezeichnung „Alle Geräte“ gelang die Erstanmeldung. Erlaubt ist dem Zugang das
 *     Verfahren 923 „pushTAN 2.0“: App-Freigabe, HKTAN Version 7, Bezeichnung des TAN-Mediums Pflicht, laut
 *     Bankparametern fünf aktive TAN-Medien (mediaCount), bis zu 180 Statusabfragen im Sekundentakt. Der Text
 *     zur Freigabe lautet „Bitte Auftrag in Ihrer App freigeben.“ (challenge). HIPINS nennt HKTAB, und die
 *     Liste der TAN-Medien nennt genau eine Bezeichnung: „Alle Geräte“ (offersTanMediaList).
 *   - Die Benutzerparameter tragen die Version 0; die Bank schickt sie deshalb bei jeder Anmeldung neu
 *     (updVersion), und lib-fints fragt danach jedes Mal die IBANs ab. Die Kontenliste enthält ein Depot ohne
 *     IBAN, dem der Saldenabruf erlaubt ist. Angeboten sind der Saldenabruf in den Versionen 5 und 8
 *     (balanceVersion), die IBAN-Abfrage in 1 und 2 (spaVersion) und der Umsatzabruf in den Formaten
 *     camt.052.001.02 und camt.052.001.08 (camtFormats).
 *   - Kontostand und Umsätze liefen danach ohne weitere Freigabe (Angabe des Nutzers vom 10.12.2026, ohne
 *     Log); das entspricht loginNeedsApproval: true. In welchem CAMT-Format die Bank liefert (camtFormat),
 *     mit welchen Rückmeldungen sie antwortet und was sie zu einer Anmeldung ganz ohne Bezeichnung sagt, ist
 *     nicht bekannt; die Testbank lehnt eine fehlende Pflichtangabe ab wie eine unbekannte. Die
 *     Rückmeldecodes und die Reihenfolge der Segmente bleiben sonst die der Atruvia.
 *   - Die Bankparameter nennen fünf TAN-Verfahren: chipTAN manuell, optisch, USB und QR (910 bis 913, ohne
 *     TAN-Medium) und pushTAN 2.0 (923). Erlaubt ist dem Zugang laut Rückmeldung 3920 nur 923 (tanMethods:
 *     allowed). Die Bank nennt die chipTAN-Verfahren in HITANS Version 6 und pushTAN in Version 7; die Testbank
 *     nennt alle in einer Version.
 *
 * Signatur- und Verschlüsselungskopf verlangt die Testbank so, wie hbci4java und python-fints sie füllen
 * (strictEnvelope): Kundensystem-ID im Verschlüsselungskopf, Schlüsselart V, Schlüssel aus acht Null-Bytes,
 * Hashalgorithmus 999. Das ist eine Vorsichtsmaßnahme der Tests, kein beobachtetes Bankverhalten: So fällt
 * auf, wenn eine Nachricht hinausgeht, die der Node nicht berichtigt hat (lib/envelope.js). Echte Banken
 * nahmen bisher beide Formen an: die Server der Atruvia in vier Läufen bis zum 07.12.2026 die Form, die
 * lib-fints von sich aus schickt (1.7.0 wie 1.6.0), die HypoVereinsbank am 09.12.2026 diese und am 10.12.2026 die
 * berichtigte (jeweils die erste Anmeldung der Erstanmeldung).
 *
 * Gesprochen wird echtes FinTS: Die Anfragen der Bibliothek lib-fints werden dekodiert, die
 * Antworten mit deren Kodierer erzeugt. Ersetzt wird nur fetch().
 */

const CAMT_FORMAT = 'urn:iso:std:iso:20022:tech:xsd:camt.052.001.08';
const CAMT_FORMAT_02 = 'urn:iso:std:iso:20022:tech:xsd:camt.052.001.02';

/**
 * Was unter https://hbci.hypovereinsbank.de/ statt einer FinTS-Nachricht antwortet, aus dem Log des Nutzers
 * vom 10.12.2026 (HTTP 200, text/html). Mit LF als Zeilenende und einer Leerzeile am Schluss sind es die
 * 420 Zeichen, die der Node gemeldet hat.
 */
const OTHER_SERVER_PAGE = `<HEAD>
<meta http-equiv="refresh"
      content="0; URL=/index.jsp">
<TITLE>New Project -QHI</TITLE>

</HEAD>

<BODY BGCOLOR="#FFFFFF" LINK="#000000" VLINK="#7F7F7F" ALINK="#000000">
<H1> Project -QHI</H1>

Falls Sie nicht automatisch zur Start-Seite von -QHI
weitergeleitet werden, weil Sie z.B. JavaScript in Ihrem
Browser abgeschaltet haben, finden sie die Start-Seite
<A HREF="/index.jsp">hier</A>.

</BODY>
</HTML>
`;

function xmlEscape(text) {
	return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * @param {string} [defect] Dokument, an dem lib-fints scheitert: 'no-balance' ohne jeden Saldo (die
 *   Bibliothek verlangt mindestens einen), 'truncated' mitten im Dokument abgeschnitten
 */
function camtDocument(account, entries, closing, defect, format = CAMT_FORMAT) {
	// camt.052.001.02 nennt den Status ohne <Cd> und den Namen einer Partei ohne <Pty>.
	const older = format === CAMT_FORMAT_02;
	const named = (party, name) => (older ? `<${party}><Nm>${xmlEscape(name)}</Nm></${party}>` : `<${party}><Pty><Nm>${xmlEscape(name)}</Nm></Pty></${party}>`);
	const items = entries
		.map((e) => {
			const debit = e.amount < 0;
			const party = debit ? 'Cdtr' : 'Dbtr';
			return `
      <Ntry>
        <Amt Ccy="EUR">${Math.abs(e.amount).toFixed(2)}</Amt>
        <CdtDbtInd>${debit ? 'DBIT' : 'CRDT'}</CdtDbtInd>
        <Sts>${older ? 'BOOK' : '<Cd>BOOK</Cd>'}</Sts>
        <BookgDt><Dt>${e.date}</Dt></BookgDt>
        <ValDt><Dt>${e.valueDate || e.date}</Dt></ValDt>
        <AcctSvcrRef>${xmlEscape(e.ref || '')}</AcctSvcrRef>
        <NtryDtls>
          <TxDtls>
            <Refs>
              <EndToEndId>${xmlEscape(e.e2e || 'NOTPROVIDED')}</EndToEndId>${e.mandate ? `\n              <MndtId>${xmlEscape(e.mandate)}</MndtId>` : ''}
            </Refs>
            <RltdPties>
              ${named(party, e.name)}
              <${party}Acct><Id><IBAN>${e.iban}</IBAN></Id></${party}Acct>
            </RltdPties>
            <RmtInf><Ustrd>${xmlEscape(e.purpose)}</Ustrd></RmtInf>
          </TxDtls>
        </NtryDtls>
        <AddtlNtryInf>${xmlEscape(e.text || (debit ? 'Basislastschrift' : 'Gutschrift'))}</AddtlNtryInf>
      </Ntry>`;
		})
		.join('');
	const balance =
		defect === 'no-balance'
			? ''
			: `
      <Bal>
        <Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp>
        <Amt Ccy="EUR">${Math.abs(closing.amount).toFixed(2)}</Amt>
        <CdtDbtInd>${closing.amount < 0 ? 'DBIT' : 'CRDT'}</CdtDbtInd>
        <Dt><Dt>${closing.date}</Dt></Dt>
      </Bal>`;
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="${format}">
  <BkToCstmrAcctRpt>
    <GrpHdr><MsgId>camt52_test</MsgId><CreDtTm>2026-11-19T10:00:00+01:00</CreDtTm></GrpHdr>
    <Rpt>
      <Id>camt052_test</Id>
      <ElctrncSeqNb>1</ElctrncSeqNb>
      <CreDtTm>2026-11-19T10:00:00+01:00</CreDtTm>
      <Acct><Id><IBAN>${account.iban}</IBAN></Id><Ccy>EUR</Ccy></Acct>${balance}${items}
    </Rpt>
  </BkToCstmrAcctRpt>
</Document>`;
	return defect === 'truncated' ? xml.slice(0, xml.indexOf('</Rpt>')) : xml;
}

function isoDay(value) {
	return value instanceof Date ? value.toISOString().slice(0, 10) : undefined;
}

/**
 * Was Signatur- und Verschlüsselungskopf einer Anfrage an den vier Stellen nennen, an denen lib-fints (1.7.0
 * wie 1.6.0) von hbci4java und python-fints abweicht. Aus dem Text der Nachricht gelesen: Beim Dekodieren ersetzt
 * lib-fints den Verschlüsselungskopf durch die Segmente, die er umschließt.
 * @returns {{party: string, key: string, keyType: string, hash: string, standard: boolean}|null} null bei
 *   einer Nachricht ohne Verschlüsselungskopf
 */
function readEnvelope(text) {
	const head = /'HNVSK:998:3\+PIN:\d\+998\+1\+((?:\?.|[^+'?])*)\+1:\d{8}:\d{6}\+2:2:13:@8@([\s\S]{8}):5:1\+280:\d{8}:(?:\?.|[^+:'?])*:([A-Z]):0:0\+0'/.exec(text);
	if (!head) {
		return null;
	}
	const hash = /HNSHK:\d+:4\+PIN:\d\+\d+\+(?:\?.|[^+'?])*\+1\+1\+(?:\?.|[^+'?])*\+1\+1:\d{8}:\d{6}\+1:(\d+):1\+6:10:16\+/.exec(text);
	const envelope = { party: head[1], key: head[2], keyType: head[3], hash: hash ? hash[1] : '' };
	envelope.standard =
		/^1::.+$/.test(envelope.party) && envelope.key === '\0'.repeat(8) && envelope.keyType === 'V' && envelope.hash === '999';
	return envelope;
}

async function createFakeBank(options = {}) {
	const { Message, encode } = await import('lib-fints');

	const bank = {
		blz: '70093400',
		name: 'VR-Bank Testhausen eG',
		userId: 'vrnetkey1',
		pin: '12345',
		wrongPinAnswer: [9931, 'Anmeldename oder PIN ist falsch.'],
		// Freigaben
		// true: einmalig, bis in der "App" freigegeben wurde (Ausnahme für 90 oder 180 Tage);
		// 'always': bei jeder Anmeldung – so verhielt sich die VR-Bank in den echten Läufen am 29.11. und 01.12.2026
		loginNeedsApproval: true,
		// Mit loginNeedsApproval: true gilt die Ausnahme nur für die Produktversion (HKVVB), mit der freigegeben
		// wurde – so verhielt sich die HypoVereinsbank am 27.12.2026. Ob sie sich mehrere merkt, ist nicht bekannt;
		// hier tut sie es (approvedVersions).
		approvalPerVersion: false,
		// true: für jeden Umsatzabruf; eine Liste von IBANs: nur für diese Konten
		statementsNeedApproval: false,
		pollsUntilApproved: 2, // so oft antwortet die Bank auf Statusabfragen mit "noch ausstehend"
		rejectApproval: false,
		decoupled: { max: 60, first: 4, next: 2 },
		// TAN-Verfahren, die die Bank dem Benutzer anbietet; ohne decoupled ist eine TAN einzugeben.
		// mediaRequired: ob das Verfahren die Bezeichnung eines TAN-Mediums zulässt – 0 nein (wie bei der
		// Atruvia: Eine Angabe lehnt die Bank ab), 1 freigestellt, 2 Pflicht (wie bei der Sparkasse).
		// mediaCount: Zahl der aktiven TAN-Medien, die die Bankparameter für das Verfahren nennen.
		// allowed: false – die Bankparameter nennen das Verfahren, dem Benutzer ist es aber nicht erlaubt: Es
		// fehlt in der Rückmeldung 3920, und eine Anmeldung damit lehnt die Bank ab. So nennt die Sparkasse vier
		// chipTAN-Verfahren neben dem einen erlaubten.
		tanMethods: [{ id: 946, name: 'SecureGo plus (Direktfreigabe)', decoupled: true }],
		// Bezeichnungen der TAN-Medien, die die Bank kennt. Eine andere im HKTAN lehnt sie ab wie die Sparkasse.
		tanMedia: [],
		// Was die Liste der TAN-Medien (HKTAB) nennt, wenn es nicht tanMedia ist. Statt einer Bezeichnung auch
		// { name, status }: 1 aktiv (die Vorgabe), 2 verfügbar, aber nicht aktiv. lib-fints nimmt seit 1.7.0 nur
		// aktive TAN-Medien in seine Liste.
		listedTanMedia: null,
		// [Code, Text]: Damit lehnt die Bank die Abfrage dieser Liste ab, statt sie zu liefern.
		tanMediaListAnswer: null,
		// Ob die Bankparameter (HIPINS) den Abruf dieser Liste nennen. Nur dann fragt lib-fints sie ab, und zwar
		// in jedem Dialog nach der Anmeldung. Die Sparkasse nennt ihn, die HypoVereinsbank nicht.
		offersTanMediaList: true,
		tan: '123456',
		// Version von HITANS und HITAN, und damit die von HKTAN, die der Kunde schickt. Die Atruvia bietet 7
		// an, die HypoVereinsbank höchstens 6 (ohne entkoppelte Verfahren, die es erst ab 7 gibt).
		tanVersion: 7,
		// Versionen der IBAN-Abfrage (HISPAS, HISPA) und des Saldenabrufs (HISALS). Die HypoVereinsbank bietet
		// 1 und höchstens 6 an; bis Version 6 nennt der Saldenabruf das Konto mit Nummer und Unterkonto statt
		// mit der IBAN.
		spaVersion: 3,
		balanceVersion: 7,
		// CAMT-Formate, die die Bank für den Umsatzabruf anbietet, und das Format, in dem sie liefert. Die
		// Sparkasse bietet camt.052.001.02 und camt.052.001.08 an; in welchem sie liefert, ist nicht bekannt
		// (der Umsatzabruf lief dort am 10.12.2026, ein Log dazu gibt es nicht).
		// lib-fints nennt im Auftrag jedes angebotene Format.
		camtFormats: [CAMT_FORMAT],
		camtFormat: CAMT_FORMAT,
		// Version der Benutzerparameter. Die Sparkasse nennt 0 und schickt sie deshalb bei jeder Anmeldung neu.
		updVersion: 3,
		// Die Kontenliste enthält am Ende einen Eintrag ohne Konto, nur mit den Aufträgen, die dem Kunden
		// insgesamt erlaubt sind – wie bei der HypoVereinsbank.
		customerEntry: false,
		// Version der Bankparameter. Erhöht die Bank sie, schickt sie die Parameter bei der nächsten Anmeldung neu.
		bpdVersion: 78,
		// Kundensystem-ID, unter der die Bank diese Installation wiedererkennt; null: Sie teilt keine zu.
		systemId: 'SYSTEM-4711',
		// Adresse, die die Bank in ihren Bankparametern nennt (HIKOM): Zugangsart und Adresse. Zugangsart 3 ist
		// HTTPS, also PIN/TAN. Die HypoVereinsbank nennt zuerst { service: 2, address: 'hbci.hypovereinsbank.de' }.
		// Statt eines Eintrags auch eine Liste mit bis zu neun.
		announced: { service: 3, address: 'fints.bank.test/cgi-bin/hbciservlet' },
		// Nur unter dieser Adresse antwortet der FinTS-Server; unter jeder anderen ein fremder Webserver mit
		// seiner Startseite (OTHER_SERVER_PAGE), und die Bank sieht die Anfrage nicht. null: Die Bank antwortet
		// unter jeder Adresse.
		onlyAt: null,
		// Daten
		accounts: [
			{ iban: 'DE02700934000000123456', bic: 'GENODEF1ISV', number: '123456', holder: 'ERIKA MUSTERMANN', product: 'VR-Girokonto', type: 1 },
			{ iban: 'DE29700934000000654321', bic: 'GENODEF1ISV', number: '654321', holder: 'ERIKA MUSTERMANN', product: 'VR-Tagesgeld', type: 10 },
		],
		entries: {
			DE02700934000000123456: [
				{ date: '2026-11-02', amount: 2500, name: 'Arbeitgeber GmbH', iban: 'DE89370400440532013000', purpose: 'Gehalt 11/2026', ref: 'R-1001', e2e: 'LOHN-2026-11' },
				{ date: '2026-11-03', amount: -12.5, name: 'Bäckerei Müller', iban: 'DE12500105170648489890', purpose: 'Brötchen & Kuchen', ref: 'R-1002', mandate: 'M-77' },
				{ date: '2026-11-03', amount: -12.5, name: 'Bäckerei Müller', iban: 'DE12500105170648489890', purpose: 'Brötchen & Kuchen', ref: 'R-1002', mandate: 'M-77' },
				{ date: '2026-11-10', amount: -799.99, name: 'Vermieter', iban: 'DE75512108001245126199', purpose: 'Miete November', ref: 'R-1003' },
			],
			DE29700934000000654321: [
				{ date: '2026-11-05', amount: 100, name: 'ERIKA MUSTERMANN', iban: 'DE02700934000000123456', purpose: 'Sparen', ref: 'R-2001' },
			],
		},
		balances: { DE02700934000000123456: 1675.01, DE29700934000000654321: 5100 },
		// Umsätze, die lib-fints nicht lesen kann: IBAN -> 'no-balance' oder 'truncated' (siehe camtDocument)
		camtDefects: {},
		// IBAN -> [Code, Text]: Damit lehnt die Bank Umsatz- und Saldenabruf dieses Kontos ab. Der Dialog bleibt offen.
		orderAnswers: {},
		// So viele Aufträge nimmt die Bank in einem Dialog an, danach bricht sie ihn ab. 0: beliebig viele. Dass eine
		// Bank das begrenzt, ist nicht beobachtet; die Tests prüfen damit, was der Node dann noch ausgibt.
		ordersPerDialog: 0,
		// Teillieferungen: So viele CAMT-Dokumente passen in eine Nachricht. Die Bank liefert dann je Buchungstag
		// ein Dokument und alles Weitere erst, wenn der Auftrag mit dem Aufsetzpunkt wiederholt wird (3040).
		// 0: alle Umsätze in einem einzigen Dokument und einer Nachricht.
		documentsPerMessage: 0,
		// [Code, Text]: Damit antwortet die Bank auf die Anforderung eines weiteren Teils, statt ihn zu liefern
		continuationAnswer: null,
		// Die Bank kündigt nach jedem Teil einen weiteren an, ohne Ende
		endlessContinuation: false,
		// { status, body }: Statt der Bank antwortet ein Proxy mit einem HTTP-Fehler; die Bank sieht die Anfrage nicht
		httpError: null,
		// { status, location }: Unter der Adresse der Bank antwortet eine Umleitung; die Bank sieht die Anfrage
		// nicht. Mit redirect: 'manual' liefert fetch sie als Antwort mit diesem Status und dem Ziel in der
		// Kopfzeile Location (so nachgesehen mit Node.js 26.12.1 gegen einen lokalen Server). Ohne diese Angabe
		// folgt fetch ihr: Die Anfrage geht dann an das Ziel – bei 307 und 308 samt Inhalt, also samt PIN –, und
		// dort antwortet ein fremder Webserver mit seiner Startseite. urls nennt auch diese Adresse.
		redirect: null,
		// Text, der statt der Antwort der Bank ankommt und keine FinTS-Nachricht ist. Die Bank hat die Anfrage
		// verarbeitet; nur ihre Antwort ist unterwegs unbrauchbar geworden. Statt des Texts auch
		// { body, contentType }: mit diesem Content-Type.
		garbledAnswer: null,
		// (text) => text: verändert die fertige FinTS-Nachricht der Bank, bevor sie kodiert und verschickt
		// wird – hängt etwa Zeichen an, die nicht zur Nachricht gehören.
		alterAnswer: null,
		// Die Bank lehnt eine Nachricht ab, deren Signatur- oder Verschlüsselungskopf anders gefüllt ist, als
		// hbci4java und python-fints es tun (siehe readEnvelope und oben).
		strictEnvelope: true,
		// Protokoll
		requests: [],
		urls: [],
		failNextRequests: 0,
		loginApproved: false,
		approvedVersions: new Set(),
		failedLogins: 0,
		unknownMedia: 0, // so oft hat die Bank eine Bezeichnung des TAN-Mediums nicht gekannt
		...options,
	};

	let dialogCounter = 0;
	let referenceCounter = 0;
	let markCounter = 0;
	const pending = new Map();
	// Offene Dialoge: Dialog-ID -> { id, msgNr: Nummer der letzten Nachricht, orders: Zahl der Aufträge,
	// marks: Aufsetzpunkt -> Position }
	const dialogs = new Map();

	const seg = (segId, version, data, refSegNr) => encode({ header: { segId, segNr: 0, version, refSegNr }, ...data });
	const answers = (segId, refSegNr, list) =>
		seg(segId, 2, { answers: list.map(([code, text, params]) => ({ code, text, params })) }, refSegNr);
	const parameter = (segId, version, params) => seg(segId, version, { maxTrans: 1, minSigs: 1, secClass: 1, params }, 4);

	// subAccount: Unterkontomerkmal. Die HypoVereinsbank nennt bei jedem Konto „EUR“.
	const ktv = (a) => ({ accountNumber: a.number, subAccountId: a.subAccount, bank: { country: 280, bankId: bank.blz } });
	const kti = (a) => ({ iban: a.iban, bic: a.bic, ...ktv(a) });

	function bpdSegments() {
		return [
			seg('HIBPA', 3, { bpdVersion: bank.bpdVersion, bank: { country: 280, bankId: bank.blz }, bankName: bank.name, maxNumTransactions: 3, supportedLanguages: [1], supportedHbciVersions: [300] }, 4),
			// Bis zu neun Einträge; lib-fints führt sie seit 1.7.0 als Liste.
			seg('HIKOM', 4, { bank: { country: 280, bankId: bank.blz }, defLang: 1, comParams: [].concat(bank.announced).map(({ service, address }) => ({ service, address })) }, 4),
			parameter('HIPINS', 1, {
				minPinLen: 5,
				maxPinLen: 20,
				maxTanLen: 6,
				textUserId: 'VR-NetKey oder Alias',
				transactions: [
					{ transId: 'HKCAZ', tanRequired: true },
					{ transId: 'HKSAL', tanRequired: false },
					{ transId: 'HKSPA', tanRequired: false },
					{ transId: 'HKTAN', tanRequired: false },
					...(bank.offersTanMediaList && bank.tanMethods.some((m) => m.mediaRequired) ? [{ transId: 'HKTAB', tanRequired: false }] : []),
				],
			}),
			parameter('HITANS', bank.tanVersion, {
				oneStepAllowed: false,
				multipleTansactions: false,
				hashMethod: 0,
				tanMethods: bank.tanMethods.map((m) => ({
					secFunc: m.id,
					tanProcess: 2,
					methodId: m.decoupled ? 'SecureGoPlusDecoupled' : 'HHD1.4',
					zkaMethod: m.decoupled ? 'Decoupled' : undefined,
					methodName: m.name,
					tanMaxLen: m.decoupled ? undefined : 6,
					format: m.decoupled ? undefined : 1,
					challengeText: m.decoupled ? 'Freigabe' : 'TAN',
					maxChallengeLen: 2048,
					multipleTans: false,
					tanDialogOptions: 2,
					cancellation: false,
					smsAccountRequired: 0,
					customerAccountRequired: 0,
					challengeClass: false,
					challengeStructured: true,
					initMode: '00',
					tanMediaRequired: m.mediaRequired || 0, // 0: TAN-Medium darf nicht angegeben werden
					hdducRequired: false,
					activeTanMedia: m.mediaCount !== undefined ? m.mediaCount : m.mediaRequired ? bank.tanMedia.length : 0,
					...(m.decoupled
						? {
								decoupledMaxStatusRequests: bank.decoupled.max,
								decoupledWaitBeforeFirstStatusRequest: bank.decoupled.first,
								decoupledWaitBetweenStatusRequests: bank.decoupled.next,
								decoupledManualConfirmationAllowed: true,
								decoupledAutoConfirmationAllowed: true,
							}
						: {}),
				})),
			}),
			parameter('HICAZS', 1, { maxDays: 450, maxEntryCountAllowed: false, allAccountsAllowed: false, supportedCamtFormats: bank.camtFormats }),
			parameter('HISPAS', bank.spaVersion, { individualAccountRetrievalAllowed: true, nationalAccountAllowed: true, structuredPurposeAllowed: false, maxEntriesAllowed: false, reservedPurposePositions: 0, supportedSepaFormats: [] }),
			`HISALS:0:${bank.balanceVersion}:4+1+1+1'`,
			"HITABS:0:4:4+1+1+0'",
		];
	}

	function updSegments() {
		return [
			seg('HIUPA', 4, { internalUserId: bank.userId, updVersion: bank.updVersion, updUsage: 0 }, 4),
			...bank.accounts.map((a) =>
				seg(
					'HIUPD',
					6,
					{
						account: ktv(a),
						iban: a.iban,
						customerId: bank.userId,
						accountType: a.type,
						currency: 'EUR',
						accountHolder1: a.holder,
						accountProduct: a.product,
						// Nur CAMT, kein HKKAZ – wie bei Atruvia. transactions: was dieses eine Konto darf, etwa ein
						// Depot ohne Umsätze und Saldo.
						allowedTransactions: (a.transactions || ['HKSPA', 'HKCAZ', 'HKSAL']).map((transId) => ({ transId, numSignatures: 1 })),
					},
					4,
				),
			),
			...(bank.customerEntry
				? [
						seg(
							'HIUPD',
							6,
							{
								customerId: bank.userId,
								accountHolder1: bank.accounts[0].holder,
								allowedTransactions: ['HKSPA', 'HKCAZ', 'HKSAL', 'HKTAN'].map((transId) => ({ transId, numSignatures: 1 })),
							},
							4,
						),
					]
				: []),
		];
	}

	const hitan = (process, reference, challenge) =>
		seg('HITAN', bank.tanVersion, { tanProcess: process, orderReference: reference, challenge }, 5);
	const isDecoupled = (secFunc) => bank.tanMethods.some((m) => m.id === secFunc && m.decoupled);
	const challengeAnswer = (secFunc) =>
		isDecoupled(secFunc) ? [3955, 'Sicherheitsfreigabe erfolgt über anderen Kanal.'] : [30, 'Auftrag empfangen - Sicherheitsfreigabe erforderlich.'];
	// Der Text für die App-Freigabe ist der einer VR-Bank im ersten echten Lauf (29.11.2026). Er nennt
	// nicht, wofür freigegeben wird; in der App stand dazu nur „Kundenauthentifizierung 2FA“.
	// Ein Verfahren kann seinen eigenen Text mitbringen (challenge), wie die Sparkasse für pushTAN.
	const challengeText = (secFunc, what) =>
		(bank.tanMethods.find((m) => m.id === secFunc) || {}).challenge ||
		(isDecoupled(secFunc) ? 'Bitte bestätigen Sie den Vorgang in Ihrer SecureGo plus App' : `Bitte geben Sie die TAN für ${what} ein.`);
	// Was die Bank dem Benutzer erlaubt (Rückmeldung 3920) – nicht alles, was ihre Bankparameter nennen.
	const allowedMethods = () => bank.tanMethods.filter((m) => m.allowed !== false);
	const methodIds = () => allowedMethods().map((m) => String(m.id));
	/**
	 * Was an der Bezeichnung des TAN-Mediums in einem HKTAN nicht stimmt: nichts (null), eine Angabe, wo keine
	 * erlaubt ist ('forbidden', wie bei der Atruvia), oder eine Bezeichnung, die die Bank nicht kennt
	 * ('unknown', wie bei der Sparkasse) – bei einer Pflichtangabe auch die fehlende.
	 */
	const mediaProblem = (secFunc, hktan) => {
		const method = bank.tanMethods.find((m) => m.id === secFunc);
		const required = (method && method.mediaRequired) || 0;
		if (required === 0) {
			return hktan.tanMedia ? 'forbidden' : null;
		}
		if (!hktan.tanMedia) {
			return required === 2 ? 'unknown' : null;
		}
		return bank.tanMedia.includes(hktan.tanMedia) ? null : 'unknown';
	};
	// Codes und Texte wie von der Sparkasse des Nutzers am 10.12.2026 (0.2.2-beta.3, ohne Debug-Ausgabe); die
	// Zuordnung zu den Segmenten der Anfrage (HKVVB an vierter, HKTAN an fünfter Stelle) ist nachgebildet.
	const unknownMediaAnswer = () => [
		answers('HIRMG', undefined, [
			[9050, 'Die Nachricht enthält Fehler.'],
			[9800, 'Dialog abgebrochen'],
			[3905, 'Es wurde keine Challenge erzeugt.'],
		]),
		answers('HIRMS', 4, [[3920, 'Zugelassene Zwei-Schritt-Verfahren für den Benutzer.', methodIds()]]),
		answers('HIRMS', 5, [[9955, 'Auftrag nicht ausgeführt - Die Gerätebezeichnung ist unbekannt. (MBV07390100255)']]),
	];

	/** Die CAMT-Dokumente zu einem Umsatzabruf, so wie FinTS sie transportiert. */
	function statementDocuments(hkcaz) {
		const account = bank.accounts.find((a) => a.iban === hkcaz.account.iban);
		const from = isoDay(hkcaz.from) || '0000-00-00';
		const to = isoDay(hkcaz.to) || '9999-99-99';
		const all = bank.entries[account.iban] || [];
		const entries = all.filter((e) => e.date >= from && e.date <= to);
		const closing = { amount: bank.balances[account.iban], date: '2026-11-18' };
		const defect = bank.camtDefects[account.iban];
		const days = [...new Set(entries.map((e) => e.date))].sort();
		let documents;
		if (!(bank.documentsPerMessage > 0) || days.length === 0) {
			documents = [camtDocument(account, entries, closing, defect, bank.camtFormat)];
		} else {
			// Je Buchungstag ein Dokument, mit dem Saldo am Ende dieses Tages
			documents = days.map((day) => {
				const later = all.filter((e) => e.date > day).reduce((sum, e) => sum + e.amount, 0);
				const ofDay = entries.filter((e) => e.date === day);
				return camtDocument(account, ofDay, { amount: closing.amount - later, date: day }, defect, bank.camtFormat);
			});
		}
		// CAMT ist UTF-8, FinTS transportiert Bytes als Latin-1-Zeichen
		return { account, documents: documents.map((xml) => Buffer.from(xml, 'utf8').toString('latin1')) };
	}

	/**
	 * Ein Teil der Antwort auf einen Umsatzabruf: die Rückmeldung zum Auftrag und das Segment mit den
	 * Umsätzen. Passt nicht alles in eine Nachricht, meldet die Bank 3040 mit einem Aufsetzpunkt. Wiederholt
	 * der Kunde den Auftrag mit diesem Aufsetzpunkt, bekommt er den nächsten Teil – als eigenes, vollständiges
	 * Segment, das Konto und Format noch einmal nennt.
	 */
	function statementPart(hkcaz, dialog) {
		const { account, documents } = statementDocuments(hkcaz);
		const size = bank.documentsPerMessage > 0 ? bank.documentsPerMessage : documents.length;
		const offset = hkcaz.continuationMark ? dialog.marks.get(hkcaz.continuationMark) : 0;
		let part = documents.slice(offset, offset + size);
		let more = offset + size < documents.length;
		if (bank.endlessContinuation) {
			part = documents.slice(0, 1);
			more = true;
		}
		let outcome = [20, 'Umsatzabfrage ausgeführt.'];
		if (more) {
			const mark = `${dialog.id}-${++markCounter}`;
			dialog.marks.set(mark, offset + size);
			outcome = [3040, 'Es liegen weitere Informationen vor.', [mark]];
		}
		return {
			outcome,
			segment: seg('HICAZ', 1, { account: kti(account), camtDescriptor: bank.camtFormat, bookedTransactions: part }, 3),
		};
	}

	function handle(text) {
		const message = Message.decode(text);
		const find = (id) => message.findSegment(id);
		const hnhbk = find('HNHBK');
		const hnhbs = find('HNHBS');
		const hnshk = find('HNSHK');
		const hnsha = find('HNSHA');
		const hktan = find('HKTAN');
		const hkcaz = find('HKCAZ');
		const record = {
			ids: message.segments.map((s) => s.header.segId),
			secFunc: hnshk && hnshk.secFunc,
			hktan,
			msgNr: Number(hnhbk.msgNr),
			continuationMark: hkcaz ? hkcaz.continuationMark : undefined,
			segments: message.segments,
			raw: text,
			envelope: readEnvelope(text),
		};
		bank.requests.push(record);

		const isNewDialog = hnhbk.dialogId === '0';
		const dialogId = isNewDialog ? `DLG${++dialogCounter}` : hnhbk.dialogId;
		// Der Kopf nennt die Länge der ganzen Nachricht, zwölfstellig
		const head = (length) =>
			`HNHBK:1:3+${String(length).padStart(12, '0')}+300+${dialogId}+${hnhbk.msgNr}+${dialogId}:${hnhbk.msgNr}'`;
		const reply = (...segments) => {
			const rest = `${segments.flat(Infinity).join('')}HNHBS:99:1+${hnhbk.msgNr}'`;
			return head(head(0).length + rest.length) + rest;
		};
		const received = [10, 'Nachricht entgegengenommen.'];

		if (isNewDialog) {
			dialogs.set(dialogId, { id: dialogId, msgNr: 0, orders: 0, marks: new Map() });
		}
		const dialog = dialogs.get(dialogId);
		// Fortlaufende Nummern, im Kopf und am Ende der Nachricht dieselbe – auch wenn ein Auftrag für eine
		// Teillieferung wiederholt wird. Sonst ist der Dialog zu Ende.
		const numbered = !!dialog && record.msgNr === dialog.msgNr + 1 && !!hnhbs && Number(hnhbs.msgNr) === record.msgNr;
		if (!numbered) {
			dialogs.delete(dialogId);
			return reply(
				// Ein Rückmeldungstext darf höchstens 80 Zeichen haben
				answers('HIRMG', undefined, [
					[9800, 'Dialog abgebrochen.'],
					[9050, 'Dialog unbekannt oder Nachrichtennummer nicht fortlaufend.'],
				]),
			);
		}
		dialog.msgNr = record.msgNr;

		if (bank.strictEnvelope && hnshk && !(record.envelope && record.envelope.standard)) {
			dialogs.delete(dialogId);
			return reply(
				answers('HIRMG', undefined, [
					[9800, 'Dialog abgebrochen.'],
					[9010, 'Signatur- oder Verschlüsselungskopf nicht wie erwartet gefüllt.'],
				]),
			);
		}

		const pinOk = hnsha && hnsha.customSignature && hnsha.customSignature.pin === bank.pin;
		const userOk = hnshk && hnshk.key && hnshk.key.userId === bank.userId;
		if (!pinOk || !userOk) {
			bank.failedLogins += 1;
			dialogs.delete(dialogId);
			return reply(answers('HIRMG', undefined, [[9800, 'Dialog abgebrochen.']]), answers('HIRMS', 3, [bank.wrongPinAnswer]));
		}

		if (find('HKEND')) {
			dialogs.delete(dialogId);
			return reply(answers('HIRMG', undefined, [received, [100, 'Dialog beendet.']]));
		}

		// --- Statusabfrage zu einer ausstehenden Freigabe (S) oder Einreichen einer TAN (2)
		if (hktan && (hktan.tanProcess === 'S' || hktan.tanProcess === '2')) {
			const open = pending.get(hktan.orderRef);
			if (!open) {
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9210, 'Auftragsreferenz unbekannt.']]));
			}
			if (hktan.tanProcess === '2') {
				record.tan = hnsha.customSignature.tan;
				if (record.tan !== bank.tan) {
					pending.delete(hktan.orderRef);
					return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9941, 'TAN ungültig.']]));
				}
			} else if (bank.rejectApproval) {
				pending.delete(hktan.orderRef);
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9010, 'Der Auftrag wurde in der App abgelehnt.']]));
			} else if (open.polls > 0) {
				open.polls -= 1;
				return reply(
					answers('HIRMG', undefined, [received]),
					answers('HIRMS', 3, [[3956, 'Starke Kundenauthentifizierung noch ausstehend.']]),
					hitan('S', hktan.orderRef),
				);
			}
			pending.delete(hktan.orderRef);
			if (open.kind === 'login') {
				bank.loginApproved = true;
				bank.approvedVersions.add(open.productVersion);
				return reply(
					answers('HIRMG', undefined, [received]),
					answers('HIRMS', 3, [[20, 'Der Auftrag wurde ausgeführt.'], [3920, 'Zugelassene Zwei-Schritt-Verfahren für den Benutzer.', methodIds()]]),
					hitan(hktan.tanProcess, hktan.orderRef),
					updSegments(),
				);
			}
			// Auch das Ergebnis eines freigegebenen Auftrags kann in Teilen kommen: der erste hier, die weiteren,
			// wenn der Auftrag mit dem Aufsetzpunkt wiederholt wird.
			const part = statementPart(open.request, dialog);
			return reply(
				answers('HIRMG', undefined, [received]),
				answers('HIRMS', 3, [part.outcome]),
				hitan(hktan.tanProcess, hktan.orderRef),
				part.segment,
			);
		}

		// --- Dialoginitialisierung
		if (find('HKIDN')) {
			const hkvvb = find('HKVVB');
			const segments = [];
			if (hkvvb.bpdVersion !== bank.bpdVersion) {
				segments.push(bpdSegments());
			}
			if (find('HKSYN') && bank.systemId) {
				segments.push(seg('HISYN', 4, { systemId: bank.systemId }, 5));
			}
			const allowed = [3920, 'Zugelassene Zwei-Schritt-Verfahren für den Benutzer.', methodIds()];
			if (record.secFunc === 999) {
				// Einschritt-Anmeldung: Bankparameter und erlaubte Verfahren, aber keine Konten
				return reply(answers('HIRMG', undefined, [received]), answers('HIRMS', 3, [[20, 'Der Auftrag wurde ausgeführt.'], allowed]), segments);
			}
			if (!allowedMethods().some((m) => m.id === record.secFunc)) {
				return reply(answers('HIRMG', undefined, [[9800, 'Dialog abgebrochen.']]), answers('HIRMS', 3, [[9955, 'Sicherheitsverfahren nicht zugelassen.']]));
			}
			const problem = hktan ? mediaProblem(record.secFunc, hktan) : null;
			if (!hktan || hktan.tanProcess !== '4' || hktan.segId !== 'HKIDN' || problem === 'forbidden') {
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9260, 'Eine Challenge-Anfrage wurde abgebrochen.'], [3070, 'Ungültige Challenge-Anforderung.']]));
			}
			if (problem === 'unknown') {
				bank.unknownMedia += 1;
				dialogs.delete(dialogId);
				return reply(unknownMediaAnswer());
			}
			const exempt = bank.approvalPerVersion ? bank.approvedVersions.has(hkvvb.productVersion) : bank.loginApproved;
			if (bank.loginNeedsApproval === 'always' || (bank.loginNeedsApproval && !exempt)) {
				const reference = `REF${++referenceCounter}`;
				pending.set(reference, { kind: 'login', polls: bank.pollsUntilApproved, productVersion: hkvvb.productVersion });
				// Bei der App-Freigabe so, wie die VR-Bank im echten Lauf antwortete: 3060 als Gesamtmeldung,
				// dazu nur 3955 – auch wenn die Kundensystem-ID bekannt ist.
				const viaApp = isDecoupled(record.secFunc);
				return reply(
					answers('HIRMG', undefined, [viaApp ? [3060, 'Bitte beachten Sie die enthaltenen Warnungen/Hinweise.'] : received]),
					answers('HIRMS', 3, viaApp ? [challengeAnswer(record.secFunc)] : [challengeAnswer(record.secFunc), allowed]),
					segments,
					hitan('4', reference, challengeText(record.secFunc, 'die Anmeldung')),
				);
			}
			if (hkvvb.updVersion !== bank.updVersion || bank.updVersion === 0) {
				segments.push(updSegments());
			}
			return reply(
				answers('HIRMG', undefined, [received]),
				answers('HIRMS', 3, [[3076, 'Starke Kundenauthentifizierung nicht notwendig.'], allowed]),
				segments,
				hitan('4', 'noref', 'nochallenge'),
			);
		}

		// --- Liste der TAN-Medien
		const hktab = find('HKTAB');
		if (hktab) {
			if (bank.tanMediaListAnswer) {
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [bank.tanMediaListAnswer]));
			}
			const mediaList = (bank.listedTanMedia || bank.tanMedia).map((medium) => ({ class: 'M', status: 1, ...(typeof medium === 'string' ? { name: medium } : medium) }));
			return reply(
				answers('HIRMG', undefined, [received]),
				answers('HIRMS', 3, [[20, 'Auftrag ausgeführt.']]),
				seg('HITAB', hktab.header.version, { tanUsage: 0, mediaList }, 3),
			);
		}

		// --- IBAN/BIC der Konten
		const hkspa = find('HKSPA');
		if (hkspa) {
			// Ein Konto ohne IBAN, etwa das Depot der Sparkasse, fehlt in dieser Liste.
			const sepaAccounts = bank.accounts.filter((a) => a.iban).map((a) => ({ isSepaAccount: true, iban: a.iban, bic: a.bic, ...ktv(a) }));
			return reply(answers('HIRMG', undefined, [received]), answers('HIRMS', 3, [[20, 'Auftrag ausgeführt.']]), seg('HISPA', hkspa.header.version, { sepaAccounts }, 3));
		}

		// --- Aufträge zu einem Konto, die die Bank ablehnt
		const hksal = find('HKSAL');
		const order = hkcaz || hksal;
		if (order && !order.continuationMark) {
			dialog.orders += 1;
			if (bank.ordersPerDialog > 0 && dialog.orders > bank.ordersPerDialog) {
				dialogs.delete(dialogId);
				return reply(answers('HIRMG', undefined, [[9800, 'Dialog abgebrochen.']]), answers('HIRMS', 3, [[9010, 'Kein weiterer Auftrag in diesem Dialog.']]));
			}
			const refusal = bank.orderAnswers[order.account.iban];
			if (refusal) {
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [refusal]));
			}
		}

		// --- Umsätze (CAMT)
		if (hkcaz) {
			const problem = hktan ? mediaProblem(record.secFunc, hktan) : null;
			if (!hktan || hktan.tanProcess !== '4' || hktan.segId !== 'HKCAZ' || problem === 'forbidden') {
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9260, 'Eine Challenge-Anfrage wurde abgebrochen.'], [3070, 'Ungültige Challenge-Anforderung.']]));
			}
			if (problem === 'unknown') {
				bank.unknownMedia += 1;
				return reply(unknownMediaAnswer());
			}
			if (!bank.accounts.some((a) => a.iban === hkcaz.account.iban)) {
				return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9010, 'Konto unbekannt.']]));
			}
			if (hkcaz.continuationMark) {
				// Fortsetzung eines begonnenen Auftrags. Er ist schon freigegeben, falls das nötig war.
				if (bank.continuationAnswer) {
					return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [bank.continuationAnswer]));
				}
				if (!dialog.marks.has(hkcaz.continuationMark)) {
					return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9010, 'Aufsetzpunkt unbekannt.']]));
				}
			} else if (Array.isArray(bank.statementsNeedApproval) ? bank.statementsNeedApproval.includes(hkcaz.account.iban) : bank.statementsNeedApproval) {
				const reference = `REF${++referenceCounter}`;
				pending.set(reference, { kind: 'statements', polls: bank.pollsUntilApproved, request: hkcaz });
				return reply(
					answers('HIRMG', undefined, [received]),
					answers('HIRMS', 3, [challengeAnswer(record.secFunc)]),
					hitan('4', reference, challengeText(record.secFunc, 'den Umsatzabruf')),
				);
			}
			const part = statementPart(hkcaz, dialog);
			return reply(
				answers('HIRMG', undefined, [received]),
				answers('HIRMS', 3, [[3076, 'Starke Kundenauthentifizierung nicht notwendig.'], part.outcome]),
				hitan('4', 'noref', 'nochallenge'),
				part.segment,
			);
		}

		// --- Kontostand
		if (hksal) {
			const account = bank.accounts.find((a) => a.iban === hksal.account.iban || a.number === hksal.account.accountNumber);
			const value = bank.balances[account.iban || account.number]; // ein Konto ohne IBAN unter seiner Nummer
			return reply(
				answers('HIRMG', undefined, [received]),
				answers('HIRMS', 3, [[20, 'Auftrag ausgeführt.']]),
				seg(
					'HISAL',
					hksal.header.version,
					{
						account: hksal.header.version >= 7 ? kti(account) : ktv(account),
						product: account.product,
						currency: 'EUR',
						balance: { creditDebit: value < 0 ? 'D' : 'C', amount: { value: Math.abs(value), currency: 'EUR' }, date: new Date('2026-11-18') },
					},
					3,
				),
			);
		}

		return reply(answers('HIRMG', undefined, [[9050, 'Die Nachricht enthält Fehler.']]), answers('HIRMS', 3, [[9110, 'Unbekannter Aufbau.']]));
	}

	let gate = null; // gesetzt, solange Antworten zurückgehalten werden

	/**
	 * Hält ab jetzt alle Antworten zurück, bis die zurückgegebene Funktion aufgerufen wird.
	 * Die Bank hat die Anfrage dann schon verarbeitet (und etwa einen Fehlversuch gezählt),
	 * nur ihre Antwort lässt auf sich warten – wie bei einer Zeitüberschreitung.
	 */
	bank.hold = () => {
		let open;
		const closed = new Promise((resolve) => {
			open = resolve;
		});
		gate = closed;
		return () => {
			if (gate === closed) {
				gate = null;
			}
			open();
		};
	};

	/**
	 * Eine Antwort, wie fetch sie liefert. Ohne Angabe hat sie keinen Content-Type: Welchen eine echte Bank
	 * nennt, ist nicht beobachtet.
	 * @param {string} [location] Ziel einer Umleitung
	 */
	function httpAnswer(body, status, contentType, location) {
		const headers = { ...(contentType ? { 'content-type': contentType } : {}), ...(location ? { location } : {}) };
		return new Response(Buffer.from(String(body), 'utf8'), { status, headers });
	}

	bank.fetch = async (url, init) => {
		bank.urls.push(String(url));
		if (bank.onlyAt && String(url) !== bank.onlyAt) {
			return httpAnswer(OTHER_SERVER_PAGE, 200, 'text/html');
		}
		if (bank.redirect) {
			if (init && init.redirect === 'manual') {
				return httpAnswer('<html><head><title>Moved</title></head></html>', bank.redirect.status, 'text/html', bank.redirect.location);
			}
			// fetch folgt der Umleitung: Die Anfrage kommt beim Ziel an.
			bank.urls.push(new URL(bank.redirect.location, String(url)).href);
			return httpAnswer(OTHER_SERVER_PAGE, 200, 'text/html');
		}
		if (bank.failNextRequests > 0) {
			bank.failNextRequests -= 1;
			throw new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
		}
		if (bank.httpError) {
			return httpAnswer(bank.httpError.body, bank.httpError.status, bank.httpError.contentType);
		}
		const text = Buffer.from(String(init.body), 'base64').toString('latin1');
		const response = handle(text);
		if (typeof bank.onAnswer === 'function') {
			bank.onAnswer(); // für Tests, die genau im Augenblick der Antwort etwas auslösen
		}
		const held = gate;
		if (held) {
			await held;
		}
		const garbled = typeof bank.garbledAnswer === 'string' ? { body: bank.garbledAnswer } : bank.garbledAnswer;
		if (garbled) {
			return httpAnswer(garbled.body, 200, garbled.contentType);
		}
		const sent = typeof bank.alterAnswer === 'function' ? bank.alterAnswer(response) : response;
		return httpAnswer(Buffer.from(sent, 'latin1').toString('base64'), 200);
	};

	/** Segment-IDs aller bisherigen Anfragen, ohne Transport-Segmente – zum bequemen Prüfen. */
	bank.trace = () =>
		bank.requests.map((r) => r.ids.filter((id) => !['HNHBK', 'HNSHK', 'HNSHA', 'HNHBS'].includes(id)).join('+'));

	return bank;
}

module.exports = { createFakeBank, OTHER_SERVER_PAGE, CAMT_FORMAT, CAMT_FORMAT_02 };
