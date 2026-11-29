# node-red-contrib-fints

Node-RED-Nodes, die über FinTS 3.0 (PIN/TAN) Kontoumsätze, Kontostände und Kontenlisten deutscher Banken
lesen. Erster Einsatzfall ist eine VR-Bank (Rechenzentrum Atruvia) mit VR SecureGo plus, also Freigabe in
der Banking-App statt TAN-Eingabe.

Oberfläche, Fehlermeldungen, Kommentare, Tests und Dokumentation sind deutsch. Das bleibt so.

## Stand

Version 0.1.0. Alle Tests laufen gegen eine simulierte Bank (`test/fake-bank.js`). **Gegen eine echte Bank
ist der Code noch nie gelaufen.** Was über das Verhalten der Atruvia-Server bekannt ist, stammt aus
Erfahrungsberichten, nicht aus eigener Beobachtung. Meldet der Nutzer Ergebnisse vom ersten echten Lauf,
gehören sie in die Testbank und in den Abschnitt „Wissen über FinTS und Atruvia“.

## Befehle

| Befehl | Zweck |
| --- | --- |
| `npm ci` | Abhängigkeiten installieren. Für Entwicklung und Tests ist Node.js ab 22.9 nötig (Node-RED 5). |
| `npm test` | Alle Tests. Ohne Netzwerk, dauert wenige Sekunden. |
| `node --test --test-name-pattern="PIN" test/session.test.js` | Einzelne Tests. |
| `npm run dev` | Lokales Node-RED auf Port 1880 (`PORT=…` ändert ihn), lädt `nodes/` aus dem Arbeitsverzeichnis. |
| `npm pack` | Installierbares Paket `node-red-contrib-fints-<version>.tgz`. |

Vor jedem Commit muss `npm test` fehlerfrei sein.

## Regeln ohne Ausnahme

1. **Kein Kontakt zu einer echten Bank.** Tests, Skripte und Claude-Sitzungen sprechen nur mit der Testbank,
   die `globalThis.fetch` ersetzt. Abrufe gegen die echte Bank löst ausschließlich der Nutzer selbst aus.
   Jeder Anmeldeversuch zählt bei der Bank; mehrere falsche sperren das Online-Banking.
2. **PIN und TAN verlassen den Arbeitsspeicher nicht.** Nicht in Dateien, Logs, Fehlermeldungen,
   Status-Nachrichten oder Ausgangsnachrichten. Die Debug-Ausgabe von lib-fints enthält die PIN; deshalb
   läuft sie nur durch `lib/redact.js`. Tests prüfen beides und dürfen nicht abgeschwächt werden.
3. **`.node-red-dev/` nicht lesen, nicht committen.** Dort können echte Zugangsdaten und Kontodaten des
   Nutzers liegen. `.claude/settings.json` sperrt das Lesen; das gilt sinngemäß auch für `cat`, `grep` und Ähnliches.
4. **Die Anmeldesperre nicht aufweichen.** Nach einer von der Bank abgelehnten Anmeldung gibt es keinen
   automatischen weiteren Versuch, nach zwei Ablehnungen in Folge nur noch nach `msg.reset = true`
   (`lib/session.js`: `_checkBlocked`, `_looksLikeAuthFailure`, `_registerAuthFailure`). Keine automatischen
   Wiederholungen einbauen, auch nicht „nur einmal“.
5. **Nur lesen.** Überweisungen und andere Aufträge, die Geld bewegen, werden nicht eingebaut, solange der
   Nutzer das nicht ausdrücklich verlangt.
6. **Wartezeiten der Bank einhalten.** Bei der App-Freigabe nennt die Bank, wie lange vor der ersten und
   zwischen weiteren Statusabfragen zu warten ist und wie viele erlaubt sind. Nicht schneller abfragen.

## Aufbau

- `nodes/fints-config.*` – Konfigurationsknoten „Bankzugang“. Hält eine `BankSession`; Produkt-ID,
  Benutzerkennung und PIN sind Node-RED-Credentials.
- `nodes/fints-request.*` – der sichtbare Node „FinTS“. Dünn: Eingaben prüfen, Session aufrufen, Nachrichten
  und Status erzeugen, bereits ausgegebene Buchungen merken.
- `lib/session.js` – die eigentliche Logik je Bankzugang: Erstanmeldung in zwei Schritten, Wahl des
  TAN-Verfahrens, Warten auf Freigabe, Anmeldesperre, dauerhafte Ablage der Bankdaten. Alle Aufrufe laufen
  nacheinander.
- `lib/normalize.js` – Buchungen in flache JSON-Objekte umformen, stabile IDs berechnen, Datumsumrechnung,
  `SeenTracker` für „nur neue Buchungen“.
- `lib/store.js`, `lib/redact.js`, `lib/errors.js`, `lib/loader.js` – Ablage, Schwärzen der PIN, Fehlerklassen,
  Laden von lib-fints.
- `test/fake-bank.js` – simulierte Bank. Dekodiert und erzeugt echte FinTS-Nachrichten mit lib-fints.

## Konventionen

- CommonJS ohne Build-Schritt. JavaScript mit Tabs, HTML und JSON mit vier Leerzeichen (`.editorconfig`).
- lib-fints ist ein reines ES-Modul und wird nur über `lib/loader.js` geladen (dynamischer Import).
- Fehler sind `FintsError` mit einem `code` aus der Liste in `lib/errors.js`. Ein neuer Code gehört auch in
  die README und in den Hilfetext von `nodes/fints-request.html`.
- Jede Eigenschaft in `defaults` oder `credentials` einer Editor-Datei braucht ein Eingabefeld mit passender
  `id`; `test/editor.test.js` prüft das.
- Neue Einstellungen und Nachrichteneigenschaften immer zusammen ändern: Laufzeit, Editor-HTML mit Hilfetext,
  README, Tests, `CHANGELOG.md`.
- Tests mit `node:test`. Neues Bankverhalten wird in `test/fake-bank.js` nachgebildet, lib-fints wird nicht
  gemockt. So fällt auf, wenn der Code die Bibliothek falsch bedient.
- In `test/nodes.test.js` muss der Test „gelöschte Nodes räumen ihre Dateien auf“ der letzte bleiben
  (`helper.setFlows()` leert die Credentials des Test-Helpers).
- In Test-Flows braucht jeder normale Node `x` und `y`, sonst behandelt Node-RED ihn als Konfigurationsknoten.
- Commit-Nachrichten auf Deutsch, im Imperativ, erste Zeile höchstens 72 Zeichen.

## Wissen über FinTS und Atruvia

Nicht aus dem Code ableitbar und leicht falsch zu machen:

- Atruvia-Banken bieten für SecureGo plus nur noch das Verfahren 946 „SecureGo plus (Direktfreigabe)“ an:
  entkoppelt, HKTAN Version 7. Ein TAN-Medium darf dabei **nicht** mitgeschickt werden, sonst antwortet die
  Bank mit 3070/9260.
- Umsätze gibt es dort nur als CAMT (HKCAZ, camt.052.001.08), nicht mehr als MT940 (HKKAZ).
- FinTS-Adressen: `fints1.atruvia.de` (früher GAD) und `fints2.atruvia.de` (früher Fiducia, Süddeutschland),
  jeweils `/cgi-bin/hbciservlet`.
- Banken verlangen eine bei der Deutschen Kreditwirtschaft registrierte Produkt-ID.
- Die erste Anmeldung ohne TAN-Verfahren liefert nur Bankparameter und die erlaubten Verfahren, noch keine Konten.
- Rückmeldecodes: 3955 Freigabe angefordert, 3956 Freigabe steht noch aus, 3076 keine Freigabe nötig,
  3920 erlaubte TAN-Verfahren, 9xxx Fehler.

Eigenheiten von lib-fints (Stand 1.5.3):

- Datumsfelder werden beim Senden in UTC gelesen. Deshalb erzeugt `dayToDate` 12 Uhr UTC.
- Empfangene Daten haben je nach Quelle ein anderes Raster (Mitternacht UTC, Mitternacht oder 12 Uhr Ortszeit,
  exakter Zeitpunkt). `toDateString` kennt alle vier. Nach Änderungen daran die Tests auch in anderen
  Zeitzonen laufen lassen, z. B. `TZ=Asia/Tokyo npm test` und `TZ=America/New_York npm test`.
- Scheitert das Lesen eines CAMT-Dokuments, schreibt die Bibliothek nur `CAMT parsing failed` auf die
  Konsole und liefert eine leere Liste. Der Node kann das bisher nicht erkennen.
- Vorgemerkte Umsätze wertet die Bibliothek nicht aus.
- `lib/session.js` liest ein internes Feld, `client.currentDialog.isInitialized`. Bei einem Update von
  lib-fints prüfen, ob es noch existiert; fehlt es, greift nur noch die Liste der Rückmeldecodes.

## Offene Punkte

- Erster Lauf gegen die echte Bank durch den Nutzer; danach „Stand“ hier und in der README anpassen.
- Stille CAMT-Lesefehler sichtbar machen (siehe oben).
- Unter Node-RED 3/4 und Node.js 18/20 ausprobieren oder die Angaben in `package.json` anheben.
- Für TAN-Verfahren mit Lesegerät (Flickercode, Foto) gibt es nur die Rohdaten, keine Anzeige.
- lib-fints kann auch Kreditkartenumsätze, Depots und elektronische Kontoauszüge; der Node bietet sie nicht an.
- Vor einer Veröffentlichung auf npm: eigener Paketname mit Scope, `private` entfernen, `repository` in
  `package.json` eintragen, Texte über `locales/` übersetzbar machen.
