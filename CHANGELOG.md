# Änderungen

## 0.2.0-beta.2 – 2026-11-29

Nach dem ersten Lauf gegen eine echte Bank (VR-Bank, VR SecureGo plus). Der Umsatzabruf und die Freigabe in
der App funktionierten; die Bank verlangte aber für jeden Abruf eine neue Freigabe, und weder ihr Text noch
die App sagten, wofür.

- Die Statusmeldungen `approval-required` und `tan-required` nennen in `payload.step`, ob die Freigabe der
  Anmeldung (`login`) oder dem Auftrag (`order`) gilt, und in `payload.bankAnswers` die Rückmeldungen der Bank.
  Die Anzeige unter dem Node nennt den Anlass ebenfalls
- Der Abruf *Konten* liefert `msg.bank.hasSystemId`. Teilt die Bank keine Kundensystem-ID zu, steht eine
  Warnung im Log
- README und Hilfetext beschreiben, dass manche Banken bei jeder Anmeldung eine Freigabe verlangen

## 0.2.0-beta.1 – 2026-11-29

Testfassung für den ersten Lauf gegen eine echte Bank. Korrekturen nach einer Durchsicht von 0.1.0:

- Die Produktversion in den FinTS-Nachrichten ist auf die erlaubten fünf Zeichen gekürzt. Mit einer längeren
  Versionsnummer des Pakets, wie dieser, wäre sonst jede Anfrage gescheitert
- Debug-Ausgabe: Auch eine per `msg.tan` gelieferte TAN wird geschwärzt, nicht nur die PIN
- Zeitüberschreitung oder Abbruch während einer Anfrage: Die Anfrage läuft bei der Bank weiter. Der nächste
  Abruf wartet jetzt, bis sie beantwortet ist, statt einen zweiten Dialog zu beginnen – auch nach einem Deploy.
  Lehnt die Bank in der verspäteten Antwort die Anmeldung ab, zählt das für die Anmeldesperre, auch wenn
  inzwischen ein `msg.reset = true` eingetroffen ist
- Ohne speicherbaren Stand meldet sich der Node nicht mehr bei der Bank an (neuer Fehlercode `STORAGE`):
  Ist das Benutzerverzeichnis voll oder schreibgeschützt, ließe sich eine abgelehnte Anmeldung sonst nicht
  über einen Neustart hinweg zählen. Dafür schreibt jeder Bankzugang seine Datei vor jedem Abruf, auch vor der
  ersten Anmeldung
- Fällt das Speichern erst aus, während die Bank antwortet, meldet der Node trotzdem den Fehler der Bank statt
  des Dateifehlers, ein gelungener Abruf bleibt gelungen, und die Anmeldesperre greift. Gespeichert wird beim
  nächsten Abruf, sobald es wieder geht, auch nach einem Deploy
- `msg.reset = true` hebt die Anmeldesperre nur noch auf, wenn sich das auch speichern lässt
- `msg.resync = true` verwirft die gespeicherten Bankdaten nicht mehr, solange die Anmeldesperre greift oder
  Angaben im Bankzugang fehlen
- Ein ungültiges `msg.from` oder `msg.to` meldet den Code `CONFIG` statt `ERROR`. Fehler ohne eigenen Code,
  etwa vom Dateisystem, melden `ERROR` statt eines fremden Codes wie `EACCES`
- Dokumentation: Fehlercodes `TAN_TIMEOUT` und `ERROR`, Liste der Codes im Hilfetext des Nodes, Feld
  `additionalInformation`, Hinweis zur Anmeldesperre bei `[9260]`/`[3070]`

## 0.1.0 – 2026-11-19

Erste Version.

- Konfigurationsknoten „Bankzugang“ und Node „FinTS“ mit den Abrufen Umsätze, Kontostand sowie Konten und
  TAN-Verfahren
- Freigabe in der Banking-App (entkoppelte TAN-Verfahren) und TAN-Eingabe über `msg.tan`
- Option „nur neue Buchungen“, die jede Buchung genau einmal ausgibt
- Schutz vor einer Zugangssperre nach abgelehnten Anmeldungen
- Tests gegen eine simulierte Bank nach dem Vorbild der Atruvia-Server; noch kein Lauf gegen eine echte Bank
