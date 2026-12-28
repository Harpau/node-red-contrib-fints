# Veröffentlichungen von @compeso/node-red-contrib-fints

Wie die Testpakete und Fassungen gebaut, geprüft und veröffentlicht wurden und was sich daraus ergeben hat. Der Ablauf
für die nächste Fassung steht in [CLAUDE.md](../CLAUDE.md) unter „Veröffentlichung“; Verweise wie „siehe „Befehle““
oder „siehe „Stand““ meinen Abschnitte dort. Was sich für Nutzer ändert, steht im [CHANGELOG](../CHANGELOG.md). Im
npm-Paket ist diese Datei nicht enthalten.

## Veröffentlichung 0.2.0

So lief 0.2.0 am 02.12.2026, und was daraus folgt:

- Push `5f8af45..047d412`, CI grün, Tag und Release wie oben. Der Nutzer hat die Datei aus dem Release
  veröffentlicht (`npm publish ./compeso-node-red-contrib-fints-0.2.0.tgz`). npm und GitHub enthalten deshalb
  bytegleich dasselbe (`dist.integrity` verglichen).
- **Der Preis dafür:** Wird eine Datei veröffentlicht, zeigt die Registry öffentlich deren lokalen Pfad
  (`_resolved`, samt Benutzername des Rechners). So steht es bei 0.2.0 und bei vier Fassungen der
  Schwesterpakete; ändern lässt es sich nachträglich nicht. Beim nächsten Mal deshalb aus dem Verzeichnis
  veröffentlichen, auf dem sauberen Stand des Tags. Dann steht dort stattdessen der Commit (`gitHead`), und
  `dist.integrity` gleicht trotzdem der Datei aus dem Release (bei 0.2.1 so gemacht und nachgeprüft).
- Neben 0.2.0 steht in der Registry eine Fassung `0.0.0-stage` („Temporary package placeholder for staged
  publishing“). npm legt sie an, wenn ein Paket über „staged publishing“ eingereicht und dann mit
  Zwei-Faktor-Bestätigung freigegeben wird (docs.npmjs.com/staged-publishing, gelesen am 02.12.2026). Ob sie
  bleibt, steht dort nicht; am 10.12.2026 stand sie noch in der Registry, neben 0.2.0, 0.2.1 und 0.2.2.
  Installationen stört sie nicht: `latest` zeigt auf die neueste veröffentlichte Fassung.
- Aus der Registry installiert und gegen die Testbank abgerufen mit Node-RED 5.0.10 (Node.js 26.12.1) und
  3.1.15 (Node.js 18.20.8): ohne Abweichung.
- Die Anmeldung der Kommandozeile bei npm war abgelaufen (`npm whoami` → E401); vor dem Veröffentlichen
  `npm login`.
- Flow Library: vom Nutzer gegen 12:50 Uhr angemeldet, alle zwölf Prüfpunkte der Scorecard grün. Der Katalog
  führte das Paket 25 Minuten später noch nicht; er trug den Zeitstempel vom Vorabend (20:50 UTC). Im Forum
  von Node-RED ist von einer halben Stunde die Rede, aber auch von Tagen ohne neuen Katalog (nicht amtlich).
  Am 07.12.2026 stand 0.2.0 im Katalog (Zeitstempel 07:54 UTC); seit wann, ist nicht bekannt.
- In der Woche vom 30.11. bis 06.12.2026 zählte npm 265 Abrufe des Pakets, 206 davon am Tag der
  Veröffentlichung (api.npmjs.org). Wie viele davon Spiegel und automatische Prüfer sind, sagt die Zahl nicht.

## Testpaket 0.2.1-beta.1

So wurde das Testpaket 0.2.1-beta.1 am 07.12.2026 gebaut und geprüft:

- Gebaut aus `6a5f1bd` (`npm pack`). Ein zweiter Bau aus einem sauberen Export desselben Commits ist
  bytegleich (SHA-256 `cb737f3ff2e0689a3702e03ce052ff94e3ab69650fcc3b3f79ef31d049c7526e`). Der Commit danach
  ändert nur `package-lock.json` und diese Datei, das Paket also nicht.
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1). Node-RED lief dafür eingebettet in einem Skript
  (`express`, `RED.init`, `RED.start`), in dessen Prozess die Testbank `globalThis.fetch` ersetzte und jede
  andere Adresse abwies. Installiert über `POST /nodes` mit dem Feld `tarball`, deployt über `POST /flows`
  (Zugangsdaten als `credentials` am Konfigurationsknoten), ausgelöst über `POST /inject/<id>`; die Ausgänge
  sammelten Function-Nodes in einem Objekt aus `functionGlobalContext`. Ergebnis: beide Node-Typen und das
  Beispiel vorhanden, lib-fints 1.6.0 installiert. Die Testbank verlangte eine Freigabe je Anmeldung und
  lieferte Umsätze in Teilen: 4 und 1 Buchungen kamen an, der zweite Abruf mit „nur neue Buchungen“ gab
  nichts aus.
- Umstieg von 0.2.0: 0.2.0 aus der Registry und das Testpaket je in ein leeres Verzeichnis installiert
  (`npm install`). Mit den Dateien des alten Pakets angemeldet, abgerufen und Buchungen gemerkt, mit denen des
  neuen auf demselben Stand weitergemacht: keine neue Erstanmeldung, dieselbe Kundensystem-ID, nichts gilt
  als neu, der Zähler der Anmeldesperre bleibt. Gegen eine Testbank mit drei Teillieferungen lieferte das
  veröffentlichte 0.2.0 dabei 1 von 4 Buchungen ohne Fehler, das Testpaket alle 4.
- Die frische Installation löste `xml-naming` als 0.3.1 auf (erschienen am 27.11.2026), die Lock-Datei hielt
  0.3.0 fest. Die Tests hier und in der CI liefen also mit einer älteren Fassung, als Nutzer sie seither
  bekommen, auch bei 0.2.0. Mit 0.3.1 bestehen alle 126 Tests; die Lock-Datei ist nachgezogen.
- Nicht geprüft: der Upload über ein installiertes 0.2.0 in einem laufenden Node-RED (der Umstieg ist nur am
  abgelegten Stand durchgespielt) und andere Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1. Die Skripte
  für diese Prüfungen waren Wegwerfskripte außerhalb des Repositorys.

## Paket 0.2.1

Das Paket 0.2.1 ist am 07.12.2026 aus dem vorbereiteten Stand gebaut und genauso geprüft: Upload in ein
leeres Node-RED 5.0.10 mit Abruf gegen die Testbank, Umstieg vom veröffentlichten 0.2.0, Abhängigkeiten einer
frischen Installation gleich denen der Lock-Datei. Vom getesteten Testpaket unterscheidet es sich nur in
`package.json` (Versionsnummer) und `README.md`.

## Veröffentlichung 0.2.1

So lief 0.2.1 am 07.12.2026, und was daraus folgt:

- Push `b1905b0..2e49ac3`; die CI war in allen sieben Kombinationen grün, mit je 126 Tests. Damit lief
  lib-fints 1.6.0 erstmals auch mit Node.js 18 bis 24 und mit Node-RED 3.1 und 4.1.
- Tag `v0.2.1` auf `2e49ac3` und Release mit `compeso-node-red-contrib-fints-0.2.1.tgz` (40.722 Bytes, SHA-256
  `6f4fdfe4d645e60d4937168dba4272554cebf8715f393d0faae5a6c3d72b2c28`), bytegleich mit einem Bau aus dem
  sauberen Export des Commits. Der Text des Releases ist der Abschnitt aus dem CHANGELOG, zurückgelesen und
  verglichen.
- `npm publish --access public` durch den Nutzer, diesmal aus dem Verzeichnis auf dem sauberen Stand des Tags
  (07.12.2026, 21:49 UTC). Die Registry nennt den Commit (`gitHead` `2e49ac3`) und keinen lokalen Pfad, und
  `dist.integrity` gleicht der Datei aus dem Release: Aus dem Verzeichnis veröffentlicht npm bytegleich
  dasselbe, was `npm pack` baut. Die Anmeldung der Kommandozeile war diesmal gültig (`npm whoami`).
- Am 09.12.2026 mit Namen und Fassung aus der Registry in ein leeres Node-RED 5.0.10 (Node.js 26.12.1)
  installiert (`POST /nodes` mit `module` und `version`) und gegen die Testbank abgerufen: ohne Abweichung.
  Die installierten Dateien gleichen dem Export des Tags, die Abhängigkeiten denen der Lock-Datei.
- Die Testfassung trug eine eigene Nummer (0.2.1-beta.1), damit sich ihr Paket über das installierte 0.2.0
  laden ließ. Zwischen dem Lauf gegen die echte Bank und der Veröffentlichung lagen dadurch nur
  Versionsnummer und Dokumentation; gegenüber der Bank nennen beide dieselbe Produktversion (0.2.1).
- Flow Library: Der Katalog vom 09.12.2026 (09:12 UTC) führte noch 0.2.0. Die Palette findet die neue Fassung
  erst nach „request refresh“ auf der Seite des Nodes.
- npm zählte am Tag der Veröffentlichung 208 Abrufe, ähnlich wie bei 0.2.0 (206).

## Testpaket 0.2.2-beta.1

So wurde das Testpaket 0.2.2-beta.1 am 09.12.2026 gebaut und geprüft:

- Gebaut aus `bcaae89` (`npm pack`, 51.108 Bytes). Ein zweiter Bau aus einem sauberen Export desselben Commits
  ist bytegleich (SHA-256 `22ed07002f286063c0ce9c889e4a8ef4e479d0422162d09919b035c3c0ef043c`). Der Commit
  danach ändert nur diese Datei, das Paket also nicht.
- In ein leeres Verzeichnis installiert (`npm install`): Die aufgelösten Abhängigkeiten gleichen denen der
  Lock-Datei. Mit den installierten Dateien gegen die Testbank abgerufen (Freigabe je Anmeldung, Umsätze in
  Teilen): Konten, 4 und 1 Buchungen, Kontostand; gegenüber der Bank nennt die Fassung die Produktversion 0.2.2.
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1), eingebettet wie beim Testpaket 0.2.1-beta.1
  beschrieben: beide Node-Typen und das Beispiel vorhanden, lib-fints 1.6.0 installiert. Konten, 4 und 1
  Buchungen, der zweite Abruf mit „nur neue Buchungen“ gab nichts aus. Antwortete statt der Testbank eine
  HTML-Seite mit HTTP 200, bekam der Catch-Node `msg.fintsError.code` `REQUEST` und die neue Meldung
  („… HTML-Seite mit dem Titel „Request Rejected“ (HTTP 200, text/html, 101 Zeichen) …“).
- Der ganze Weg lief außerdem mit dem echten `fetch` von Node.js 26.12.1 gegen einen lokalen HTTPS-Server, hinter
  dem die Testbank stand: Konten, Umsätze, Kontostand, eine HTML-Seite mit HTTP 200 und eine Umleitung (302)
  auf eine Wartungsseite; die Meldung nannte deren Adresse ohne Abfrageteil. Die Tests selbst ersetzen `fetch`.
- Nicht geprüft: der Umstieg von einem installierten 0.2.1 (am abgelegten Stand ändert die Fassung nichts) und
  andere Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1. Die Skripte waren Wegwerfskripte außerhalb des
  Repositorys.

## Testpaket 0.2.2-beta.2

So wurde das Testpaket 0.2.2-beta.2 am 10.12.2026 gebaut und geprüft:

- Gebaut aus `abdda1e` (`npm pack`, 54.336 Bytes), bytegleich mit einem Bau aus dem sauberen Export des Commits
  (SHA-256 `694165ba55462dca1ae65c4caa48de6adf4a2ad53d43215c9c795d2bf0d5f509`). Der Commit danach ändert nur
  diese Datei.
- Geprüft wie 0.2.2-beta.1: in ein leeres Verzeichnis installiert (Abhängigkeiten wie in der Lock-Datei) und
  mit den installierten Dateien gegen die Testbank abgerufen; Upload in ein leeres Node-RED 5.0.10
  (Node.js 26.12.1) mit Konten, 4 und 1 Buchungen, „nur neue Buchungen“ und einer HTML-Seite statt einer
  Antwort; dazu der ganze Weg mit dem echten `fetch` gegen einen lokalen HTTPS-Server. Die Testbank nahm dabei
  nur Nachrichten mit berichtigten Köpfen an: Im Node-RED-Lauf waren es 34 signierte Anfragen, alle berichtigt,
  die letzte mit der zugeteilten Kundensystem-ID im Verschlüsselungskopf.
- Nicht geprüft: der Umstieg von einem installierten 0.2.1 oder 0.2.2-beta.1 und andere Fassungen als
  Node-RED 5.0.10 mit Node.js 26.12.1.

## Testpaket 0.2.2-beta.3

So wurde das Testpaket 0.2.2-beta.3 am 10.12.2026 gebaut und geprüft:

- Gebaut aus `3043270` (`npm pack`, 55.100 Bytes), bytegleich mit einem Bau aus dem sauberen Export des Commits
  (SHA-256 `ac0b8eecc00f975d6572f0b11181f6be6957583d242a286dfedcb54af0696ea5`). Die Commits danach ändern nur
  Tests und Dokumentation, nicht `lib/` und `nodes/`. Mit diesem Paket ist der Nutzer am selben Tag gegen
  die HypoVereinsbank gelaufen.
- Geprüft wie 0.2.2-beta.2: in ein leeres Verzeichnis installiert (Abhängigkeiten wie in der Lock-Datei) und
  mit den installierten Dateien gegen die Testbank abgerufen; Upload in ein leeres Node-RED 5.0.10
  (Node.js 26.12.1) mit Konten, 4 und 1 Buchungen, „nur neue Buchungen“ und einer HTML-Seite statt einer
  Antwort; dazu der ganze Weg mit dem echten `fetch` gegen einen lokalen HTTPS-Server.
- Neu dabei: Die Testbank nannte in ihren Bankparametern wie die HypoVereinsbank einen fremden Rechnernamen
  (`hbci.bank.test`, Zugangsart 2) und antwortete nur unter der eingestellten Adresse. Im Node-RED-Lauf gingen
  alle 34 Anfragen an die eingestellte, `msg.bank.url` nannte sie, und das Skript hätte jede andere abgewiesen;
  mit dem echten `fetch` ebenso. Mit den installierten Dateien lief außerdem ein Ablauf in der Art der
  HypoVereinsbank: Verfahren 904 mit TAN-Eingabe bei jeder Anmeldung, HKTAN Version 6, Konten und Umsätze.
- Nicht geprüft: der Umstieg von einem installierten 0.2.1 oder einer der beiden früheren Testfassungen und
  andere Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1.

## Testpaket 0.2.2-beta.4

So wurde das Testpaket 0.2.2-beta.4 am 10.12.2026 gebaut und geprüft:

- Gebaut aus `bc42a98` (`npm pack`, 58.078 Bytes), bytegleich mit einem Bau aus dem sauberen Export des Commits
  (SHA-256 `1c4d041c398216abd97e204e133b70de910ed4601dae72c725c5b41bf6943a10`). Die Commits danach ändern nur
  Tests und Dokumentation, nicht `lib/` und `nodes/`. Mit diesem Paket ist der Nutzer am selben Tag gegen die
  Sparkasse gelaufen.
- Geprüft wie 0.2.2-beta.3: in ein leeres Verzeichnis installiert (Abhängigkeiten wie in der Lock-Datei, die
  installierten Dateien gleich dem Export) und damit gegen die Testbank abgerufen, im Ablauf der VR-Bank und
  in dem der HypoVereinsbank; Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1) mit Konten, 4 und 1
  Buchungen, „nur neue Buchungen“ und einer HTML-Seite statt einer Antwort (34 Anfragen, alle an die
  eingestellte Adresse und mit berichtigten Köpfen); dazu der ganze Weg mit dem echten `fetch` gegen einen
  lokalen HTTPS-Server.
- Neu dabei, jeweils gegen eine Testbank in der Art der Sparkasse (Verfahren 923 mit Pflicht-TAN-Medium, nur
  „Alle Geräte“ bekannt): Im Node-RED-Lauf endete der Abruf ohne Eintrag mit `CONFIG`, und hinausgegangen
  waren nur die erste Anmeldung und ihr Dialogende; nach einem Deploy mit dem TAN-Medium „Alle Geräte“ kamen
  Konten und Umsätze, alle 12 Anfragen mit HKTAN nannten die Bezeichnung, die erste als ISO 8859-1. Mit dem
  echten `fetch` ebenso. Mit den installierten Dateien lief außerdem der Weg des Nutzers: Ablehnung mit
  `default`, `AUTH_BLOCKED` beim nächsten Auslöser, nach einem Neustart ohne Eintrag `CONFIG`, mit Eintrag
  die Konten.
- Nicht geprüft: der Umstieg von einem installierten 0.2.1 oder einer der früheren Testfassungen in einem
  laufenden Node-RED und andere Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1. Die CI lief danach mit
  diesem Stand (siehe „Befehle“).

## Paket 0.2.2

Das Paket 0.2.2 wurde am 10.12.2026 so vorbereitet, gebaut und geprüft:

- Gebaut aus `1a6972d` (`npm pack`, 60.267 Bytes), bytegleich mit einem Bau aus dem sauberen Export des Commits
  (SHA-256 `263b36e10f683632885c6edf4a980e176203291429d89e8f27cd64d0580b40ad`). Der Commit danach ändert nur
  diese Datei. Gegenüber dem Testpaket 0.2.2-beta.4 sind `package.json` (Versionsnummer), `README.md`,
  `nodes/fints-request.html` (ein Hilfetext) und das Beispiel `examples/TAN eingeben.json` anders; `lib/` und
  die übrigen Dateien unter `nodes/` sind gleich.
- In ein leeres Verzeichnis installiert: Abhängigkeiten wie in der Lock-Datei, die installierten Dateien
  gleich dem Export. Damit gegen die Testbank abgerufen im Ablauf der VR-Bank, der HypoVereinsbank und der
  Sparkasse (dort auch der Weg des Nutzers: Ablehnung mit `default`, Sperre, nach dem Neustart `CONFIG`
  ohne und Konten mit TAN-Medium).
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1), dreimal: im Ablauf der VR-Bank (Konten, 4 und 1
  Buchungen, „nur neue Buchungen“, eine HTML-Seite statt einer Antwort; 34 Anfragen, alle an die eingestellte
  Adresse und mit berichtigten Köpfen), im Ablauf der Sparkasse (ohne TAN-Medium `CONFIG`, nach einem Deploy
  mit „Alle Geräte“ Konten und Umsätze) und mit dem Beispiel *TAN eingeben*, so wie es im Paket liegt
  (Formular, TAN per POST, Konten; die TAN in keiner Antwort und keiner Ausgangsnachricht). Der Import-Dialog
  zeigt beide Beispiele.
- Umstieg im laufenden Node-RED: 0.2.1 aus der Registry installiert und eingerichtet, 0.2.2 darüber
  hochgeladen (`pending_version` 0.2.2), neu gestartet: keine neue Erstanmeldung, die abgelegte
  Kundensystem-ID, nichts gilt als neu.
- Der ganze Weg mit dem echten `fetch` gegen einen lokalen HTTPS-Server: Konten, Umsätze, Kontostand.
- lib-fints 1.6.0 war am 10.12.2026 weiter die neueste Fassung; in der Registry standen vom Paket 0.2.0,
  0.2.1 und `0.0.0-stage`.
- Schritt 3 ist erledigt: Push `3121b91..96300f1` am 10.12.2026, die CI in allen sieben Kombinationen grün
  mit je 170 Tests (siehe „Befehle“). Der Commit des Pakets (`1a6972d`) liegt darin; `96300f1` ändert danach
  nur diese Datei.
- Mit genau diesem Paket hat der Nutzer am 10.12.2026 gegen die VR-Bank und die HypoVereinsbank abgerufen
  („Abruf gegen VR-Bank und HypoVereinsbank funktioniert mit 0.2.2“; welche Abrufe, hat er nicht gesagt).
  Gegen die Sparkasse ist es nicht gelaufen; dort lief 0.2.2-beta.4, mit demselben Code unter `lib/`.

## Veröffentlichung 0.2.2

So lief 0.2.2 am 10.12.2026, und was daraus folgt:

- Nach dem Abruf des Nutzers mit dem fertigen Paket: Push `96300f1..ccd48f5` (nur CHANGELOG und diese
  Datei), die CI in allen sieben Kombinationen grün mit je 170 Tests (Lauf 48603541688; Node.js 18.20.8,
  20.20.2, 22.23.5, 24.22.3 und 26.14.0 mit Node-RED 3.1.15, 4.1.18 und 5.0.10), im Log nachgesehen.
- Tag `v0.2.2` auf `ccd48f5` und Release mit `compeso-node-red-contrib-fints-0.2.2.tgz` (60.267 Bytes, SHA-256
  `263b36e10f683632885c6edf4a980e176203291429d89e8f27cd64d0580b40ad`), bytegleich mit einem Bau aus dem
  sauberen Export des getaggten Commits und mit der Datei, die der Nutzer getestet hat. GitHub nennt für den
  Anhang dieselbe Prüfsumme (`digest` in den Angaben zum Release); herunterladen muss man ihn dafür nicht.
  Der Text des Releases ist der Abschnitt aus dem CHANGELOG, zurückgelesen und verglichen.
- `npm publish --access public` durch den Nutzer aus dem Verzeichnis auf dem sauberen Stand des Tags, nach
  `npm login` (die Anmeldung war wieder abgelaufen, `npm whoami` → E401). In der Registry seit 18:12:48 UTC:
  `latest` zeigt auf 0.2.2, `gitHead` ist `ccd48f5`, kein lokaler Pfad, `dist.integrity` und `dist.shasum`
  gleichen der Datei aus dem Release, 18 Dateien, Abhängigkeit `lib-fints` 1.6.0 (npm 11.20.0, Node.js
  26.12.1). Zwischen Tag und Veröffentlichung nichts committen: Sonst trägt npm einen Commit ein, der nicht
  auf GitHub liegt.
- Die Registry braucht nach der Veröffentlichung einen Augenblick, und npm merkt sich ihren Eintrag fünf
  Minuten lang: Der Nutzer meldete „durch“, die Registry kannte 0.2.2 erst rund eine Minute später, und
  eine Installation Sekunden danach scheiterte auf diesem Rechner mit `ETARGET` („No matching version
  found“), weil npm noch den Eintrag von vorher im Zwischenspeicher hatte. `npm view <Paket>@<Fassung>
  --prefer-online` zeigt den wahren Stand; mit der Installation zur Prüfung fünf Minuten warten.
- Danach mit Namen und Fassung aus der Registry in ein leeres Node-RED 5.0.10 (Node.js 26.12.1) installiert
  (`POST /nodes` mit `module` und `version`) und gegen die Testbank abgerufen: ohne Abweichung, beide
  Beispiele im Import-Dialog. Die installierten Dateien gleichen dem Export des Tags, die Abhängigkeiten
  denen der Lock-Datei.
- Flow Library: Der Katalog vom 10.12.2026 (18:12 UTC, zwei Sekunden vor der Veröffentlichung erzeugt) führte
  0.2.1. Die Palette findet 0.2.2 erst nach „request refresh“ auf der Seite des Nodes.

## Testpaket 0.2.3-beta.1

So wurde das Testpaket 0.2.3-beta.1 am 10.12.2026 gebaut und geprüft:

- Gebaut aus `d9e005d` (`npm pack`, 67.225 Bytes, 18 Dateien), bytegleich mit einem Bau aus dem sauberen Export
  des Commits (SHA-256 `8e720887609b84171cde30587c78f8fdb7c6357391f10b5621cc9501132a1f13`). Die Commits danach
  ändern nur diese Datei und den CHANGELOG, das Paket also nicht. Kein Tag, kein Release, nicht
  veröffentlicht.
- Mit genau diesem Paket hat der Nutzer am 10.12.2026 in seiner Installation mit drei Banken gearbeitet und
  gemeldet: „Funktioniert bei allen drei Banken“ (ohne Einzelheiten, siehe „Stand“).
- In ein leeres Verzeichnis installiert: Abhängigkeiten wie in der Lock-Datei, die installierten Dateien
  gleich dem Export. Damit gegen die Testbank abgerufen: im Ablauf der VR-Bank (Freigabe je Anmeldung,
  Umsätze in Teilen; Produktversion 0.2.3), der HypoVereinsbank und der Sparkasse (ohne TAN-Medium `CONFIG`,
  und `tanOptions` nennt das eine erlaubte Verfahren mit Pflichtangabe, nicht die vier chipTAN-Verfahren aus
  den Bankparametern; nach einem Deploy mit „Alle Geräte“ Konten, und die Auswahl nennt die Bezeichnung),
  gegen eine Bank mit zwei Verfahren (`CONFIG`, Auswahl mit beiden, mit dem gewählten die Konten) und mit
  falscher PIN (`BANK`, dann `AUTH_BLOCKED`, ein Versuch bei der Bank).
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1), eingebettet wie bei den früheren Testpaketen,
  diesmal mit drei Testbanken in einem Prozess, unterschieden an der FinTS-URL; jede andere Adresse hätte das
  Skript abgewiesen, angefragt wurde keine. Beide Node-Typen und beide Beispiele vorhanden, lib-fints 1.6.0.
  Im Ablauf der VR-Bank: Konten, 4 und 1 Buchungen, der zweite Abruf mit „nur neue Buchungen“ gab nichts aus
  (33 Anfragen). Im Ablauf der Sparkasse: ohne TAN-Medium `CONFIG`, der Endpunkt nennt 923 mit Pflichtangabe;
  nach einem Deploy der geänderten Nodes mit „Alle Geräte“ die Konten, und der Endpunkt nennt die
  Bezeichnung. Mit zwei Verfahren: `CONFIG`, der Endpunkt nennt beide und kein automatisches. Der Endpunkt
  selbst: vor dem ersten Abruf eine leere Auswahl, 404 für eine unbekannte ID, einen deaktivierten
  Bankzugang und einen anderen Node-Typ, keine Zugangsdaten in den Antworten. Alle Anfragen gingen an die
  eingestellte Adresse und mit berichtigten Köpfen hinaus.
- Die Oberfläche im Browser (eingebauter Browser der Claude-App, Node-RED 5.0.10, dunkles Erscheinungsbild),
  erst mit den Nodes aus dem Arbeitsverzeichnis (`nodesDir`), am Ende mit dem hochgeladenen Paket. Neuer
  Bankzugang neben einem vorhandenen: Die Produkt-ID ist vorbelegt, darunter steht die Herkunft; nach
  „Hinzufügen“ und Deploy liefert Node-RED sie für den neuen Bankzugang, und die erste Anmeldung gelingt
  damit. Der Abruf endet mit `CONFIG` (TAN-Medium fehlt); beim nächsten Öffnen zeigt der Dialog das Verfahren
  923 als Auswahl und den Hinweis auf die Pflichtangabe. „Alle Geräte“ eingetragen, deployt, Erstanmeldung
  gelungen; danach steht das TAN-Medium als Auswahl da. „andere Nummer …“ und „andere Bezeichnung …“ zeigen
  das Feld neben der Auswahl. Bei der Bank mit zwei Verfahren: Auswahl ohne Vorgabe, 972 gewählt und
  gespeichert (`tanMethodId` im Flow), die Anmeldung ging mit 972 hinaus. Mit verschiedenen Produkt-IDs:
  Auswahl neben dem Feld, die Übernahme wurde gespeichert. Zwei Dinge am Aussehen fielen dabei auf und sind
  behoben: Die Zeilen mit Auswahl waren breiter als die übrigen, und der Hinweiskasten blieb bei 450 px.
- Umstieg im laufenden Node-RED: 0.2.2 aus der Registry installiert (`POST /nodes` mit `module` und
  `version`), VR-Bank und Sparkasse eingerichtet, das Testpaket darüber hochgeladen (`pending_version`
  0.2.3-beta.1), neu gestartet. Die Auswahl steht sofort bereit, aus dem Stand, den 0.2.2 abgelegt hat: ohne
  Anfrage an die Bank, und die Datei bleibt, wie sie war. Danach keine neue Erstanmeldung, dieselbe
  Kundensystem-ID, nichts gilt als neu; der Stand hat weiter den Aufbau von 0.2.2.
- Nicht geprüft: der Weg mit dem echten `fetch` gegen einen lokalen HTTPS-Server (daran ändert die Fassung
  nichts), das Paket in anderen Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1 (die Tests liefen auch mit
  Node-RED 4.1.18 und 3.1.15, siehe „Befehle“), der Dialog im hellen Erscheinungsbild
  und in anderen Browsern, ein Editor mit `adminAuth` (dass der Endpunkt die Berechtigung verlangt, prüft nur
  ein Test an der Anmeldung der Route). Die CI lief danach mit diesem Stand (siehe „Befehle“).
- Die Skripte waren wieder Wegwerfskripte außerhalb des Repositorys. Das eingebettete Node-RED bekam drei
  Testbanken (`createFakeBank` je FinTS-URL, `globalThis.fetch` verteilt nach Adresse), dazu zwei Adressen
  zum Nachsehen: eine mit dem, was die Banken gesehen haben (`bank.trace()`, Adressen, Köpfe, TAN-Medien),
  und eine mit dem, was ein Function-Node aus den Ausgängen gesammelt hat. Telemetrie, Touren und Katalog
  waren abgeschaltet (`telemetry.enabled: false`, `editorTheme.tours: false`, `palette.catalogues: []`). Nach
  einer Änderung an einer Editor-Datei muss Node-RED neu starten und die Seite neu geladen werden: Es liest
  die HTML-Dateien der Nodes beim Start.

## Paket 0.2.3

Das Paket 0.2.3 wurde am 10.12.2026 so vorbereitet, gebaut und geprüft:

- Gebaut aus `310631c` (`npm pack`, 67.315 Bytes, 18 Dateien), bytegleich mit einem Bau aus dem sauberen Export
  des Commits (SHA-256 `a81aab33a557b59057cd70767cedace38d75b1f553891d40e34ac7e48505287d`). Der Commit danach
  ändert nur diese Datei. Gegenüber dem Testpaket 0.2.3-beta.1 sind `package.json` (Versionsnummer) und
  `README.md` anders; `lib/`, `nodes/` und `examples/` sind gleich, und es sind dieselben 18 Dateien.
- In ein leeres Verzeichnis installiert: Abhängigkeiten wie in der Lock-Datei, die installierten Dateien
  gleich dem Export. Damit gegen die Testbank abgerufen wie beim Testpaket: im Ablauf der VR-Bank, der
  HypoVereinsbank und der Sparkasse (ohne TAN-Medium `CONFIG` und die Auswahl mit Pflichtangabe, mit „Alle
  Geräte“ die Konten), gegen eine Bank mit zwei Verfahren und mit falscher PIN (`BANK`, dann
  `AUTH_BLOCKED`, ein Versuch bei der Bank).
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1): beide Node-Typen, beide Beispiele, lib-fints 1.6.0.
  Dieselben Abläufe wie beim Testpaket mit demselben Ergebnis (VR-Bank: Konten, 4 und 1 Buchungen, „nur neue
  Buchungen“; Sparkasse: `CONFIG`, nach einem Deploy mit „Alle Geräte“ die Konten; zwei Verfahren: `CONFIG`
  mit beiden in der Auswahl; der Endpunkt mit 404 für unbekannte, deaktivierte und fremde Nodes), alle
  Anfragen an die eingestellte Adresse und mit berichtigten Köpfen, Produktversion 0.2.3.
- Der Dialog aus dem hochgeladenen Paket im Browser, diesmal im hellen Erscheinungsbild von Node-RED 5.0.10
  (`prefers-color-scheme: light`): Bankzugang nach der Erstanmeldung mit Auswahl für TAN-Verfahren und
  TAN-Medium, Hinweiskasten und der Auswahl „übernehmen aus …“ neben der Produkt-ID, alles lesbar und in
  einer Flucht. Im dunklen war er mit dem Testpaket angesehen.
- Umstieg von einem installierten 0.2.2 im laufenden Node-RED: 0.2.2 aus der Registry, VR-Bank und Sparkasse
  eingerichtet, 0.2.3 darüber hochgeladen (`pending_version` 0.2.3), neu gestartet. Die Auswahl steht sofort
  bereit, ohne Anfrage an die Bank und ohne dass sich die Datei ändert; keine neue Erstanmeldung, dieselbe
  Kundensystem-ID, nichts gilt als neu.
- Umstieg von der installierten Testfassung, der Weg des Nutzers: 0.2.3-beta.1 hochgeladen, VR-Bank
  eingerichtet, Sparkasse ohne TAN-Medium ausgelöst (`CONFIG`, im Stand liegt `allowedTanMethods`), 0.2.3
  darüber hochgeladen (`pending_version` 0.2.3), neu gestartet. Die Auswahl steht sofort bereit, auch die
  der unvollendeten Erstanmeldung; bei der VR-Bank keine neue Erstanmeldung, nichts gilt als neu; nach einem
  Deploy mit „Alle Geräte“ gelingt die Erstanmeldung bei der Sparkasse.
- lib-fints 1.6.0 war am 10.12.2026 weiter die neueste Fassung; in der Registry standen vom Paket 0.2.0,
  0.2.1, 0.2.2 und `0.0.0-stage`.
- Nicht geprüft: der Weg mit dem echten `fetch` gegen einen lokalen HTTPS-Server (zuletzt mit 0.2.2; an
  diesem Weg ändert 0.2.3 nichts), das Paket in anderen Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1,
  ein Editor mit `adminAuth`.
- Schritt 3 ist erledigt: Push `2927f59..9d5f22c` am 10.12.2026 auf Ja des Nutzers, die CI in allen sieben
  Kombinationen grün mit je 192 Tests (siehe „Befehle“). Der Commit des Pakets (`310631c`) liegt darin;
  `9d5f22c` und die Commits danach ändern nur diese Datei und den CHANGELOG.
- Mit genau diesem Paket hat der Nutzer am 10.12.2026 gegen die VR-Bank, die HypoVereinsbank und die
  Sparkasse abgerufen („Abruf funktioniert bei allen drei Banken“; welche Abrufe, hat er nicht gesagt). Bei
  der Sparkasse ist damit zum ersten Mal ein fertiges Paket gelaufen; mit 0.2.2 lief dort nur die
  Testfassung 0.2.2-beta.4. Danach hat er Tag und Release verlangt (Schritt 4).

## Veröffentlichung 0.2.3

So lief 0.2.3 am 10.12.2026, und was daraus folgt:

- Nach den Abrufen des Nutzers mit dem fertigen Paket: Push `9d5f22c..628ddfe` (nur CHANGELOG und diese
  Datei), die CI in allen sieben Kombinationen grün mit je 192 Tests, keiner übersprungen (Lauf 48644438496;
  Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3 und 26.13.1 mit Node-RED 3.1.15, 4.1.18 und 5.0.10), im Log
  nachgesehen.
- Tag `v0.2.3` auf `628ddfe` (einfacher Tag) und Release mit `compeso-node-red-contrib-fints-0.2.3.tgz`
  (67.315 Bytes, SHA-256 `a81aab33a557b59057cd70767cedace38d75b1f553891d40e34ac7e48505287d`), bytegleich mit
  einem Bau aus dem sauberen Export des getaggten Commits und mit der Datei, die der Nutzer getestet hat;
  GitHub nennt für den Anhang dieselbe Prüfsumme. Der Text des Releases ist der Abschnitt aus dem CHANGELOG,
  jeder Absatz und Listenpunkt in einer Zeile, zurückgelesen und verglichen. Angelegt mit
  `gh release create v0.2.3 <Datei> --verify-tag --title v0.2.3 --notes-file <Text>`; `--verify-tag`
  verhindert, dass `gh` einen Tag anlegt, den es auf GitHub noch nicht gibt.
- Zwischen Tag und Veröffentlichung wurde nichts committet. Was über Tag und Release festzuhalten war, lag
  solange außerhalb des Repositorys; in diese Datei kam es erst mit dem Commit nach der Veröffentlichung.
- `npm publish --access public` durch den Nutzer aus dem Verzeichnis auf dem sauberen Stand des Tags. Die
  Anmeldung der Kommandozeile war diesmal gültig (`npm whoami` → `harpau`, kurz vorher nachgesehen). In der
  Registry seit 21:12:08 UTC: `latest` zeigt auf 0.2.3, `gitHead` ist `628ddfe`, kein lokaler Pfad,
  `dist.integrity` und `dist.shasum` gleichen der Datei aus dem Release, 18 Dateien, Abhängigkeit
  `lib-fints` 1.6.0 (npm 11.20.0, Node.js 26.12.1).
- Wieder brauchte die Registry einen Augenblick: Der Nutzer meldete „veröffentlicht“, eine Abfrage gut eine
  halbe Minute vor dem Zeitstempel der Registry kannte 0.2.3 noch nicht. Gewartet hat eine Schleife, die alle
  zehn Sekunden die Angaben der Registry ohne Anmeldung abrief. Die Installation wenige Minuten danach
  gelang ohne `ETARGET`; unmittelbar davor hatte `npm view <Paket>@0.2.3 --prefer-online` den Eintrag im
  Zwischenspeicher erneuert.
- Danach mit Namen und Fassung aus der Registry in ein leeres Node-RED 5.0.10 (Node.js 26.12.1) installiert
  (`POST /nodes` mit `module` und `version`) und gegen die Testbank abgerufen, in den Abläufen der VR-Bank,
  der Sparkasse und einer Bank mit zwei Verfahren: ohne Abweichung, beide Beispiele vorhanden, Produktversion
  0.2.3. Die installierten Dateien gleichen dem Export des Tags, die Abhängigkeiten denen der Lock-Datei.
- Flow Library: Der Katalog vom 10.12.2026 (20:12 UTC, eine Stunde vor der Veröffentlichung erzeugt) führte
  0.2.1, ebenso der von 22:12 UTC, eine Stunde danach: Von selbst kommt eine neue Fassung nicht hinein. Der
  Nutzer hat danach „request refresh“ auf der Seite des Nodes ausgelöst (gemeldet am 11.12.2026; wann genau,
  ist nicht bekannt). Am 11.12.2026 nachgesehen: Die Seite nennt 0.2.3, und der Katalog von 03:12 UTC führt
  0.2.3 mit dem Zeitstempel der Veröffentlichung auf npm. Damit findet die Palette die Fassung. 0.2.2 stand
  in keinem Katalog, der hier gesehen wurde; ob es dazwischen einmal darin war, ist nicht bekannt.
- Der Katalog trägt bei jedem Nachsehen einen Zeitstempel zur zwölften Minute einer Stunde (am 10. und
  11.12.2026: 18:12, 20:12, 22:12 und 03:12 UTC). In welchem Abstand er neu erzeugt wird, sagt das nicht
  sicher; gerechnet werden kann mit ein bis zwei Stunden nach „request refresh“.
- Die README im Paket nennt als Stand, was beim Bau galt: Die Abrufe des Nutzers mit dem fertigen Paket
  0.2.3 stehen dort nicht, nur im CHANGELOG und hier. Mit der nächsten Fassung nachziehen.

## Testpaket 0.2.4-beta.1

So wurde das Testpaket 0.2.4-beta.1 am 12.12.2026 gebaut und geprüft:

- Gebaut aus `d4dca10` (`npm pack`, 67.536 Bytes, 18 Dateien), bytegleich mit einem Bau aus dem sauberen Export
  des Commits (SHA-256 `d9b27e199cbb196a811eac98030fcd81af4a27923f5881e5c8c2be50cbeb2a3c`). Der Commit danach
  ändert nur diese Datei. Kein Tag, kein Release, nicht veröffentlicht; gepusht ist der Stand erst nach dem
  Abruf des Nutzers (siehe unten). Ein erster Bau aus
  `d632111` (67.464 Bytes) ist verworfen: Danach kam noch hinzu, dass nur 301, 302, 303, 307 und 308 als
  Umleitung gelten. Alles Folgende ist mit dem endgültigen Paket gelaufen. Gegenüber 0.2.3 sind
  `package.json` (Versionsnummer, lib-fints 1.7.0), `README.md`, `lib/answer.js`, `lib/session.js` und
  `lib/envelope.js` (dort nur ein Kommentar) anders; `nodes/` und `examples/` sind gleich.
- In ein leeres Verzeichnis installiert: lib-fints 1.7.0, die Abhängigkeiten wie in der Lock-Datei, die
  installierten Dateien gleich dem Export. Damit gegen die Testbank abgerufen: im Ablauf der VR-Bank (Freigabe
  je Anmeldung, Umsätze in Teilen; 31 Anfragen, Produktversion 0.2.4); in dem der HypoVereinsbank mit zwei
  Adressen in den Bankparametern und einer Bank, die nur unter der eingestellten antwortet (alle Anfragen an
  die eingestellte, und `bpd.url` ist die eingestellte; mit der Adresse der Bank im Stand, wie 0.2.3 sie
  ablegt, ebenso, und die Zeile dazu steht einmal im Log); in dem der Sparkasse (ohne TAN-Medium `CONFIG` und
  die Auswahl mit Pflichtangabe, mit „Alle Geräte“ Konten, Umsätze, Kontostand); gegen eine Bank mit zwei
  Verfahren; mit falscher PIN (`BANK`, dann `AUTH_BLOCKED`, ein Versuch bei der Bank); mit einer Umleitung
  (`REQUEST`, keine Anfrage an das Ziel), einer Antwort mit unmaskiertem At-Zeichen (gelesen) und einer
  HTML-Seite (`REQUEST`).
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1), eingebettet wie bei den früheren Testpaketen, mit
  drei Testbanken in einem Prozess: beide Node-Typen, beide Beispiele, lib-fints 1.7.0. Im Ablauf der VR-Bank:
  Konten, 4 und 1 Buchungen, „nur neue Buchungen“ erst 5, dann nichts, Kontostand. Eine HTML-Seite statt einer
  Antwort und eine Umleitung (307) enden mit `REQUEST` und den neuen Meldungen; zur Umleitung ging eine
  Anfrage hinaus und keine an ihr Ziel. Im Ablauf der Sparkasse: ohne TAN-Medium `CONFIG`, der Endpunkt nennt
  923 mit Pflichtangabe; nach einem Deploy der geänderten Nodes mit „Alle Geräte“ Konten und Umsätze. Mit
  zwei Verfahren: `CONFIG`, der Endpunkt nennt beide. Der Endpunkt selbst: 404 vor dem Deploy, für eine
  unbekannte ID und einen anderen Node-Typ, vor dem ersten Abruf eine leere Auswahl, keine Zugangsdaten.
  96 Anfragen, alle an die eingestellten Adressen und mit berichtigten Köpfen.
- Umstieg von einem installierten 0.2.3 im laufenden Node-RED: 0.2.3 aus der Registry (`POST /nodes` mit
  `module` und `version`; lib-fints 1.6.0), drei Testbanken eingerichtet (VR-Bank, eine wie die
  HypoVereinsbank mit TAN-Eingabe, eine wie die Sparkasse), je *Konten* und *Umsätze* mit „nur neue
  Buchungen“. 0.2.3 legte dabei bei allen dreien die Adresse aus den Bankparametern ab, bei der Bank wie die
  HypoVereinsbank `https://hbci.bank.test`. Das Testpaket darüber hochgeladen (`pending_version`
  0.2.4-beta.1), neu gestartet: 0.2.4-beta.1 mit lib-fints 1.7.0. Die Auswahl im Bankzugang steht sofort
  bereit, ohne Anfrage an die Bank und ohne dass sich die Datei ändert. Danach bei allen dreien: nichts gilt
  als neu, Kontostand, keine neue Erstanmeldung (kein HKSYN, `syncedAt` unverändert), die abgelegte
  Kundensystem-ID, keine TAN und keine Freigabe bei den beiden Banken, die sie nur einmal verlangen. Alle
  Anfragen gingen an die eingestellten Adressen, obwohl jeder der drei Stände eine andere trägt; jede andere
  Adresse hätte das Skript abgewiesen, angefragt wurde keine. Die Zeile dazu steht je Bankzugang einmal im
  Log, sonst keine Warnung, und die Adresse der Bank bleibt im Stand stehen.
- Der ganze Weg mit dem echten `fetch` von Node.js 26.12.1 gegen einen lokalen HTTPS-Server, hinter dem die
  Testbank stand: Konten, Umsätze, Kontostand (21 Anfragen). Antwortete der Server mit einer Umleitung (307,
  308, 302) auf einen zweiten lokalen Server, endete der Abruf mit `REQUEST` und der neuen Meldung; es ging
  je eine Anfrage hinaus, und beim Ziel kam nichts an. Eine HTML-Seite mit HTTP 200 wird gemeldet wie bisher.
- lib-fints 1.7.0 war am 12.12.2026 die neueste Fassung; in der Registry standen vom Paket 0.2.0 bis 0.2.3
  und `0.0.0-stage`, `latest` zeigt auf 0.2.3.
- Mit genau diesem Paket hat der Nutzer am 12.12.2026 gegen die VR-Bank, die HypoVereinsbank und die
  Sparkasse abgerufen („Abruf funktioniert bei allen drei Banken mit 0.2.4-beta.1“; welche Abrufe, hat er
  nicht gesagt). Die Commits danach ändern nur diese Datei und den CHANGELOG, das Paket also nicht.
- Danach, auf Ja des Nutzers: Push `ede4609..226f432` am 12.12.2026, die CI in allen sieben Kombinationen
  grün mit je 205 Tests (siehe „Befehle“). `git push` über SSH scheiterte dabei an der Prüfung des
  Rechnerschlüssels („Host key verification failed“): In der Liste bekannter Rechner fehlte `github.com`.
  Der Schlüssel, den der Server vorlegte, war der, den GitHub selbst nennt (`gh api meta`,
  `ssh_key_fingerprints`). Gepusht ist über HTTPS mit der Anmeldung von `gh`, nur für diesen einen Aufruf
  (`git -c url."https://github.com/".insteadOf="git@github.com:" -c credential.helper= -c
  credential.helper='!gh auth git-credential' push origin main`); an der Konfiguration von Git und SSH ist
  nichts geändert. Den Eintrag wieder anzulegen ist Sache des Nutzers; am Abend des 12.12.2026 stand er
  wieder da, und der Push ging über SSH wie gewohnt.
- Nicht geprüft: das Paket in anderen Fassungen als Node-RED 5.0.10 (die Tests liefen auch mit Node-RED
  4.1.18 und 3.1.15, lokal und in der CI, siehe „Befehle“); der Dialog des Bankzugangs im Browser (an
  `nodes/` ändert die Fassung nichts).
- Die Skripte waren wieder Wegwerfskripte außerhalb des Repositorys. Das eingebettete Node-RED sammelt die
  Ausgänge in einem Objekt aus `functionGlobalContext`; der Function-Node dafür darf die Eigenschaften der
  Statusnachricht nicht über die eigene Kennung legen (`payload.from` ist beim Umsatzabruf das Anfangsdatum).

## Paket 0.2.4

Das Paket 0.2.4 wurde am 12.12.2026 so vorbereitet, gebaut und geprüft:

- Gebaut aus `b1ceed2` (`npm pack`, 67.581 Bytes, 18 Dateien), bytegleich mit einem Bau aus dem sauberen Export
  des Commits (SHA-256 `a6c4456fd8dff95f068f5a1d814699e49332bdd27bbeaf954ce6d098dca33f53`). Der Commit danach
  ändert nur diese Datei. Gegenüber dem Testpaket 0.2.4-beta.1 sind `package.json` (Versionsnummer) und
  `README.md` anders; `lib/`, `nodes/` und `examples/` sind gleich, und es sind dieselben 18 Dateien.
- In ein leeres Verzeichnis installiert: lib-fints 1.7.0, Abhängigkeiten wie in der Lock-Datei, die
  installierten Dateien gleich dem Export. Damit gegen die Testbank abgerufen wie beim Testpaket, mit
  demselben Ergebnis: im Ablauf der VR-Bank (31 Anfragen, Produktversion 0.2.4), der HypoVereinsbank (auch mit
  der Adresse der Bank im Stand; die Zeile dazu steht einmal im Log) und der Sparkasse (ohne TAN-Medium
  `CONFIG` und die Auswahl mit Pflichtangabe, mit „Alle Geräte“ Konten, Umsätze, Kontostand), gegen eine Bank
  mit zwei Verfahren, mit falscher PIN (`BANK`, dann `AUTH_BLOCKED`, ein Versuch bei der Bank), mit einer
  Umleitung (`REQUEST`, keine Anfrage an das Ziel), einer Antwort mit unmaskiertem At-Zeichen (gelesen) und
  einer HTML-Seite (`REQUEST`).
- Upload in ein leeres Node-RED 5.0.10 (Node.js 26.12.1): beide Node-Typen, beide Beispiele, lib-fints 1.7.0.
  Dieselben Abläufe wie beim Testpaket mit demselben Ergebnis (VR-Bank: Konten, 4 und 1 Buchungen, „nur neue
  Buchungen“ erst 5, dann nichts, Kontostand; HTML-Seite und Umleitung mit `REQUEST`; Sparkasse: `CONFIG`,
  nach einem Deploy mit „Alle Geräte“ Konten und Umsätze; zwei Verfahren: `CONFIG` mit beiden in der Auswahl;
  der Endpunkt mit 404 für unbekannte und fremde Nodes), 96 Anfragen, alle an die eingestellten Adressen und
  mit berichtigten Köpfen, Produktversion 0.2.4.
- Umstieg von einem installierten 0.2.3 im laufenden Node-RED: 0.2.3 aus der Registry (lib-fints 1.6.0), drei
  Testbanken eingerichtet (VR-Bank, eine wie die HypoVereinsbank, eine wie die Sparkasse), 0.2.4 darüber
  hochgeladen (`pending_version` 0.2.4), neu gestartet: 0.2.4 mit lib-fints 1.7.0. Die Auswahl im Bankzugang
  steht sofort bereit, ohne Anfrage an die Bank und ohne dass sich die Datei ändert. Bei allen dreien: nichts
  gilt als neu, Kontostand, keine neue Erstanmeldung, die abgelegte Kundensystem-ID, alle Anfragen an die
  eingestellten Adressen, obwohl jeder Stand eine andere trägt; die Zeile dazu steht je Bankzugang einmal im
  Log, sonst keine Warnung.
- Umstieg von der installierten Testfassung, der Weg des Nutzers: 0.2.4-beta.1 hochgeladen, dieselben drei
  Testbanken eingerichtet, 0.2.4 darüber hochgeladen (`pending_version` 0.2.4), neu gestartet. Dasselbe
  Ergebnis; hier liegt im Stand die eingestellte Adresse, und im Log steht keine Zeile dazu. Die Bankzugänge
  des Nutzers sind mit Fassungen bis 0.2.2 angemeldet worden; ihren Stand bildet der Umstieg von 0.2.3 nach.
- Der ganze Weg mit dem echten `fetch` von Node.js 26.12.1 gegen einen lokalen HTTPS-Server: Konten, Umsätze,
  Kontostand (21 Anfragen); Umleitungen (307, 308, 302) enden mit `REQUEST`, je eine Anfrage, und beim Ziel
  kam nichts an; eine HTML-Seite mit HTTP 200 wird gemeldet wie bisher.
- lib-fints 1.7.0 war am 12.12.2026 weiter die neueste Fassung; in der Registry zeigt `latest` auf 0.2.3.
- Die Skripte waren die der Testfassung: Wegwerfskripte außerhalb des Repositorys, im flüchtigen Verzeichnis
  jener Sitzung noch vorhanden und vor dem Ausführen gelesen. Für die Umstiege nimmt eine Kopie die erwartete
  Fassung und die Ausgangsfassung als Angabe entgegen.
- Nicht geprüft: ein Abruf gegen eine echte Bank mit dem fertigen Paket (gelaufen ist dort die Testfassung,
  siehe „Stand“); das Paket in anderen Fassungen als Node-RED 5.0.10 mit Node.js 26.12.1 (die Tests liefen in
  der CI mit dem Stand der Testfassung in allen sieben Kombinationen); der Dialog des Bankzugangs im Browser
  (an `nodes/` ändert die Fassung nichts). Die CI lief danach mit diesem Stand (siehe „Befehle“).

## Veröffentlichung 0.2.4

So lief 0.2.4 am 12.12.2026, und was daraus folgt:

- Push `226f432..4213885` auf Ja des Nutzers, die CI in allen sieben Kombinationen grün mit je 205 Tests,
  keiner übersprungen (Lauf 49004827036; Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3 und 26.13.1 mit Node-RED
  3.1.15, 4.1.18 und 5.0.10), im Log nachgesehen.
- Tag `v0.2.4` auf `4213885` (einfacher Tag) und Release mit `compeso-node-red-contrib-fints-0.2.4.tgz`
  (67.581 Bytes, SHA-256 `a6c4456fd8dff95f068f5a1d814699e49332bdd27bbeaf954ce6d098dca33f53`), bytegleich mit
  einem Bau aus dem sauberen Export des getaggten Commits; GitHub nennt für den Anhang dieselbe Prüfsumme. Der
  Text des Releases ist der Abschnitt aus dem CHANGELOG, jeder Absatz und Listenpunkt in einer Zeile,
  zurückgelesen und verglichen. Gefragt war nach Push, Tag und Release; der Nutzer antwortete „Ja, pushen und
  taggen“. Das ist als Ja zur ganzen Frage gelesen und ihm so gesagt worden, mit dem Hinweis, dass sich das
  Release wieder löschen lässt; er hat danach veröffentlicht.
- Push und Tag gingen über HTTPS mit der Anmeldung von `gh` hinaus, wie beim Testpaket beschrieben: SSH
  scheiterte weiter an der Prüfung des Rechnerschlüssels. Für den Tag: `git -c … push origin
  refs/tags/v0.2.4`.
- Zwischen Tag und Veröffentlichung wurde nichts committet; was festzuhalten war, lag solange außerhalb des
  Repositorys.
- `npm publish --access public` durch den Nutzer aus dem Verzeichnis auf dem sauberen Stand des Tags, nach
  `npm login` (die Anmeldung war wieder abgelaufen, `npm whoami` → E401). In der Registry seit 17:46:47 UTC:
  `latest` zeigt auf 0.2.4, `gitHead` ist `4213885`, kein lokaler Pfad, `dist.integrity` und `dist.shasum`
  gleichen der Datei aus dem Release, 18 Dateien, Abhängigkeit `lib-fints` 1.7.0 (npm 11.20.0, Node.js
  26.12.1).
- Wieder brauchte die Registry einen Augenblick: Der Nutzer meldete „durch“, Abfragen um 17:46:36 und
  17:46:49 UTC kannten 0.2.4 noch nicht, die um 17:46:59 UTC kannte es. Gewartet hat eine Schleife, die alle
  zehn Sekunden die Angaben der Registry ohne Anmeldung abrief. Die Installation gleich danach gelang ohne
  `ETARGET`; unmittelbar davor hatte `npm view <Paket>@0.2.4 --prefer-online` den Eintrag im Zwischenspeicher
  erneuert.
- Danach mit Namen und Fassung aus der Registry in ein leeres Node-RED 5.0.10 (Node.js 26.12.1) installiert
  (`POST /nodes` mit `module` und `version`) und gegen die Testbank abgerufen, in den Abläufen der VR-Bank,
  der Sparkasse und einer Bank mit zwei Verfahren, dazu eine HTML-Seite und eine Umleitung statt einer
  Antwort: ohne Abweichung, beide Beispiele vorhanden, lib-fints 1.7.0, Produktversion 0.2.4. Die
  installierten Dateien gleichen dem Export des Tags, die Abhängigkeiten denen der Lock-Datei.
- Flow Library: Der Katalog vom 12.12.2026 (17:12 UTC, eine gute halbe Stunde vor der Veröffentlichung
  erzeugt) führte 0.2.3. Der Nutzer hat danach „request refresh“ auf der Seite des Nodes ausgelöst (gemeldet
  gegen 18:14 UTC). Um 18:15 UTC nannte die Seite 0.2.4 („Latest version“ in ihren Angaben, „Updated 28 minutes
  ago“); der Katalog von 18:12 UTC führte noch 0.2.3. Ob er die Fassung zu dem Zeitpunkt schon hätte kennen
  können, ist nicht bekannt: Wann genau der Nutzer ausgelöst hat, hat er nicht gesagt. Der nächste Katalog
  (19:12 UTC) führt 0.2.4 mit dem Zeitstempel der Veröffentlichung auf npm, nachgesehen um 19:16 UTC. Damit
  findet die Palette die Fassung. Gewartet hat ein Skript im Hintergrund, das alle fünf Minuten die
  Kopfzeilen des Katalogs abfragte und ihn nur lud, wenn er sich geändert hatte.
- Der Katalog trug am 12.12.2026 nacheinander die Zeitstempel 17:12, 18:12 und 19:12 UTC: Er wird offenbar
  stündlich zur zwölften Minute neu erzeugt. Nach „request refresh“ ist mit höchstens gut einer Stunde zu
  rechnen, wenn die Seite des Nodes die neue Fassung schon nennt.
- In der Woche vom 05. bis 11.12.2026 zählte npm 642 Abrufe des Pakets (api.npmjs.org); in diese Woche
  fielen 0.2.1, 0.2.2 und 0.2.3.
- Was über die Veröffentlichung festzuhalten war, ging danach auf Verlangen des Nutzers hinaus: Push
  `4213885..3f1823a` (nur diese Datei), die CI in allen sieben Kombinationen grün mit je 205 Tests (Lauf
  49009257249, dieselben Fassungen), im Log nachgesehen. Der Tag bleibt auf `4213885`.

## Testpaket 0.2.5-beta.1

So wurde das Testpaket 0.2.5-beta.1 am 24.12.2026 gebaut und geprüft:

- Gebaut aus `26caf0f` (`npm pack`, 73.426 Bytes, 18 Dateien), bytegleich mit einem Bau aus dem sauberen Export des
  Commits (SHA-256 `bbe19ddd19b4f79ba030d63066356e06869d671dd844e5ac99f40185f305aff5`). Die Commits danach ändern
  nur `CLAUDE.md` und diese Datei. Kein Tag, kein Release, nicht veröffentlicht.
- Push `7bbad4d..a834ab7` am 24.12.2026 auf Ja des Nutzers, noch vor einem Abruf gegen echte Banken; über SSH, ohne
  Umweg. Die CI in allen sieben Kombinationen grün mit je 220 Tests, keiner übersprungen (Lauf 51587625528), im Log
  nachgesehen.
- In ein leeres Verzeichnis installiert: Eine frische Installation bekam `fast-xml-parser` 5.12.2, `fast-xml-builder`
  1.3.4 und `is-unsafe` 2.0.4; die Lock-Datei hielt 5.12.1, 1.3.2 und 2.0.3 fest. Sie ist nachgezogen
  (`npm update`), alle Tests bestehen mit den neueren Fassungen, und die Abhängigkeiten gleichen sich wieder.
- Umstieg von einem installierten 0.2.4 im laufenden Node-RED 5.0.10 (Node.js 26.12.1), eingebettet mit drei Testbanken
  in einem Prozess: 0.2.4 hochgeladen und eingerichtet (4 und 1 Buchungen), das Testpaket darüber hochgeladen
  (`pending_version` 0.2.5-beta.1), neu gestartet. Der Stand blieb, keine neue Erstanmeldung, dieselbe
  Kundensystem-ID, nichts galt als neu; danach steht `from` in der Liste der ausgegebenen Buchungen.
- Dort auch die neuen Prüfungen: sechs unbrauchbare Angaben (Konto, Datum, kein Bankzugang) enden mit `CONFIG` ohne
  Anfrage an die Bank; Konto als Zahl und als Objekt; `01.11.2026` ist der 1. November; TAN als Zahl mit fünf Stellen
  und leere TAN gehen nicht hinaus, `012345` als Text gelingt; Sparkasse ohne TAN-Medium `CONFIG`, mit „Alle Geräte“
  die Konten; PIN aus `${FINTS_PIN}` mit Zeilenende gelingt, bei fehlender Variablen `CONFIG` ohne Anfrage. Keine
  Anfrage an eine fremde Adresse, kein Fehlversuch bei den Testbanken, beide Beispiele vorhanden.
- Der Dialog des Bankzugangs im Browser (Node-RED 5.0.10, helles Erscheinungsbild, 1200 px breit): Leere Pflichtfelder
  sind markiert, auch Benutzerkennung und PIN; bei einem vorhandenen Bankzugang ist nichts markiert. Dabei fiel auf,
  dass die Felder in einem Fenster dieser Breite rechts aus dem Dialog ragten: Node-RED macht ihn mindestens so breit
  wie die längste Zeile. Ein Hinweis, den es schon in 0.2.4 gab, war 1180 px lang. Behoben mit
  `contain: inline-size`.
- Fallen beim eingebetteten Node-RED: Ein Konfigurationsknoten, dessen Name seiner eigenen ID gleicht, wurde nicht
  angelegt („Kein Bankzugang ausgewählt“); mit einem anderen Namen lief derselbe Flow.
- Nicht geprüft: ein Abruf gegen eine echte Bank; der Weg mit dem echten `fetch` gegen einen lokalen HTTPS-Server;
  der Dialog in anderen Browsern, im dunklen Erscheinungsbild und mit Node-RED 3.1 und 4.1 (dort liefen die Tests).
  Die Skripte waren Wegwerfskripte außerhalb des Repositorys.

## Paket 0.2.5

Das Paket 0.2.5 wurde am 27.12.2026 so vorbereitet, gebaut und geprüft:

- Anlass: Der Nutzer hat zum Testpaket 0.2.5-beta.1 gemeldet: „Es passt alles“. Vorgeschlagen war, es zu installieren
  und je Bank einmal *Umsätze* oder *Kontostand* abzurufen; Banken und Abrufe hat er nicht genannt.
- Gebaut aus `3f7fe04` (`npm pack`, 73.524 Bytes, 18 Dateien), bytegleich mit einem Bau aus dem sauberen Export des
  Commits (SHA-256 `055d0e31671ac9f697324905fb46f9d6ed7b01e2055576578d318a5a8e94ff9d`). Der Commit danach ändert nur
  diese Datei. Gegenüber dem Testpaket sind nur `package.json` (Versionsnummer) und `README.md` anders.
- Alle 220 Tests lokal bestanden (macOS, Node.js 26.12.1, Node-RED 5.0.10), auch mit `TZ=Asia/Tokyo` und
  `TZ=America/New_York`.
- In ein leeres Verzeichnis installiert: lib-fints 1.7.0 (weiter die neueste Fassung), Abhängigkeiten wie in der
  Lock-Datei, die installierten Dateien gleich dem Paket. In der Registry zeigt `latest` auf 0.2.4.
- Zwei Umstiege im laufenden Node-RED 5.0.10, eingebettet mit drei Testbanken: von 0.2.4 und von 0.2.5-beta.1, dem Weg
  des Nutzers. Beide Male keine neue Erstanmeldung, dieselbe Kundensystem-ID, nichts galt als neu; danach dieselben
  Prüfungen wie beim Testpaket mit demselben Ergebnis, keine Anfrage an eine fremde Adresse, kein Fehlversuch.
- Nicht geprüft: ein Abruf gegen eine echte Bank mit dem fertigen Paket; die CI mit diesem Stand (nicht gepusht);
  der Dialog in anderen Browsern, im dunklen Erscheinungsbild und mit Node-RED 3.1 und 4.1.

## Veröffentlichung 0.2.5

So lief 0.2.5 am 27.12.2026, und was daraus folgt:

- Push `a834ab7..97f7299` auf Ja des Nutzers, die CI in allen sieben Kombinationen grün mit je 220 Tests, keiner
  übersprungen (Lauf 52138159686; Node.js 18.20.8, 20.20.2, 22.24.0, 24.24.0 und 26.15.0 mit Node-RED 3.1.15, 4.1.20 und
  5.0.10), im Log nachgesehen.
- Tag `v0.2.5` auf `97f7299` (einfacher Tag) und Release mit `compeso-node-red-contrib-fints-0.2.5.tgz` (73.524 Bytes,
  SHA-256 `055d0e31671ac9f697324905fb46f9d6ed7b01e2055576578d318a5a8e94ff9d`), bytegleich mit einem Bau aus dem sauberen
  Export des getaggten Commits. Anhang und Text sind zurückgelesen und verglichen. Gefragt war nach Push, Tag und
  Release; der Nutzer antwortete „Ja, pushen und taggen“. Das ist wie bei 0.2.4 als Ja zur ganzen Frage gelesen und ihm
  so gesagt worden. Alles ging über SSH, ohne Umweg. Zwischen Tag und Veröffentlichung wurde nichts committet.
- `npm publish --access public` durch den Nutzer aus dem Verzeichnis, nach `npm login` (die Anmeldung war wieder
  abgelaufen). In der Registry seit 16:39:56 UTC: `latest` zeigt auf 0.2.5, `gitHead` ist `97f7299`, kein lokaler Pfad, die
  Datei von npm ist bytegleich mit der aus dem Release (npm 11.20.0, Node.js 26.12.1).
- Der Nutzer meldete „durch“, bevor die Registry die Fassung kannte. Danach lieferte die Übersicht des Pakets noch eine
  Weile den alten Stand aus dem Zwischenspeicher (`cf-cache-status: HIT`); die Abfrage der einzelnen Fassung
  (`…/node-red-contrib-fints/0.2.5`) antwortete schon.
- Mit Namen und Fassung aus der Registry in ein leeres Node-RED 5.0.10 (Node.js 26.12.1) installiert und gegen drei
  Testbanken abgerufen, mit denselben Prüfungen wie beim Paket: ohne Abweichung, beide Beispiele vorhanden, lib-fints
  1.7.0. Die installierten Dateien gleichen dem Export des Tags, die Abhängigkeiten der Lock-Datei.
- Flow Library: Der Katalog von 10:02 UTC, abgerufen um 16:39 UTC, führte 0.2.4. Er war da mehr als sechs Stunden alt,
  wird also nicht immer stündlich neu erzeugt, wie es am 12.12.2026 aussah. Der Nutzer hat danach „request refresh“
  ausgelöst; um 16:44 UTC nannte die Seite des Nodes 0.2.5, der Katalog von 16:54 UTC führt 0.2.5, nachgesehen um
  16:59 UTC. Damit findet die Palette die Fassung.

## Testpaket 0.3.0-beta.1

Das Testpaket 0.3.0-beta.1 wurde am 27.12.2026 so gebaut und geprüft; gepusht und veröffentlicht ist es nicht:

- Anlass: Der Nutzer hat den Plan „eine Freigabe je Abruf statt je Konto“ mit „Ja, umsetzen“ freigegeben, dazu ein
  lokales Testpaket ohne Push und Veröffentlichung.
- Gebaut aus `1d992bb` (`npm pack`, 77.370 Bytes, 19 Dateien, neu ist `lib/orders.js`), bytegleich mit einem Bau aus
  dem sauberen Export des Commits (SHA-256 `a5f21a3f6db75e1d74f15c96ee6bec45313b2527e260e06440ac4bb49b418f85`). Der
  Commit danach ändert nur diese Datei.
- Alle 248 Tests lokal bestanden (macOS, Node.js 26.12.1, Node-RED 5.0.10), auch mit `TZ=Asia/Tokyo` und
  `TZ=America/New_York`, dazu mit Node-RED 4.1.20 und 3.1.15, dieses auch mit Node.js 18.20.8. Gegenprobe zu den neuen
  Tests: sechs Stellen des neuen Codes einzeln ausgebaut (Frist je Konto, Zurücknehmen ausstehender Aufträge, Zähler
  der Anmeldesperre, Anmelden des Dialogs beim Client, Meldung `approved`, Abbruch als Ausnahme); jedes Mal schlugen
  Tests fehl.
- In ein leeres Verzeichnis installiert: lib-fints 1.7.0 (weiter die neueste Fassung), Abhängigkeiten wie in der
  Lock-Datei, die installierten Dateien gleich dem Paket.
- Im laufenden Node-RED 5.0.10, eingebettet mit vier Testbanken: Umstieg von 0.2.5 und eine Neuinstallation. Beim
  Umstieg keine neue Erstanmeldung, dieselbe Kundensystem-ID, nichts galt als neu. An einer Testbank mit drei Konten
  und Freigabe je Anmeldung verlangte *Kontostand* mit 0.2.5 drei Freigaben und mit dem Testpaket eine, *Umsätze*
  ebenso. Lehnt die Bank das zweite Konto ab, kommt das erste heraus, danach `BANK`; die Anmeldesperre greift nicht,
  und der nächste Abruf gelingt. Die Prüfungen vom Paket 0.2.5 liefen mit demselben Ergebnis, ohne Anfrage an eine
  fremde Adresse und ohne Fehlversuch.
- Nicht geprüft: ein Abruf gegen eine echte Bank; die CI mit diesem Stand (nicht gepusht); der geänderte Hilfetext im
  Browser.

## Testpaket 0.3.0-beta.2

Das Testpaket 0.3.0-beta.2 wurde am 27.12.2026 so gebaut und geprüft; veröffentlicht ist es nicht:

- Anlass: Mit 0.3.0-beta.1 verlangte die HypoVereinsbank eine TAN, mit 0.2.5 keine, und die Nachrichten beider Fassungen
  unterschieden sich nur in der Produktversion. Der Nutzer hat beta.2 mit der festen Produktversion 1.0.0 verlangt.
- Während des Baus meldete er zu beta.1: Bei der HypoVereinsbank kamen alle Konten nach einer einzigen TAN
  (`payload.step` war `login`), und der zweite Abruf verlangte keine mehr.
- Gebaut aus `248d2e5` (`npm pack`, 77.482 Bytes, 19 Dateien), bytegleich mit einem Bau aus dem sauberen Export des
  Commits (SHA-256 `6033cea9fcce8c907b1b56fb9706d915949666fb557b509fabc85846d2c836e0`). Der Commit danach ändert nur
  diese Datei.
- Alle 248 Tests lokal bestanden (macOS, Node.js 26.12.1, Node-RED 5.0.10), auch mit `TZ=Asia/Tokyo` und
  `TZ=America/New_York`, dazu mit Node-RED 4.1.20 und 3.1.15, dieses auch mit Node.js 18.20.8.
- In ein leeres Verzeichnis installiert: lib-fints 1.7.0 (weiter die neueste Fassung), Abhängigkeiten wie in der
  Lock-Datei, die installierten Dateien gleich dem Paket.
- Im laufenden Node-RED 5.0.10, eingebettet mit fünf Testbanken: Umstieg von 0.2.5, Umstieg von 0.3.0-beta.1 und eine
  Neuinstallation. Keine neue Erstanmeldung nach dem Umstieg, nichts galt als neu. An einer Testbank, die den Verzicht an
  die Produktversion knüpft, kostete der Umstieg eine TAN für beide Konten, danach keine; alle Anmeldungen nannten
  1.0.0. Die Prüfungen von beta.1 liefen mit demselben Ergebnis.
- Push `bdc3e31..36cf592` auf Ja des Nutzers, ohne Tag. Die CI in allen sieben Kombinationen grün mit je 248 Tests, keiner
  übersprungen (Lauf 52163387643), im Log nachgesehen. Damit lief der Stand auch unter Linux.
- Nicht geprüft: ein Abruf gegen eine echte Bank mit beta.2.

## Paket 0.3.0

Das Paket 0.3.0 wurde am 28.12.2026 so vorbereitet, gebaut und geprüft:

- Anlass: Gefragt, wie die Abrufe mit 0.3.0-beta.2 bei den drei Banken liefen, hat der Nutzer „Alles passt“ geantwortet.
  Vorgeschlagen waren bei der HypoVereinsbank zwei Abrufe (der erste voraussichtlich mit TAN), bei der Sparkasse
  *Umsätze* für alle Konten und bei der VR-Bank ein gewöhnlicher Abruf; Einzelheiten hat er nicht genannt.
- Gebaut aus `b9d8d1f` (`npm pack`, 77.560 Bytes, 19 Dateien), bytegleich mit einem Bau aus dem sauberen Export des
  Commits (SHA-256 `cdd802bce0c360f28c061a079411b0bc66bfa268fb59adb82568d13dbd796539`). Der Commit danach ändert nur
  diese Datei. Gegenüber dem Testpaket 0.3.0-beta.2 sind nur `package.json` (Versionsnummer) und `README.md` anders.
- Alle 248 Tests lokal bestanden (macOS, Node.js 26.12.1, Node-RED 5.0.10), auch mit `TZ=Asia/Tokyo` und
  `TZ=America/New_York`, dazu mit Node-RED 4.1.20 und 3.1.15, dieses auch mit Node.js 18.20.8.
- In ein leeres Verzeichnis installiert: lib-fints 1.7.0 (weiter die neueste Fassung), Abhängigkeiten wie in der
  Lock-Datei, die installierten Dateien gleich dem Paket, `npm audit` ohne Befund. In der Registry zeigt `latest` auf
  0.2.5.
- Im laufenden Node-RED 5.0.10, eingebettet mit fünf Testbanken: Umstieg von 0.2.5, Umstieg von 0.3.0-beta.2 (dem Weg
  des Nutzers) und eine Neuinstallation. Keine neue Erstanmeldung nach dem Umstieg, nichts galt als neu. An der
  Testbank, die den Verzicht an die Produktversion knüpft, kostete der Umstieg von 0.2.5 eine TAN für beide Konten, der
  von beta.2 keine. Die übrigen Prüfungen liefen wie beim Testpaket.
- Die Prüfskripte liegen nur im temporären Verzeichnis der Sitzung. Ein Neustart des Rechners hatte sie gelöscht; sie
  sind aus dem Protokoll der Sitzung wiederhergestellt.
- Nicht geprüft: ein Abruf gegen eine echte Bank mit dem fertigen Paket; die CI mit diesem Stand (nicht gepusht).

## Veröffentlichung 0.3.0

So lief 0.3.0 am 28.12.2026, und was daraus folgt:

- Push `36cf592..77dad7c` auf Ja des Nutzers, die CI in allen sieben Kombinationen grün mit je 248 Tests, keiner
  übersprungen (Lauf 52254591874; Node.js 18.20.8, 20.20.2, 22.24.0, 24.24.0 und 26.15.0 mit Node-RED 3.1.15, 4.1.20 und
  5.0.10), im Log nachgesehen.
- Tag `v0.3.0` auf `77dad7c` (einfacher Tag) und Release mit `compeso-node-red-contrib-fints-0.3.0.tgz` (77.560 Bytes,
  SHA-256 `cdd802bce0c360f28c061a079411b0bc66bfa268fb59adb82568d13dbd796539`), bytegleich mit einem Bau aus dem sauberen
  Export des getaggten Commits. Anhang und Text sind zurückgelesen und verglichen. Gefragt war nach Push, Tag und
  Release; der Nutzer antwortete wie bei 0.2.5 „Ja, pushen und taggen“. Zwischen Tag und Veröffentlichung wurde nichts
  committet.
- `npm publish --access public` durch den Nutzer aus dem Verzeichnis; angemeldet war er schon. In der Registry seit
  08:18:07 UTC: `latest` zeigt auf 0.3.0, `gitHead` ist `77dad7c`, kein lokaler Pfad, die Prüfsummen gleichen der Datei
  aus dem Release (npm 11.20.0, Node.js 26.12.1).
- Die Paketdatei selbst lieferte npm zunächst nicht aus: Bis mindestens 08:20:48 UTC kam 404, und die Installation mit
  leerem Zwischenspeicher scheiterte mit `E404`; die Statusseite von npm meldete keine Störung. Um 08:23:08 UTC war die
  Datei da, bytegleich mit der aus dem Release. Die erste Prüfung der Installation war in dieser Zeit trotzdem gelungen,
  weil npm die Datei aus dem Zwischenspeicher des Rechners nahm. Bei 0.2.5 ist darauf nicht geachtet worden.
- Mit Namen und Fassung aus der Registry installiert, beide Male mit leerem Zwischenspeicher, sodass die Datei von npm
  kam: in ein leeres Verzeichnis und in ein leeres Node-RED 5.0.10 (Node.js 26.12.1), dort mit fünf Testbanken und
  denselben Prüfungen wie beim Paket. Ohne Abweichung, beide Beispiele vorhanden, lib-fints 1.7.0, die Signaturen der
  Registry gültig. Die installierten Dateien gleichen dem Export des Tags, die Abhängigkeiten der Lock-Datei.
- Flow Library: „request refresh“ hat der Nutzer ausgelöst, nachdem die Datei auf npm da war. Um 08:33 UTC nannte die Seite
  des Nodes 0.3.0, der Katalog war noch der von 01:35 UTC mit 0.2.5. Der Katalog von 08:49 UTC führt 0.3.0, nachgesehen
  um 08:51 UTC. Damit findet die Palette die Fassung.
