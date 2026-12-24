# node-red-contrib-fints

Node-RED-Nodes, die über FinTS 3.0 (PIN/TAN) Kontoumsätze, Kontostände und Kontenlisten deutscher Banken
lesen. Das Paket heißt `@compeso/node-red-contrib-fints` (bis 0.2.0-beta.3 `node-red-contrib-fints`), das
Repository liegt unter `Harpau/node-red-contrib-fints` auf GitHub. Erster Einsatzfall ist eine VR-Bank (Rechenzentrum Atruvia) mit VR SecureGo plus, also Freigabe in
der Banking-App statt TAN-Eingabe.

Oberfläche, Fehlermeldungen, Kommentare, Tests und Dokumentation sind deutsch. Das bleibt so.

## Stand

Veröffentlicht ist 0.2.4: seit dem 12.12.2026 mit Tag `v0.2.4` und Release auf GitHub und als
`@compeso/node-red-contrib-fints` auf npmjs.com. In der Flow Library von Node-RED ist das Paket seit dem
02.12.2026 angemeldet; ihr Katalog, in dem die Palette sucht, führt seit dem 12.12.2026 0.2.4, nachdem der
Nutzer „request refresh“ ausgelöst hat. 0.2.0 vom
02.12.2026 war die erste veröffentlichte Fassung (0.1.0 war der erste Stand, 0.2.0-beta.1 bis beta.3 waren
Testfassungen unter dem Namen `node-red-contrib-fints`), 0.2.1 folgte am 07.12.2026, 0.2.2 am 10.12.2026,
0.2.3 am selben Tag und 0.2.4 am 12.12.2026.
0.2.1 hebt lib-fints von 1.5.3 auf 1.6.0 (Anlass und Folgen unter „Eigenheiten von lib-fints“). Vorausgegangen
ist die Testfassung 0.2.1-beta.1 mit demselben Code: als Paket gebaut, geprüft und dem Nutzer übergeben (siehe
„Veröffentlichung“), der damit am 07.12.2026 gegen seine Bank abgerufen und Erfolg gemeldet hat. 0.2.1
unterscheidet sich davon nur in Versionsnummer und Dokumentation.
0.2.2 macht den Node bei der HypoVereinsbank und bei Sparkassen nutzbar. Die Fassung ist aus vier
Testfassungen hervorgegangen. Anlass: Der
Nutzer hat mit 0.2.1 eine zweite Bank eingerichtet, die HypoVereinsbank, und die Erstanmeldung scheiterte
dort an einer Antwort, die keine lesbare FinTS-Nachricht war (siehe „Wissen über FinTS und Atruvia“,
HypoVereinsbank). 0.2.2-beta.1 vom 09.12.2026 sagt in so einem Fall, was ankam, und gibt eine solche Antwort
nicht mehr an die Bibliothek weiter, die daran hängen bleiben kann (`lib/answer.js`). 0.2.2-beta.2 vom
10.12.2026 füllt Signatur- und Verschlüsselungskopf jeder Nachricht so, wie andere FinTS-Programme es tun
(`lib/envelope.js`); dahinter stand ein Verdacht, der sich nicht bestätigt hat. Mit beta.2 und Debug-Option
ist der Nutzer am 10.12.2026 gegen die HypoVereinsbank gelaufen, und das Log zeigte die Ursache: Die
Bibliothek schickt nach der ersten Antwort an die Adresse aus den Bankparametern, und unter der antwortet
bei dieser Bank kein FinTS-Server. 0.2.2-beta.3 schickt deshalb jede Anfrage an die eingestellte FinTS-URL
(`_requestAddress` in `lib/session.js`). Damit ist dem Nutzer am 10.12.2026 die Erstanmeldung bei der
HypoVereinsbank gelungen, mit TAN-Eingabe: *Konten und TAN-Verfahren* lieferte drei Konten. Danach liefen
dort *Kontostand* und *Umsätze* ohne weitere TAN. Gegen die VR-Bank lief 0.2.2-beta.3 am 10.12.2026 mit
Erfolg (Angabe des Nutzers, ohne Einzelheiten). Am selben Tag richtete der Nutzer eine dritte Bank ein, die
eine bayerische Sparkasse, und dort lehnte die Bank die Anmeldung mit 0.2.2-beta.3 ab: Die Bibliothek hatte als
TAN-Medium den erfundenen Namen `default` geschickt (siehe „Wissen über FinTS und Atruvia“, Sparkasse).
0.2.2-beta.4 nennt die Bezeichnung aus dem Bankzugang schon in der Anmeldung und meldet sich ohne
Bezeichnung gar nicht erst an, wenn das Verfahren eine verlangt (`_chooseTanMedia`, `_applyTanMedia` in
`lib/session.js`). Mit 0.2.2-beta.4 und dem TAN-Medium „Alle Geräte“ gelang dem Nutzer dort am 10.12.2026
die Erstanmeldung, mit Freigabe in der App: *Konten und TAN-Verfahren* lieferte vier Konten. Danach liefen
dort *Kontostand* und *Umsätze* ohne weitere Freigabe. Damit läuft der Node bei allen drei Banken des Nutzers.
0.2.2 unterscheidet sich von 0.2.2-beta.4 in Versionsnummer, Dokumentation, einem Hilfetext
(`nodes/fints-request.html`) und dem Beispiel *TAN eingeben*; `lib/` ist unverändert.
0.2.3 ist am 10.12.2026 vorbereitet, getaggt und veröffentlicht worden, jeder Schritt auf Verlangen des
Nutzers (siehe „Veröffentlichung“); der Arbeitsstand ist der veröffentlichte. Vorausgegangen ist die
Testfassung
0.2.3-beta.1 vom selben Tag, seit dem Push `ccd48f5..2927f59` auf GitHub (`main`); 0.2.3 unterscheidet sich
davon nur in Versionsnummer und Dokumentation, `lib/` und `nodes/` sind gleich. Die Fassung bringt zwei
Hilfen im Dialog des Bankzugangs, die der Nutzer sich nach der Einrichtung seiner drei Banken gewünscht hat.
Die Produkt-ID wird aus den vorhandenen Bankzugängen übernommen (nur Editor). TAN-Verfahren und TAN-Medium
stehen zur Auswahl, sobald die Bank sie dem Node genannt hat: Der Node legt die erlaubten Verfahren schon
nach der ersten Anmeldung der Erstanmeldung ab (`allowedTanMethods` im Stand), und ein Admin-Endpunkt gibt
sie dem Editor (`tanOptions` in `lib/session.js`, `GET fints-config/<id>/tan-methods`). Aus dem Editor heraus
meldet sich nichts bei der Bank an. Die Oberfläche ist am 10.12.2026 im Editor von Node-RED 5.0.10 gegen die
Testbank ausprobiert (siehe „Veröffentlichung“). Der Nutzer hat das Testpaket am selben Tag bei sich
installiert und gemeldet: „Funktioniert bei allen drei Banken“. Gefragt war nach der Auswahl in seinen drei
Bankzugängen gleich nach dem Neustart, nach der vorbelegten Produkt-ID in einem neuen Bankzugang und,
freigestellt, nach einem Abruf. Was davon er ausprobiert hat und ob dabei Abrufe gegen die Banken liefen, hat
er nicht gesagt; als Lauf gegen eine echte Bank zählt die Meldung unten deshalb nicht. Änderungswünsche am
Dialog hat er nicht genannt. Mit dem fertigen Paket 0.2.3 hat er am 10.12.2026 gegen alle drei Banken
abgerufen und gemeldet: „Abruf funktioniert bei allen drei Banken“. Vorgeschlagen war je Bank ein
gewöhnlicher Abruf, *Umsätze* oder *Kontostand*; welche es waren, hat er nicht gesagt.
0.2.4 ist am 12.12.2026 vorbereitet, getaggt und veröffentlicht worden, jeder Schritt nach außen auf Ja des
Nutzers (siehe „Veröffentlichung“); der Arbeitsstand ist der veröffentlichte. Vorausgegangen ist die
Testfassung 0.2.4-beta.1 vom selben Tag,
seit dem Push `ede4609..226f432` auf GitHub (`main`); 0.2.4 unterscheidet sich davon nur in Versionsnummer
und Dokumentation, `lib/` und `nodes/` sind gleich. Die Fassung hebt lib-fints von 1.6.0 auf 1.7.0, auf
Verlangen des Nutzers,
nachdem der Autor der Bibliothek dessen beide Issues darin behoben hat (siehe „Eigenheiten von lib-fints“).
Im Node ändert sich damit: Die Prüfung jeder Antwort auf At-Zeichen ist entfallen, weil der Dekoder von 1.7.0
nicht mehr hängen bleibt (Zufallsprüfung, siehe dort). Der Node sorgt selbst dafür, dass keiner Umleitung
gefolgt wird, und meldet eine Umleitung mit ihrem Ziel. Ob der Austausch einer Nachricht gescheitert ist,
erkennt er daran, dass er es mitgelesen hat (`exchangeFailed`), nicht mehr nur an leeren Rückmeldungen.
Geblieben sind die Prüfung auf den Nachrichtenkopf, die eingestellte Adresse (`_requestAddress`), die
Berichtigung der Köpfe und der Schutz vor dem erfundenen TAN-Medium. Mit dem Testpaket hat der Nutzer am
12.12.2026 gegen seine drei Banken abgerufen und gemeldet: „Abruf funktioniert bei allen drei Banken mit
0.2.4-beta.1“. Damit ist lib-fints 1.7.0 zum ersten Mal gegen echte Banken gelaufen. Vorgeschlagen war je
Bank ein gewöhnlicher Abruf, *Umsätze* oder *Kontostand*; welche es waren und ob im Log etwas stand, hat er
nicht gesagt. Eine Erstanmeldung ist mit lib-fints 1.7.0 gegen keine echte Bank gelaufen: Die drei
Bankzugänge des Nutzers waren schon angemeldet. Gefragt, ob gepusht und nach grüner CI 0.2.4 lokal
vorbereitet werden soll, hat er mit „Ja, pushen“ geantwortet; beides ist am selben Tag geschehen, danach
auf sein Ja Push, Tag und Release und `npm publish` durch ihn selbst (siehe „Veröffentlichung“, „So lief
0.2.4“). Mit dem fertigen Paket 0.2.4 ist gegen keine echte Bank abgerufen worden; gelaufen ist dort die
Testfassung, von der es sich nur in Versionsnummer und README unterscheidet.
Der Arbeitsstand ist 0.2.5-beta.1 vom 24.12.2026, eine Testfassung: nicht gepusht, nicht veröffentlicht, gegen
keine echte Bank gelaufen. Sie ist aus einer Durchsicht des ganzen Pakets hervorgegangen, die der Nutzer verlangt
hat („ausschließlich lesend“, mit Vorschlägen); mit „0.2.5 beginnen“ hat er das erste von drei vorgeschlagenen
Paketen freigegeben. Sie weist Angaben ab, die der Node bisher falsch las oder überging: Datum (`parseDay` liest
nur Schreibweisen mit einer einzigen Lesart), Konto (`accountSelector`), TAN (`readTan`), PIN und Kennungen
(`unusableValue` in `lib/session.js`). „Nur neue Buchungen“ behält, was der Abruf umfasst, und merkt sich den
frühesten abgerufenen Tag (`from`). Die Kundensystem-ID ist in der Debug-Ausgabe geschwärzt, der Dialog markiert
leere Pflichtfelder, Hilfe und README sind ergänzt. Welche Nachrichten an die Bank gehen, ändert sich nicht. Die
beiden anderen Pakete stehen unter „Offene Punkte“.
Alle Tests laufen gegen eine simulierte Bank (`test/fake-bank.js`). **Gegen eine echte Bank ist der Code
fünfzehnmal mit Erfolg gelaufen,** jedes Mal ausgelöst vom Nutzer: zwölfmal mit lib-fints bis 1.6.0, dreimal
mit 1.7.0 (die Abrufe mit 0.2.4-beta.1 am 12.12.2026). Achtmal gegen dieselbe VR-Bank: am 29.11.2026
mit 0.2.0-beta.1 (Konten, Umsatzabruf, App-Freigabe), am 01.12.2026 mit 0.2.0-beta.3 (Konten und TAN-Verfahren, Umsätze,
Kontostand, „nur neue Buchungen“), am 02.12.2026 mit 0.2.0 (Umstieg vom alten Paket ohne neue
Erstanmeldung, Umsätze, Kontostand, „nur neue Buchungen“), am 07.12.2026 mit 0.2.1-beta.1 (Umsätze,
Kontostand, Konten und TAN-Verfahren), am 10.12.2026 dreimal: mit 0.2.2-beta.3 („der Abruf
funktioniert“), mit dem fertigen Paket 0.2.2 („Abruf … funktioniert mit 0.2.2“) und mit dem fertigen Paket
0.2.3 („Abruf funktioniert bei allen drei Banken“), und am 12.12.2026 mit dem Testpaket 0.2.4-beta.1
(„Abruf funktioniert bei allen drei Banken mit 0.2.4-beta.1“); welche Abrufe es waren,
hat der Nutzer alle vier Male nicht gesagt. Alles funktionierte; die Bank verlangt aber für
jede Anmeldung eine Freigabe (siehe „Offene Punkte“). Viermal gegen die HypoVereinsbank: am 10.12.2026
mit 0.2.2-beta.3 (Erstanmeldung mit TAN-Eingabe, Konten und TAN-Verfahren, Kontostand, Umsätze), mit dem
fertigen Paket 0.2.2 und mit dem fertigen Paket 0.2.3, am 12.12.2026 mit dem Testpaket 0.2.4-beta.1 (je ein
Abruf, nicht näher genannt), nach drei
Versuchen am 09. und 10.12.2026 (0.2.1, 0.2.2-beta.1, 0.2.2-beta.2), die alle in der Erstanmeldung
scheiterten. Dreimal gegen die Sparkasse: am 10.12.2026 mit 0.2.2-beta.4 (Erstanmeldung mit Freigabe
in der App, Konten und TAN-Verfahren, Kontostand, Umsätze) und mit dem fertigen Paket 0.2.3, am 12.12.2026
mit dem Testpaket 0.2.4-beta.1 (je ein Abruf, nicht näher genannt), nach einem Versuch am 10.12.2026 mit
0.2.2-beta.3, der an
der Anmeldung scheiterte. Bei dem griff zum ersten Mal in einem echten Lauf die Anmeldesperre: Der Node zählte die Ablehnung, und der
nächste Auslöser fünf Minuten später endete mit `AUTH_BLOCKED`; die Sparkasse zählte danach weiter nur die
zwei Zugriffe der ersten Anmeldung. **Was in einem gewöhnlichen Abruf nicht vorkommt, ist sonst
nur gegen die Testbank gelaufen:** die Korrekturen an der Anmeldesperre aus
0.2.0, die Erkennung unlesbarer Umsätze, Umsätze in Teillieferungen (ob es sie in einem echten Lauf gab, ist
nicht bekannt), die strenge Liste der gesehenen Buchungen, `msg.resetAuthBlock`. Die Schwärzung der
Debug-Ausgabe lief in den Läufen gegen die HypoVereinsbank vom 10.12.2026: Benutzerkennung, Kunden-ID,
Produkt-ID, PIN und TAN standen in den Logs, die der Nutzer kopierte, als `***`. Was darüber
hinaus über die Atruvia-Server bekannt ist, stammt aus Erfahrungsberichten, nicht aus eigener Beobachtung.
Meldet der Nutzer weitere Ergebnisse aus echten Läufen, gehören sie in die Testbank und in den Abschnitt
„Wissen über FinTS und Atruvia“.

## Befehle

| Befehl | Zweck |
| --- | --- |
| `npm ci` | Abhängigkeiten installieren. Für Entwicklung und Tests ist Node.js ab 22.9 nötig (Node-RED 5). |
| `npm test` | Alle Tests. Ohne Netzwerk, dauert wenige Sekunden. |
| `node --test --test-name-pattern="PIN" test/session.test.js` | Einzelne Tests. |
| `npm run dev` | Lokales Node-RED auf Port 1880 (`PORT=…` ändert ihn), lädt `nodes/` aus dem Arbeitsverzeichnis. |
| `npm pack` | Installierbares Paket `compeso-node-red-contrib-fints-<version>.tgz`. |

Vor jedem Commit muss `npm test` fehlerfrei sein.

`package.json` verspricht Node.js ab 18 und Node-RED ab 3.1.0. Die CI (`.github/workflows/test.yml`) prüft
das bei jedem Push als Matrix: Node-RED 3.1 und 4.1 mit Node.js 18, Node-RED 4.1 mit Node.js 20 und 22,
Node-RED 5.0 mit Node.js 22, 24 und 26. Jeder Lauf endet nach spätestens 15 Minuten (`timeout-minutes`),
falls ein Test hängen bleibt. `package-lock.json` hält Node-RED 5.0 fest; für eine ältere Fassung
ersetzt der Workflow sie nach `npm ci` (`npm install --no-save node-red@4.1`), lokal geht es genauso. Wer
`engines` oder `node-red.version` ändert, ändert die Matrix und die README mit. Lokal ausprobiert am
01.12.2026 unter macOS mit Node.js 18.20.8, 20.20.2, 22.23.5, 24.23.0 und 26.12.1 gegen Node-RED 3.1.0,
3.1.15, 4.1.18 und 5.0.10 (nicht jede Kombination): überall alle Tests bestanden. In der CI unter Ubuntu
liefen am 02.12.2026 alle sieben Kombinationen mit je 116 Tests (Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3
und 26.13.1). Seit 0.2.1-beta.1 (lib-fints 1.6.0) sind es 126 Tests. Sie liefen am 07.12.2026 lokal unter
macOS mit Node.js 26.12.1 und Node-RED 5.0.10, auch mit `TZ=Asia/Tokyo` und `TZ=America/New_York`, und für
0.2.1 in der CI in allen sieben Kombinationen (Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3 und 26.13.1 mit
Node-RED 3.1.15, 4.1.18 und 5.0.10). Seit 0.2.2-beta.1 sind es 146 Tests, seit 0.2.2-beta.2 155,
seit 0.2.2-beta.3 158, seit 0.2.2-beta.4 168, nach dem Lauf gegen die Sparkasse 170. Sie liefen am 09. und 10.12.2026 zunächst nur lokal unter macOS mit Node.js 26.12.1
und Node-RED 5.0.10. Seit dem Push `3b0923b..5293df2` vom 10.12.2026 auch in der CI: alle sieben
Kombinationen grün mit je 158 Tests (Lauf 48524023946; Node.js 18.20.8, 20.20.2, 22.23.5, 24.23.0 und
26.13.1 mit Node-RED 3.1.15, 4.1.18 und 5.0.10), im Log nachgesehen. Nach dem Push `5293df2..3121b91` vom
selben Tag, mit dem Stand von 0.2.2-beta.4 und den Tests zur Sparkasse: wieder alle sieben Kombinationen grün,
je 170 Tests, keiner übersprungen (Lauf 48586062244; Node.js 18.20.8, 20.20.2, 22.23.5, 24.23.0 und 26.14.0
mit Node-RED 3.1.15, 4.1.18 und 5.0.10), im Log nachgesehen. Mit dem Stand von 0.2.2 (Push
`3121b91..96300f1` vom 10.12.2026) ebenso: alle sieben Kombinationen grün, je 170 Tests (Lauf 48601018053;
Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3 und 26.13.1 mit Node-RED 3.1.15, 4.1.18 und 5.0.10). Einen der
sieben Jobs führte GitHub dabei noch gut eine Minute als laufend, als der Lauf schon als beendet galt und
sein Log vollständig war; nachgesehen ist deshalb im Log und über die Jobs der API. Die Testbank antwortet seit
0.2.2-beta.1 mit `Response`-Objekten, wie `fetch` sie liefert, und der Node reicht sie durch einen `Proxy`
an die Bibliothek; das geht auch unter Node.js 18. Seit 0.2.3-beta.1 sind es 192 Tests. Sie liefen am
10.12.2026 lokal unter macOS mit Node.js 26.12.1 und Node-RED 5.0.10, auch mit `TZ=Asia/Tokyo` und
`TZ=America/New_York`, dazu mit Node-RED 4.1.18 und 3.1.15 (`npm install --no-save node-red@4.1`, danach
`npm ci`). Seit dem Push `ccd48f5..2927f59` vom 10.12.2026, den der Nutzer nach seinem eigenen Versuch mit
dem Testpaket verlangt hat, auch in der CI: alle sieben Kombinationen grün mit je 192 Tests, keiner
übersprungen (Lauf 48627814856; Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3 und 26.14.0 mit Node-RED 3.1.15,
4.1.18 und 5.0.10), im Log nachgesehen. Damit lief der Admin-Endpunkt des Bankzugangs erstmals auch mit
Node.js 18 bis 24. Mit dem Stand von 0.2.3 (Push `2927f59..9d5f22c` vom 10.12.2026) ebenso: alle sieben
Kombinationen grün, je 192 Tests, keiner übersprungen (Lauf 48642445087; Node.js 18.20.8, 20.20.2, 22.23.5,
24.22.3 und 26.13.1 mit Node-RED 3.1.15, 4.1.18 und 5.0.10), im Log nachgesehen. Ebenso mit dem getaggten
Commit `628ddfe` (Push `9d5f22c..628ddfe`, Lauf 48644438496, dieselben Fassungen). Seit 0.2.4-beta.1
(lib-fints 1.7.0) sind es 205 Tests. Sie liefen am 12.12.2026 lokal unter macOS mit Node.js 26.12.1 und
Node-RED 5.0.10, auch mit `TZ=Asia/Tokyo` und `TZ=America/New_York`, dazu mit Node-RED 4.1.18 und 3.1.15. Seit
dem Push `ede4609..226f432` vom 12.12.2026 auch in der CI: alle sieben Kombinationen grün mit je 205 Tests,
keiner übersprungen (Lauf 49002014277; Node.js 18.20.8, 20.20.2, 22.23.5, 24.22.3 und 26.13.1 mit Node-RED
3.1.15, 4.1.18 und 5.0.10), im Log nachgesehen. Damit lief lib-fints 1.7.0 erstmals auch mit Node.js 18 bis
24. Mit dem Stand von 0.2.4, dem getaggten Commit `4213885` (Push `226f432..4213885` vom 12.12.2026), ebenso:
alle sieben Kombinationen grün, je 205 Tests, keiner übersprungen (Lauf 49004827036, dieselben Fassungen), im
Log nachgesehen.

Seit 0.2.5-beta.1 sind es 220 Tests. Sie liefen am 24.12.2026 lokal unter macOS mit Node.js 26.12.1 und Node-RED
5.0.10, auch mit `TZ=Asia/Tokyo` und `TZ=America/New_York`, dazu mit Node-RED 4.1.20 und 3.1.15; in der CI noch
nicht. Gezählt wird mit `npm test`: `node --test` ohne Dateiliste zählt `test/fake-bank.js` als weiteren Test mit.

## Regeln ohne Ausnahme

1. **Kein Kontakt zu einer echten Bank.** Tests, Skripte und Claude-Sitzungen sprechen nur mit der Testbank,
   die `globalThis.fetch` ersetzt. Abrufe gegen die echte Bank löst ausschließlich der Nutzer selbst aus.
   Jeder Anmeldeversuch zählt bei der Bank; mehrere falsche sperren das Online-Banking.
2. **PIN und TAN verlassen den Arbeitsspeicher nicht.** Nicht in Dateien, Logs, Fehlermeldungen,
   Status-Nachrichten oder Ausgangsnachrichten. Die Debug-Ausgabe von lib-fints enthielt bis 1.5.3 PIN und
   TAN; seither lässt die Bibliothek sie selbst weg. Darauf verlässt sich der Node nicht: Die Ausgabe läuft
   weiter nur durch `lib/redact.js`. Tests prüfen beides und dürfen nicht abgeschwächt werden. Aus einer
   Antwort der Bank, die keine FinTS-Nachricht ist, zitiert eine Fehlermeldung höchstens den Titel einer
   HTML-Seite oder einen kurzen Text, nie mehr, und auch das nur geschwärzt (`redactValues`): Eine Fehlerseite
   kann die Anfrage zitieren, und in der steht die PIN.
3. **`.node-red-dev/` nicht lesen, nicht committen.** Dort können echte Zugangsdaten und Kontodaten des
   Nutzers liegen. `.claude/settings.json` sperrt das Lesen; das gilt sinngemäß auch für `cat`, `grep` und Ähnliches.
4. **Die Anmeldesperre nicht aufweichen.** Nach einer von der Bank abgelehnten Anmeldung gibt es keinen
   automatischen weiteren Versuch, nach zwei Ablehnungen in Folge nur noch nach `msg.resetAuthBlock = true`
   (`lib/session.js`: `_checkBlocked`, `_looksLikeAuthFailure`, `_registerAuthFailure`). Das gilt auch für
   eine Ablehnung, die erst nach einer Zeitüberschreitung oder einem Deploy eintrifft (`_waitForAbandoned`,
   `_lateResponse`), und zwar vom Zählerstand beim Absenden aus, auch wenn inzwischen ein `msg.resetAuthBlock`
   eingetroffen ist (`sentWith`): Aufheben lässt sich nur, was die Bank schon beantwortet hat. Ohne speicherbaren Stand gibt es keinen Kontakt zur Bank: `_requireStorage` speichert
   vor jedem Aufruf und meldet sonst `STORAGE`, weil sich eine Ablehnung nicht über einen Neustart hinweg
   zählen ließe. Fällt das Speichern erst während eines Aufrufs aus, wird die Antwort der Bank trotzdem
   ausgewertet (`_persist`), und eine Ablehnung bleibt für die nächste Sitzung im Arbeitsspeicher
   (`unsavedAuthFailures`). Vor und nach einem Deploy legen zwei Sitzungen denselben Zugang ab; deshalb wird
   der Zähler vor jedem Aufruf und vor dem Weiterzählen abgeglichen, und es gilt der höhere Wert
   (`_adoptKnownAuthFailures`). Eine beschädigte Datei mit dem Stand ist ein Fehler (`STORAGE`), kein
   Neuanfang (`JsonFileStore`), ebenso ein Inhalt mit unbekanntem Aufbau (`_readStored`), und
   das Deaktivieren eines Bankzugangs löscht seinen Stand nicht (`stillConfigured`): Das alles hätte den
   Zähler sonst stillschweigend auf null gesetzt. Der Zähler gehört zum Konfigurationsknoten, nicht zu den
   eingetragenen Angaben: Er bleibt, wenn Bankleitzahl, Adresse oder Benutzerkennung geändert werden
   (`_loadState`); nur die Bankdaten beginnen dann von vorn. Die Frist, mit der lib-fints seit 1.6.0 Anfragen
   abbrechen kann (`HttpClient.timeoutMs`), bleibt ungenutzt: Eine Ablehnung in der verspäteten Antwort käme
   sonst nie an; ein Test prüft, dass sie nicht gesetzt ist. Keine automatischen
   Wiederholungen einbauen, auch nicht „nur einmal“.
5. **Nur lesen.** Überweisungen und andere Aufträge, die Geld bewegen, werden nicht eingebaut, solange der
   Nutzer das nicht ausdrücklich verlangt.
6. **Wartezeiten der Bank einhalten.** Bei der App-Freigabe nennt die Bank, wie lange vor der ersten und
   zwischen weiteren Statusabfragen zu warten ist und wie viele erlaubt sind. Nicht schneller abfragen.

## Aufbau

- `nodes/fints-config.*` – Konfigurationsknoten „Bankzugang“. Hält eine `BankSession`; Produkt-ID,
  Benutzerkennung und PIN sind Node-RED-Credentials. Die Laufzeit-Datei meldet einen Admin-Endpunkt an
  (`GET fints-config/<id>/tan-methods`, Berechtigung `fints-config.read`): Er gibt dem Editor, was
  `session.tanOptions()` aus dem Stand liest, und sonst nichts. Das Skript der Editor-Datei belegt die
  Produkt-ID aus den anderen Bankzugängen vor (`prepareProductId`) und stellt TAN-Verfahren und TAN-Medium
  zur Auswahl (`prepareTanChoice`): eine Auswahl vor dem Eingabefeld, gespeichert wird weiter, was im Feld
  steht (`showChoice`, `bindChoice`).
- `nodes/fints-request.*` – der sichtbare Node „FinTS“. Dünn: Eingaben prüfen, Session aufrufen, Nachrichten
  und Status erzeugen, bereits ausgegebene Buchungen merken. Was keine TAN sein kann, geht nicht an die Bank
  (`readTan`), denn eine falsche TAN zählt dort als Fehlversuch; eine Nachricht mit `msg.tan` löst nie einen Abruf
  aus, auch nicht mit einer leeren. `msg.account` nimmt auch das Konto an, das der Node selbst ausgibt; nennt es
  keines, ist das ein Fehler, nicht „alle Konten“ (`accountSelector`).
- `lib/session.js` – die eigentliche Logik je Bankzugang: Erstanmeldung in zwei Schritten, Wahl des
  TAN-Verfahrens, Warten auf Freigabe, Anmeldesperre, dauerhafte Ablage der Bankdaten. Alle Aufrufe laufen
  nacheinander, auch über eine Zeitüberschreitung oder ein Deploy hinweg. Jede Anfrage geht an die
  eingestellte FinTS-URL (`_requestAddress`), nicht an eine Adresse aus den Bankparametern oder aus
  abgelegten Bankdaten. Verlangt das
  TAN-Verfahren die Bezeichnung eines TAN-Mediums, legt der Node sie fest, bevor er sich mit dem Verfahren
  anmeldet (`_chooseTanMedia`), und trägt sie selbst bei der Bibliothek ein (`_applyTanMedia`). Welche
  TAN-Verfahren die Bank erlaubt, steht schon nach der ersten Anmeldung der Erstanmeldung im Stand
  (`_noteAllowedTanMethods`, Feld `allowedTanMethods`), nach der Anmeldung mit dem Verfahren samt dessen
  TAN-Medien; mit der abgeschlossenen Erstanmeldung entfällt das Feld wieder, weil dann alles in
  `bankingInformation` steht. `tanOptions()` liest daraus die Auswahl für den Editor, ohne etwas zu ändern
  und ohne die Bank zu fragen; ein Stand ohne das Feld, wie 0.2.2 ihn ablegt, genügt ihr.
- `lib/normalize.js` – Buchungen in flache JSON-Objekte umformen, stabile IDs berechnen, Datumsumrechnung,
  `SeenTracker` für „nur neue Buchungen“. Er vergisst Buchungen nach 800 Tagen, aber keine, die der Abruf noch
  umfasst, und führt je Konto den frühesten abgerufenen Tag (`from`, seit 0.2.5): Mit „nur merken“ zählt, was davor
  liegt, als Bestand. Fehlt `from` (Liste aus einer früheren Fassung), verschluckt er nichts. Eine beschädigte Liste oder eine mit unbekanntem Aufbau ist ein
  Fehler; der Node prüft das vor dem Kontakt zur Bank (`verify`) und meldet `STORAGE`. Als leer behandelt,
  kämen alle Buchungen noch einmal oder würden mit „beim ersten Abruf nur merken“ verschluckt.
- `lib/answer.js` – Antworten der Bank, die keine lesbare FinTS-Nachricht sind. Der Node liest jede Antwort
  mit (`watchAnswers`), gibt der Bibliothek nur, was mit einem Nachrichtenkopf beginnt (`refusal`), und
  beschreibt für die Fehlermeldung, was stattdessen ankam (`inspectAnswer`, `describeAnswer`), auch eine
  Umleitung. Er merkt sich, mit welchen Fehlern der Austausch einer Nachricht gescheitert ist
  (`exchangeFailed`). Dafür greift er in `fetch` ein, aber nur für den einen Aufruf, mit dem die Bibliothek
  eine Nachricht abschickt (`withWatchedFetch`); siehe „Eigenheiten von lib-fints“. Über denselben Eingriff
  legt der Aufrufer fest, was hinausgeht (`prepare`) und wohin (`address`), und erfährt jede FinTS-Nachricht der
  Bank, bevor die Bibliothek sie ausgibt (`received`; so ist auch eine eben zugeteilte Kundensystem-ID schon in der
  Debug-Ausgabe geschwärzt). Jede Anfrage geht mit
  `redirect: 'manual'` hinaus: Einer Umleitung folgt `fetch` dann nicht. Bis 0.2.3 wies `refusal` auch ab,
  woran der Dekoder von lib-fints 1.6.0 hängen blieb; mit 1.7.0 ist das entfallen.
- `lib/envelope.js` – Signatur- und Verschlüsselungskopf ausgehender Nachrichten. `standardEnvelope` füllt
  vier Stellen so, wie hbci4java und python-fints es tun; lib-fints weicht dort ab (siehe „Eigenheiten von
  lib-fints“). Berichtigt wird der Text der fertigen Nachricht, unmittelbar bevor sie hinausgeht: über
  denselben Eingriff in `fetch`, mit dem `lib/answer.js` mitliest (`prepare`, `_standardRequest` in
  `lib/session.js`). Was schon stimmt oder einen anderen Aufbau hat, bleibt unverändert.
- `lib/store.js`, `lib/redact.js`, `lib/errors.js`, `lib/loader.js` – Ablage, Eingriff in die Konsole
  (Schwärzen der Debug-Ausgabe; ohne Debug-Option bleibt die Konsole unberührt), Fehlerklassen, Laden von
  lib-fints.
- `lib/red.js` – `stillConfigured`: ob ein Node noch in der Konfiguration von Node-RED steht.
- `examples/` – zwei Flows für den Import-Dialog: *Konten und Umsaetze abrufen* und *TAN eingeben* (Formular
  unter `/fints-tan` für Banken mit TAN-Eingabe). Sie enthalten keine Bank und keine Zugangsdaten und nur
  Nodes, die Node-RED selbst mitbringt; `test/editor.test.js` prüft das.
- `test/fake-bank.js` – simulierte Bank. Dekodiert und erzeugt echte FinTS-Nachrichten mit lib-fints. Sie
  prüft die Nachrichtennummern jedes Dialogs und liefert Umsätze auf Wunsch in Teilen (`documentsPerMessage`).
  Statt ihrer Antwort kann etwas anderes ankommen (`garbledAnswer`, mit Content-Type), oder die
  Antwort wird vor dem Verschicken verändert (`alterAnswer`). Unter ihrer Adresse kann eine Umleitung
  antworten (`redirect`): Mit `redirect: 'manual'` kommt sie als Antwort mit ihrem Status an, wie `fetch`
  von Node.js sie liefert; sonst geht die Anfrage an das Ziel, und `urls` nennt es. In ihren Bankparametern
  kann sie andere Adressen nennen, bis zu neun (`announced`), und nur unter einer Adresse antworten
  (`onlyAt`); unter jeder anderen kommt dann die Seite, die an der HypoVereinsbank beobachtet ist
  (`OTHER_SERVER_PAGE`). Das TAN-Verfahren bietet
  sie auf Wunsch mit HKTAN Version 6 an statt mit 7 (`tanVersion`), IBAN-Abfrage und Saldenabruf in älteren
  Versionen (`spaVersion`, `balanceVersion`); Konten können ein Unterkontomerkmal tragen und eigene Aufträge
  erlauben (`subAccount`, `transactions`), und die Kontenliste kann mit einem Eintrag ohne Konto enden
  (`customerEntry`). Ein TAN-Verfahren kann die Bezeichnung eines TAN-Mediums verlangen oder freistellen
  (`mediaRequired`) und in den Bankparametern stehen, ohne dem Zugang erlaubt zu sein (`allowed: false`, wie
  die vier chipTAN-Verfahren der Sparkasse); die Bank nennt ihre TAN-Medien auf Anfrage (`tanMedia`, `listedTanMedia`,
  `offersTanMediaList`), auch solche, die nicht aktiv sind, oder lehnt die Anfrage ab (`tanMediaListAnswer`),
  und sie lehnt eine unbekannte Bezeichnung ab wie die Sparkasse. Wie bei der Sparkasse
  können die Benutzerparameter die Version 0 tragen (`updVersion`), kann die Bank zwei CAMT-Formate anbieten
  und im älteren liefern (`camtFormats`, `camtFormat`), kann ein Konto ohne IBAN in der Liste stehen und ein
  TAN-Verfahren seinen eigenen Freigabetext haben (`challenge`). Sie nimmt nur Nachrichten an, deren Signatur-
  und Verschlüsselungskopf an den vier Stellen berichtigt sind (`strictEnvelope`, `readEnvelope`): eine
  Vorsichtsmaßnahme der Tests, kein beobachtetes Bankverhalten.

## Konventionen

- CommonJS ohne Build-Schritt. JavaScript mit Tabs, HTML und JSON mit vier Leerzeichen (`.editorconfig`).
- lib-fints ist ein reines ES-Modul und wird nur über `lib/loader.js` geladen (dynamischer Import).
- lib-fints steht in `package.json` mit genauer Versionsnummer, ohne `^`. Wer das Paket installiert, soll die
  Fassung bekommen, mit der die Tests gelaufen sind: Der Node liest ein internes Feld der Bibliothek und
  verlässt sich darauf, in welcher Form sie Fehler meldet (siehe „Eigenheiten von lib-fints“). Eine neue
  Fassung der Bibliothek wird hier eingetragen, getestet und mit einer neuen Fassung des Pakets ausgeliefert. Die
  Abhängigkeiten der Bibliothek selbst (`fast-xml-parser` und was daran hängt) legt das nicht fest;
  `package-lock.json` gilt nur für die Entwicklung. Sie kann deshalb hinter dem zurückbleiben, was eine
  frische Installation bekommt, und die Tests laufen dann mit einer älteren Fassung als bei den Nutzern
  (am 07.12.2026 bei `xml-naming` der Fall, siehe „Veröffentlichung“).
- Fehler sind `FintsError` mit einem `code` aus der Liste in `lib/errors.js`. Ein neuer Code gehört auch in
  die README und in den Hilfetext von `nodes/fints-request.html`; `test/editor.test.js` prüft das.
- Jede Eigenschaft in `defaults` oder `credentials` einer Editor-Datei braucht ein Eingabefeld mit passender
  `id`; `test/editor.test.js` prüft das. Umgekehrt darf kein Element mit der Vorsilbe `node-config-input-`
  oder `node-input-` ohne Eigenschaft dastehen: Hilfselemente des Dialogs heißen `fints-config-…`.
- Der Editor meldet sich nie bei der Bank an, auch nicht über einen Knopf „jetzt abfragen“: Das liefe am Flow
  und an der Anmeldesperre vorbei (Regel 4). Der Admin-Endpunkt für die Auswahl im Bankzugang liest nur den
  abgelegten Stand (`tanOptions`) und gibt keine Zugangsdaten heraus; Tests prüfen beides.
- Was im Dialog von der Bank stammt (Namen von TAN-Verfahren und TAN-Medien, Bankname), kommt nur als Text in
  die Seite (`.text()`, `.val()`), nie als HTML; ein Test sieht das am Skript nach.
- Das Skript des Bankzugangs läuft in `test/editor.test.js` gegen ein kleines nachgebildetes jQuery
  (`fakePage`: `val`, `text`, `show`, `hide`, `toggle`, `empty`, `append`, `on`, `trigger`, `$.getJSON` mit
  `done` und `always`). Benutzt das Skript mehr von jQuery, muss `fakePage` es lernen. Wie der Dialog
  aussieht, zeigt nur ein Browser; nach Änderungen am Formular deshalb in einem Node-RED mit leerem
  Benutzerverzeichnis gegen die Testbank ansehen (siehe „Veröffentlichung“, Testpaket 0.2.3-beta.1), auch in
  einem schmalen Fenster (1200 px): Node-RED macht den Dialog mindestens so breit wie die längste Zeile, und Texte
  ohne `contain: inline-size` (`.fints-config-note`, `.fints-config-tips`) schieben die Felder aus dem Rahmen.
- Neue Einstellungen und Nachrichteneigenschaften immer zusammen ändern: Laufzeit, Editor-HTML mit Hilfetext,
  README, Tests, `CHANGELOG.md`.
- Tests mit `node:test`. Neues Bankverhalten wird in `test/fake-bank.js` nachgebildet, lib-fints wird nicht
  gemockt. So fällt auf, wenn der Code die Bibliothek falsch bedient.
- Was den Dekoder von lib-fints zum Hängen bringen konnte (bis 1.6.0, siehe „Eigenheiten von lib-fints“),
  läuft in Tests weiter nur in einem eigenen Prozess mit Frist (`spawnSync` mit `timeout`), nie im
  Testprozess selbst: Bliebe eine künftige Fassung der Bibliothek wieder hängen, hielte das sonst den ganzen
  Lauf an, in der CI bis zu deren Frist; so scheitert der Test. Dasselbe gilt für jede Zufallsprüfung des
  Dekoders.
- Verspätete Antworten der Bank bildet `bank.hold()` nach. Die zurückgegebene Funktion gibt sie wieder frei;
  in `test/nodes.test.js` muss das auch bei einem Fehlschlag geschehen (`finally`), weil sich dort alle Tests
  den Bankzugang `bank` teilen und der nächste sonst auf die offene Anfrage wartet. Aus demselben Grund darf
  dort kein Test eine Ablehnung zurücklassen, die sich nicht speichern ließ.
- In `test/nodes.test.js` müssen die beiden Tests, die `helper.setFlows()` benutzen („gelöschte Nodes räumen
  ihre Dateien auf“ und „deaktivierte Nodes behalten ihre Dateien“), die letzten bleiben, und nur der erste von
  ihnen darf Credentials brauchen: Nach `setFlows()` kommen bei keinem späteren `helper.load()` mehr
  Credentials an.
- Ein Node löscht seine Dateien nur, wenn er nicht mehr in der Konfiguration steht (`stillConfigured` in
  `lib/red.js`), nie allein wegen `removed`.
- In Test-Flows braucht jeder normale Node `x` und `y`, sonst behandelt Node-RED ihn als Konfigurationsknoten.
- Meldet der Nutzer einen Fehler mit Stacktrace, die genannte Zeile nachschlagen, und zwar in der Fassung,
  die bei ihm gelaufen ist (`git show v<Version>:lib/session.js`), bevor daraus ein Schluss folgt. Bei der
  HypoVereinsbank galt zwei Tage lang die erste Anmeldung als gescheitert; die Zeile nannte die zweite.
- Commit-Nachrichten auf Deutsch, im Imperativ, erste Zeile höchstens 72 Zeichen.
- Jedes Paket, das jemand über die Palette installieren soll, braucht eine neue Versionsnummer
  (`npm version <neu> --no-git-tag-version`). Dieselbe Version nimmt Node-RED nicht noch einmal an
  („Module already loaded“), und nach einem Upgrade verlangt es einen Neustart.

## Veröffentlichung

Wie die drei Schwesterpakete (`@compeso/node-red-contrib-imap-queue`, `-imap-email`, `-smtp-email`): Das
Repository liegt unter `Harpau/node-red-contrib-fints` auf GitHub, das Paket unter dem Scope `@compeso` auf
npmjs.com (npm-Konto `harpau`), dazu der Eintrag in der Flow Library von Node-RED. GitHub Packages wird
nicht benutzt: Von dort kann die Palette nicht installieren, und jeder bräuchte ein Zugriffstoken.

Jeder Schritt, der nach außen wirkt, geschieht erst auf ausdrückliches Ja des Nutzers. Anmeldungen und
Zugriffstokens für GitHub und npm erledigt er selbst.

1. `npm version <neu> --no-git-tag-version`, Abschnitt in `CHANGELOG.md` mit Datum, „Stand“ in der README und
   hier. `npm test`, Commit.
2. Paket bauen (`npm pack`) und so prüfen, wie es jemand bekäme: Inhalt (`npm pack --dry-run`), Installation
   per Upload in ein leeres Node-RED, ein Abruf gegen die Testbank. Dazu das Paket in ein leeres Verzeichnis
   installieren und die aufgelösten Abhängigkeiten (`npm ls --all`) mit denen der Lock-Datei vergleichen
   (`npm ls --omit=dev --all` hier). Weichen sie ab, die Tests mit den neueren Fassungen laufen lassen und die
   Lock-Datei nachziehen (`npm update <Paket>`). Nach Änderungen am Abruf oder an der
   Anmeldesperre installiert der Nutzer das Paket bei sich und löst einen Abruf gegen seine Bank aus.
3. `git push origin main`; abwarten, bis die CI in allen Kombinationen grün ist. Im Log nachsehen, nicht nur
   am grünen Haken: Der Schritt „Versionen prüfen“ nennt die Fassungen, der Testlauf die Zahl der Tests
   (unter Node.js 18 bis 22 als `# tests …`, darüber als `ℹ tests …`).
4. Tag `v<Version>` setzen und pushen (einfacher Tag wie bei den Schwesterprojekten), Release auf GitHub mit
   dem `.tgz` als Anhang und dem Abschnitt aus dem CHANGELOG als Text, jeden Absatz und Listenpunkt in einer
   Zeile. Vorher das Paket aus einem sauberen Export des Commits bauen (`git archive <Commit>` in ein leeres
   Verzeichnis, dort `npm pack`) und mit der Datei vergleichen: `npm pack` liefert für denselben Stand
   bytegleich dasselbe. Ein Tag löst keinen CI-Lauf aus. Release und Tag lassen sich wieder löschen, solange
   das Repository keine unveränderlichen Releases erzwingt (`gh api repos/<Konto>/<Name>/immutable-releases`).
5. `npm publish --access public` durch den Nutzer, nach `npm login`. Das lässt sich praktisch nicht
   zurücknehmen: Zurückziehen geht nur in den ersten 72 Stunden und nur ohne abhängige Pakete, und die
   Versionsnummer ist für immer verbraucht (docs.npmjs.com, „Unpublish“, gelesen am 01.12.2026). Danach die
   Angaben der Registry ohne Anmeldung abrufen (`https://registry.npmjs.org/@compeso%2fnode-red-contrib-fints`),
   `dist.integrity` mit der Datei aus dem Release vergleichen und das Paket mit seinem Namen in ein leeres
   Node-RED installieren (`POST /nodes` mit `module` und `version`), mit einem Abruf gegen die Testbank.
6. Flow Library: beim ersten Mal auf flows.nodered.org/add/node anmelden (mit GitHub-Anmeldung), später auf
   der Seite des Nodes „request refresh“. Erst danach findet die Palette die neue Fassung. Die Seite
   (`flows.nodered.org/node/@compeso/node-red-contrib-fints`, dort auch die Scorecard) steht sofort; der
   Katalog, in dem die Palette sucht, wird erst später neu erzeugt. Nachsehen lässt sich das in
   `https://catalogue.nodered.org/catalogue.json` (`updated_at` und die Liste `modules`).

`package.json` hat kein `private` mehr: `npm publish` in diesem Verzeichnis veröffentlicht wirklich. Claude
führt es nicht aus.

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

Das Paket 0.2.1 ist am 07.12.2026 aus dem vorbereiteten Stand gebaut und genauso geprüft: Upload in ein
leeres Node-RED 5.0.10 mit Abruf gegen die Testbank, Umstieg vom veröffentlichten 0.2.0, Abhängigkeiten einer
frischen Installation gleich denen der Lock-Datei. Vom getesteten Testpaket unterscheidet es sich nur in
`package.json` (Versionsnummer) und `README.md`.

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
  3920 erlaubte TAN-Verfahren, 3040 es liegen weitere Informationen vor (Teillieferung), 9xxx Fehler.
- Teillieferungen: Passt ein Ergebnis nicht in eine Nachricht, meldet die Bank 3040 und nennt einen
  Aufsetzpunkt. Der Kunde wiederholt den Auftrag mit diesem Aufsetzpunkt und bekommt den nächsten Teil als
  eigenes, vollständiges Segment; bei CAMT ist das eine weitere Liste von Dokumenten, eines je Buchungstag.
  Die Nachrichten eines Dialogs sind fortlaufend nummeriert, und das Nachrichtenende (HNHBS) nennt dieselbe
  Nummer wie der Kopf (HNHBK). So setzt es lib-fints 1.6.0 um (Quelltext gelesen am 07.12.2026), und so
  bildet es die Testbank nach. In der Spezifikation nachgelesen ist es nicht, an einer echten Bank beobachtet
  auch nicht. Ab welcher Menge eine Atruvia-Bank teilt, ist nicht bekannt.

Im ersten echten Lauf beobachtet (29.11.2026, VR-Bank, 0.2.0-beta.1, Angaben des Nutzers):

- Umsatzabruf und App-Freigabe mit dem Verfahren 946 funktionieren.
- Der Text der Bank zur Freigabe lautet „Bitte bestätigen Sie den Vorgang in Ihrer SecureGo plus App“ und
  nennt den Anlass nicht. In der App steht „Kundenauthentifizierung 2FA“, darunter „-“ und der Name des
  Kunden. So bezeichnen Atruvia-Banken die Freigabe einer Anmeldung. Der Node kann diese Texte nicht
  beeinflussen; deshalb nennt die Statusmeldung den Anlass selbst (`payload.step`).
- Die Bank verlangte bei jedem Abruf eine neue Freigabe, auch kurz hintereinander. Mit 0.2.0-beta.2 geklärt:
  Die Freigabe gilt der Anmeldung (`payload.step` ist `login`). Auf HKTAN (Prozess 4, HKIDN) antwortet die
  Bank jedes Mal mit 3060 und 3955, nie mit 3076, obwohl sie eine Kundensystem-ID zugeteilt hat
  (`msg.bank.hasSystemId` ist `true`) und der Node sie mitschickt. Sie gewährt diesem Zugang die Ausnahme
  für 90 oder 180 Tage also nicht. Daran kann der Node nichts ändern.
- Die Bankparameter nennen dieselbe Adresse wie die eingestellte: `https://fints2.atruvia.de/cgi-bin/hbciservlet`.

Im zweiten echten Lauf (01.12.2026, dieselbe VR-Bank, 0.2.0-beta.3, Angaben des Nutzers):

- Die Abrufe „Konten und TAN-Verfahren“, „Umsätze“, „Kontostand“ und „nur neue Buchungen“ funktionieren.
- Die Bank verlangte weiterhin für jede Anmeldung eine Freigabe, also je Abruf und Konto eine. Die Testbank
  bildet das mit `loginNeedsApproval: 'always'` nach; ein anderes Verhalten als dort hat der Nutzer nicht
  gemeldet.

Im dritten echten Lauf (02.12.2026, dieselbe VR-Bank, 0.2.0, Angaben des Nutzers):

- Umstieg vom Paket `node-red-contrib-fints` (0.2.0-beta.3) auf `@compeso/node-red-contrib-fints` 0.2.0 in
  der eigenen Installation des Nutzers; vorgeschlagen war der Tausch auf der Kommandozeile. Der erste Abruf
  danach lief ohne neue Erstanmeldung.
- Die Abrufe „Umsätze“ und „Kontostand“ funktionieren; mit „nur neue Buchungen“ kam nichts Altes noch einmal.
- Auffälliges hat der Nutzer nicht gemeldet; gefragt war nach Fehlermeldungen und Warnungen im Log. Zu den
  Freigaben, zur Debug-Ausgabe und zu „Konten und TAN-Verfahren“ liegt aus diesem Lauf nichts Eigenes vor.
  An der Testbank war deshalb nichts zu ändern.

Im vierten echten Lauf (07.12.2026, Testpaket 0.2.1-beta.1 mit lib-fints 1.6.0, Angaben des Nutzers; er
schrieb „meine echte Bank“, nach allem Bisherigen dieselbe VR-Bank):

- Die Abrufe „Umsätze“, „Kontostand“ und „Konten und TAN-Verfahren“ waren erfolgreich.
- Mehr hat der Nutzer nicht gemeldet. Offen ist damit: ob „nur neue Buchungen“ eingeschaltet war und nichts
  Altes noch einmal kam, wie das Paket installiert wurde und ob eine neue Erstanmeldung nötig war, ob die Bank
  weiterhin jede Anmeldung freigeben lässt, ob im Log etwas stand und ob die Bank Umsätze in Teilen geliefert
  hat (Rückmeldecode 3040). An der Testbank war deshalb nichts zu ändern.

HypoVereinsbank (UniCredit), zweite Bank des Nutzers:

- **Ursache der gescheiterten Erstanmeldung, gefunden am 10.12.2026:** Die Bank nennt in ihren Bankparametern
  als Adresse (HIKOM) zuerst `hbci.hypovereinsbank.de`, mit der Zugangsart 2, also nicht für PIN/TAN über
  HTTPS (das wäre 3). Ob weitere Einträge folgen, zeigt das Log nicht: lib-fints liest nur den ersten. Den
  übernimmt die Bibliothek, setzt `https://` davor und schickt ab dem nächsten
  Dialog dorthin (siehe „Eigenheiten von lib-fints“). Unter `https://hbci.hypovereinsbank.de/` antwortet ein
  Webserver mit seiner Startseite: HTTP 200, `text/html`, 420 Zeichen, Titel „New Project -QHI“, Überschrift
  „Project -QHI“ und eine Weiterleitung per `meta refresh` auf `/index.jsp` – offenbar eine Vorlage, deren
  Platzhalter nie gefüllt wurden (Wortlaut in `test/fake-bank.js`, `OTHER_SERVER_PAGE`). Die Erstanmeldung
  besteht aus zwei Anmeldungen: Die erste (ohne TAN-Verfahren, mit HKSYN) und ihr Dialogende gingen an die
  eingestellte Adresse und kamen an, die zweite (mit TAN-Verfahren und HKTAN) ging an die falsche. So war es
  in allen drei Versuchen des Nutzers (0.2.1, 0.2.2-beta.1, 0.2.2-beta.2): Die Stacktraces der ersten beiden
  nennen die Zeile des zweiten Aufrufs in `_initialSync`, das Debug-Log des dritten zeigt den Ablauf. Die
  Nachricht samt PIN ging dabei jedes Mal an diesen Webserver der Bank. Seit 0.2.2-beta.3 schickt der Node
  nur noch an die eingestellte FinTS-URL (`_requestAddress`); gegen die Bank gelaufen ist das noch nicht.
- Aus dem Debug-Log vom 10.12.2026 (0.2.2-beta.2, erste Anmeldung der Erstanmeldung, vom Nutzer hierher
  kopiert; Zugangsdaten standen darin nur als `***`): Die Bank antwortet 0020 „Dialoginitialisierung erfolgreich.“, 3060, 1040 „BPD nicht mehr
  aktuell. Aktuelle Version folgt.“ und 3920 mit dem einen erlaubten Verfahren 904; sie teilt eine
  Kundensystem-ID zu (HISYN) und beendet den Dialog auf HKEND mit 0010 und 0100 „Dialog beendet.“
  Bankparameter: Version 1, Name „HypoVereinsbank“, HBCI 2.2 und 3.0, als Bezeichnung der Benutzerkennung
  „Onlinenummer“, PIN mit 6 bis 10 Zeichen. HITANS in den Versionen 1, 4, 5 und 6 (keine 7, also kein
  entkoppeltes Verfahren) mit 900 iTAN, 903 mobileTAN, 904 „appTAN-Verfahren“ und 905 photoTAN; 904 im
  Prozess 2, TAN bis sechs Stellen, ohne TAN-Medium. Umsätze als CAMT (HICAZS Version 1, camt.052.001.08, bis
  370 Tage zurück) und als MT940 (HIKAZS 4 bis 6), Kontostand HISALS 3 bis 6, HISPAS Version 1. Eine TAN
  verlangen laut HIPINS unter anderem HKCAZ, HKKAZ und HKSAL, nicht HKSPA und HKTAN. Die Nachricht ging mit
  den berichtigten Köpfen hinaus und wurde so angenommen.
- **Erstanmeldung gelungen am 10.12.2026 mit 0.2.2-beta.3** (*Konten und TAN-Verfahren*, Debug-Log vom Nutzer
  kopiert; sein Name und seine Kontonummern gehören nicht in diese Datei). Der Ablauf:
  - Im Log steht einmal die Zeile zur abweichenden Adresse; alle Anfragen gingen an die eingestellte.
  - Zweite Anmeldung (Verfahren 904, HKTAN Version 6, Prozess 4, Bezug HKIDN, mit der eben zugeteilten
    Kundensystem-ID): Die Bank antwortet 0020 „Dialoginitialisierung erfolgreich.“ und 3060, zum HKVVB 1040
    und 3920 (904), zum HKTAN 0030 „Auftrag empfangen - Sicherheitsfreigabe erforderlich“. Dazu ein HITAN in
    Version 6 mit Auftragsreferenz, dem Text „Die TAN mit der ID … wurde versandt. Bitte überprüfen Sie die
    übermittelten Auftragsdaten. Sind diese Auftragsdaten korrekt, geben Sie die appTAN ein.“ und einer
    Frist (75 Minuten nach der Anfrage). Die Bankparameter kamen in dieser Antwort noch einmal, jetzt mit
    Version 87; in der ersten Anmeldung ohne TAN-Verfahren trugen sie Version 1.
  - TAN eingereicht nach 31 Sekunden (HKTAN Prozess 2 mit der Referenz): 0010 „Nachricht
    entgegengenommen.“, 1050 „UPD nicht mehr aktuell. Aktuelle Version folgt.“, HIUPA (UPD-Version 25) und die
    Kontenliste, HITAN Prozess 2. Einen eigenen Code für „TAN gültig“ gab es nicht.
  - Kontenliste (HIUPD Version 6): ein Depot (Kontoart 30, ohne HKCAZ, HKKAZ und HKSAL) und zwei
    Kontokorrentkonten (Kontoart 2, mit HKSAL, HKKAZ und HKCAZ), jedes mit IBAN und dem Unterkontomerkmal
    `EUR`, die Kontonummer zehnstellig mit führenden Nullen. Dahinter ein vierter Eintrag ohne Konto, nur mit
    Kunden-ID und den Aufträgen, die dem Kunden insgesamt erlaubt sind; lib-fints zählt ihn nicht als Konto.
  - HKSPA ging in Version 1 hinaus (mehr bietet die Bank nicht an), HISPA kam in Version 1 zurück, je Konto
    mit IBAN, BIC `HYVEDEMMXXX`, Kontonummer und Unterkonto `EUR`. Dann HKEND, 0100 „Dialog beendet.“
  - Der Node meldete „mit HypoVereinsbank synchronisiert, 3 Konto/Konten“.
  - Im Debug-Log steht das Segment mit dem Ergebnis eines Auftrags als `PARTED` mit `rawData`. Das ist kein
    Fehler: lib-fints hält es so zurück, bis feststeht, ob Teillieferungen folgen, und dekodiert es danach
    (`handlePartedMessages` in `dialog.js`); die Debug-Ausgabe erscheint vorher.
  - Wie der Nutzer die TAN übergeben hat, ist nicht bekannt (vorgeschlagen war der Weg über `http in`, siehe
    „Offene Punkte“).
- **Kontostand und Umsätze am 10.12.2026 mit 0.2.2-beta.3** (Angabe des Nutzers, ohne Log): Beide Abrufe
  „funktionieren ohne erneute Bestätigung in der App oder TAN-Eingabe“. Die Bank verzichtet nach der
  Erstanmeldung also auf die TAN, obwohl HIPINS für HKCAZ und HKSAL eine verlangt; anders als die VR-Bank
  des Nutzers, die jede Anmeldung freigeben lässt. Ein zeitgesteuerter Abruf ohne Zutun ist bei dieser Bank
  damit möglich, solange das so bleibt. Was dabei gelaufen sein muss: Für Umsätze wählt lib-fints CAMT, wenn
  das Konto HKCAZ darf (`getAccountStatements`, `preferCamt`); den Saldo ruft sie bis HKSAL Version 6 mit
  Kontonummer und Unterkonto ab statt mit der IBAN (`balanceInteraction.js`). Nicht bekannt: mit welchen
  Rückmeldungen die Bank antwortet (nach den Berichten 3076), wie lange sie auf die TAN verzichtet, für
  welche Konten und welchen Zeitraum abgerufen wurde, ob „nur neue Buchungen“ eingeschaltet war, ob Umsätze
  in Teilen kamen (3040) und ob im Log etwas Auffälliges stand. Die Testbank bildet es mit
  `loginNeedsApproval: true` nach.
- Was bis zum 10.12.2026 über die Seite vermutet wurde, war falsch, und zwar dreimal: ein System vor dem
  FinTS-Server, das Anfragen nach ihrer Form aussortiert; der Inhalt der signierten Nachricht; die vier
  Stellen in Signatur- und Verschlüsselungskopf. Der Fehler dahinter: Der Stacktrace vom 09.12.2026 wurde so
  gelesen, als sei die erste Nachricht gescheitert, ohne die Zeilennummer nachzuschlagen, und beide
  Prüfskripte schickten folgerichtig nur an die eingestellte Adresse. Die Einträge unten sind berichtigt; die
  Beobachtungen darin stimmen.
- Am 09.12.2026 meldete der Nutzer vom ersten Abruf *Konten und TAN-Verfahren* mit 0.2.1 (lib-fints 1.6.0) den
  Fehler `REQUEST` „Anmeldung/Synchronisation fehlgeschlagen: Not all mandatory values are present in
  'segHeader', expected a value for element 'segNr'“. Der Stacktrace nennt die Zeile der zweiten
  Anmeldung in `_initialSync` (649 in 0.2.1). 0.2.1 zeigt nicht, was ankam; es war die Seite von oben, die der
  Dekoder als Base64 las. Welche Adresse und Bankleitzahl eingetragen waren, ist nicht bekannt.
- Am selben Tag mit dem Testpaket 0.2.2-beta.1, der Adresse `https://hbci-01.hypovereinsbank.de/bank/hbci`
  und der Bankleitzahl 70020270 (Angaben des Nutzers): `REQUEST` „… Die Bank hat nicht mit einer
  FinTS-Nachricht geantwortet, sondern mit einer HTML-Seite mit dem Titel „New Project -QHI“ (HTTP 200,
  text/html, 420 Zeichen) …“, wieder bei der zweiten Anmeldung (Zeile 650 in
  beta.1). Die Seite kam nicht von der eingestellten Adresse, sondern von der aus den Bankparametern. Der
  Titel steht in keiner Quelle, die eine Websuche findet. Es ist nicht die Seite aus den Berichten unten
  („Request Failed … support ID“ mit HTTP 403).
- Worin sich die Anfrage des Nodes von denen anderer FinTS-Programme unterscheidet (Quelltexte gelesen am
  09.12.2026): lib-fints schickt über `fetch` von Node.js. Das meldet sich als `node` und setzt von sich aus
  `accept: */*`, `accept-language: *`, `sec-fetch-mode: cors` und `accept-encoding: gzip, deflate`
  (nachgesehen mit Node.js 26.12.1 gegen einen lokalen Server); `sec-fetch-mode` schicken sonst nur Browser,
  und abschalten lässt es sich bei `fetch` nicht. phpFinTS, mit dem die HypoVereinsbank im Juli 2026
  funktionierte (Issue 572 dort), schickt seit Mai 2026 `User-Agent: phpFinTS` (einstellbar), dazu
  `cache-control: no-cache` und `Content-Type: text/plain`, erzwingt HTTP/1.1 und folgt keiner Umleitung.
  hbci4java setzt nur den Content-Type, meldet sich also mit dem Namen von Java; aqbanking hat eine
  Einstellung für den User-Agent.
- An der Form der Anfrage liegt es nicht. Der Nutzer hat am 09.12.2026 ein Prüfskript gestartet (Wegwerfskript
  außerhalb des Repositorys), das eine anonyme Dialoginitialisierung ohne Benutzerkennung, PIN und Produkt-ID
  in fünf Formen schickte: über `fetch` wie lib-fints, über `fetch` mit eigenem User-Agent und als schlichte
  HTTPS-Anfrage mit eigenem User-Agent, ohne und mit `node`. Alle fünf erreichten den FinTS-Server: HTTP 200,
  Content-Type `application/vnd.hbci`, 430 Zeichen, Rückmeldungen 9050 „Teilweise fehlerhaft.“, 0020
  „Information fehlerfrei entgegengenommen.“, 9078 „Dialog abgebrochen - FinTS-Produkt ist nicht registriert“
  und 3079 „Bitte an SW-Hersteller wenden“ (die Produkt-ID war erfunden). Jede Antwort setzte ein Cookie
  `TS01b5ad17`; so benennt die Web Application Firewall von F5 ihre Cookies. An User-Agent und
  Kopfzeilen liegt es also nicht; über die Seite sagte der Lauf sonst nichts, weil alle fünf Anfragen an
  die eingestellte Adresse gingen.
- Die signierte Nachricht von lib-fints 1.6.0 weicht an vier Stellen von dem ab, was der Standard für PIN/TAN
  vorsieht und was python-fints schickt (`fints/security.py` dort, gelesen am 09.12.2026; die Nachricht von
  lib-fints ohne Netzwerk mit Platzhaltern gebaut): Im Verschlüsselungskopf HNVSK fehlt die Kundensystem-ID
  (`+1+` statt `+1::0+`), weil die Segmentdefinition das Element `partyID` nennt und `message.js` `partyId`
  setzt; die Schlüsselart dort ist `S` statt `V`; der Schlüssel steht als acht Ziffern `0` statt als acht
  Null-Bytes darin; und der Signaturkopf HNSHK nennt den Hashalgorithmus 3 statt 999. Atruvia nimmt das hin.
  hbci4java, die Bibliothek hinter Hibiscus, füllt alle vier Stellen wie python-fints (`Crypt.java`,
  `Sig.java`, `AbstractPinTanPassport.java`, `HBCIPassportPinTan.java` und `hbci-300.xml` dort, gelesen am
  10.12.2026). In der Spezifikation selbst nachgelesen ist es nicht.
- Der Grund für die Seite sind die vier Stellen nicht: Die Bank hat die erste Anmeldung in beiden Formen
  angenommen, mit 0.2.1 und beta.1 so, wie lib-fints sie baut, mit beta.2 berichtigt. Bevor das klar war,
  lief ein zweites Prüfskript (10.12.2026, vom Nutzer gestartet, mit seiner Produkt-ID) schickte die erste Nachricht
  der Erstanmeldung mit der für anonyme Dialoge reservierten Kennung 9999999999 und einer erfundenen PIN,
  einmal wie lib-fints sie baut und einmal mit berichtigten Köpfen. Beide erreichten den FinTS-Server, und
  beide bekamen dieselbe Antwort (HTTP 200, `application/vnd.hbci`, 442 Zeichen): 9190 „Nachricht mit
  Sicherheitsmerkmal (Signatur) nicht erwartet.“ und 9050 „Teilweise fehlerhaft.“ Die Bank bricht bei der
  anonymen Kennung also ab, bevor sie die Köpfe prüft.
- Dieselbe Meldung gibt der Dekoder zu sehr verschiedenen Antworten aus (ausprobiert am 09.12.2026, ohne
  Netzwerk): zu einer HTML-Seite oder anderem Text, den er als Base64 liest, zu einer FinTS-Nachricht ohne
  Base64-Kodierung, zu einer Nachricht mit zwei Zeichen hinter dem letzten Segment (etwa CR LF), mit einem
  unmaskierten Hochkomma im Text oder mit einer Längenangabe des verschlüsselten Teils, die um zwei bis sieben
  Zeichen zu groß ist. Aus der Meldung allein lässt sich die Ursache deshalb nicht ablesen.
- Aus Berichten zu anderen FinTS-Bibliotheken, nicht selbst beobachtet (gelesen am 09.12.2026):
  - Adresse `https://hbci-01.hypovereinsbank.de/bank/hbci`. Mit der Bankleitzahl einer Filiale (genannt wird
    71120078) antworte die Bank „Unbekanntes Kreditinstitut“; es gehe nur mit 70020270 (README von
    nemiah/phpFinTS, Issues 128 und 328 dort, 2019 und 2021).
  - Vor dem FinTS-Server sitze eine Firewall, die Anfragen nach dem User-Agent aussortiert: Mit dem von
    python-requests und dem von curl komme HTTP 403 mit einer HTML-Seite „Request Failed … support ID“, mit
    einem anderen komme die Anfrage durch (raphaelm/python-fints, Issue 135 und Issue 213 vom April 2026).
    lib-fints setzt keinen User-Agent; Node.js schickt dann seinen eigenen (`node`, nachgesehen mit Node.js
    26.12.1 gegen einen lokalen Server). Ein 403 hätte der Node aber als „Request failed with status code 403“
    gemeldet, nicht mit der Meldung oben.
  - Einziges TAN-Verfahren sei 904 „appTAN“ mit HKTAN Version 6. Ohne HKTAN schon in der Dialoginitialisierung
    breche die Bank jeden Auftrag mit 9075 ab („starke Authentifizierung erforderlich“); mit HKTAN antworte sie
    3060 und verlange die Freigabe, danach 3076 für die weiteren Aufträge des Dialogs (python-fints, Issue 213,
    dort mit aqbanking verglichen). lib-fints schickt HKTAN in der Dialoginitialisierung mit, sobald ein
    Verfahren ab Version 6 gewählt ist.
  - Im Ergebnis eines Umsatzabrufs nach einer TAN fehle dem Segment HICAZ das Bezugssegment
    (nemiah/phpFinTS, Issue 572, 2026). lib-fints sucht HICAZ nach der Kennung, nicht nach dem Bezug.

Sparkasse (eine bayerische, Rechenzentrum Finanz Informatik), dritte Bank des Nutzers:

- **Abgelehnte Erstanmeldung am 10.12.2026 mit 0.2.2-beta.3** (*Konten und TAN-Verfahren*, Log des Nutzers
  ohne Debug-Ausgabe): `BANK` „Die Bank hat „Anmeldung/Synchronisation“ abgelehnt: [9955] Auftrag nicht
  ausgeführt - Die Gerätebezeichnung ist unbekannt. (MBV07390100255) · [9800] Dialog abgebrochen · [9050] Die
  Nachricht enthält Fehler. · [3920] Zugelassene Zwei-Schritt-Verfahren für den Benutzer. · [3905] Es wurde
  keine Challenge erzeugt.“ Der Node sperrte danach (Warnung „Anmeldung von der Bank abgelehnt – weitere
  Versuche sind gesperrt“), der nächste Auslöser fünf Minuten später endete mit `AUTH_BLOCKED`.
- **Ursache:** Die erste Anmeldung ohne TAN-Verfahren gelang, abgelehnt wurde die zweite mit dem Verfahren.
  Dessen HKTAN nannte als TAN-Medium `default`: Das trägt lib-fints ein, wenn die Bankparameter die
  Bezeichnung zur Pflicht machen und keine gewählt ist (siehe „Eigenheiten von lib-fints“). Der Node wählte
  bis 0.2.2-beta.3 erst nach dieser Anmeldung, auch wenn im Bankzugang eine Bezeichnung stand; eingetragen
  hätte sie also nichts genützt. Aus dem Log abgeleitet, nicht in einer Debug-Ausgabe gesehen: Welches
  Verfahren der Node gewählt hat, was HITANS dazu sagt und zu welchem Segment die Bank 9955 meldet, ist nicht
  bekannt. Ob im Bankzugang ein TAN-Medium oder ein TAN-Verfahren eingetragen war, auch nicht. Der Lauf mit
  0.2.2-beta.4 bestätigt es: Die Bankparameter machen das TAN-Medium für 923 zur Pflicht, und mit der
  richtigen Bezeichnung nahm die Bank die Anmeldung an.
- Denselben Fehler mit derselben internen Nummer (MBV07390100255) berichtet ein anderes Projekt mit lib-fints
  von zwei Sparkassen, darunter einer bayerischen (`banking-by2.s-fints-pt-by.de`); dort gelang die Anmeldung
  mit dem Verfahren 923 „pushTAN 2.0“ und dem TAN-Medium „Alle Geräte“ (Speicherstadt/haben, Pull Request
  1583 und Issue 1587, gelesen am 10.12.2026). Bei phpFinTS heißt es, die Sparkasse nenne für 923 in der
  Liste der TAN-Medien nur „Alle Geräte“, und der Umlaut müsse als ISO 8859-1 hinausgehen (Issue 423, 2024).
  lib-fints und der Node kodieren so; ein Test prüft es. Im Lauf vom 10.12.2026 bestätigt.
- Im Online-Banking der Sparkasse steht der Node unter „Dienste und Anwendungen“ (Bildschirmfoto des Nutzers
  vom 10.12.2026): Anwendung `node-red-contrib-fints`, Hersteller COMPESO GmbH (so ist die Produkt-ID bei der
  Deutschen Kreditwirtschaft registriert), Kontozugriff „Komplettzugriff“, Gültigkeit „dauerhaft“, 2 Zugriffe
  (die beiden Anmeldungen der Erstanmeldung, auch die abgelehnte), keiner mit Freigabe. „Komplettzugriff“
  zeigt die Sparkasse auch bei anderen FinTS-Programmen (ein Nutzer berichtet es 2019 von Hibiscus,
  forum.kuketz-blog.de, Thema 4566): Ein FinTS-Zugang meldet sich mit Benutzerkennung und PIN an und darf,
  was der Zugang darf. Der Node schickt nur HKIDN, HKVVB, HKSYN, HKTAN, HKTAB, HKSPA, HKSAL, HKCAZ, HKKAZ und
  HKEND; lib-fints 1.6.0 enthält keinen Auftrag, der Geld bewegt (Segmente nachgesehen am 10.12.2026), und
  1.7.0 bringt dieselben Segmente und Aufträge mit (verglichen am 12.12.2026).
- **Erstanmeldung gelungen am 10.12.2026 mit 0.2.2-beta.4** und dem TAN-Medium „Alle Geräte“ (*Konten und
  TAN-Verfahren*, Debug-Log vom Nutzer kopiert; Namen, Kontonummern, die Bankleitzahl und der Name der
  Sparkasse gehören nicht in diese Datei). Der Ablauf:
  - Adresse: Die Bankparameter nennen `banking-by2.s-fints-pt-by.de/fints30` mit der Zugangsart 3 (HTTPS),
    dieselbe wie die eingestellte; im Log steht keine Zeile zu einer abweichenden Adresse.
  - Die Antworten der Bank tragen selbst Signaturkopf und -abschluss (HNSHK, HNSHA); der Node und die
    Bibliothek kommen damit zurecht. Alle Nachrichten gingen mit berichtigten Köpfen hinaus.
  - Erste Anmeldung (ohne TAN-Verfahren, HKSYN): 3060, 3050 „BPD nicht mehr aktuell, aktuelle Version
    enthalten.“, 3920 mit dem einen erlaubten Verfahren 923; Bankparameter Version 21, HBCI 3.0, Kundensystem-ID
    zugeteilt.
  - Bankparameter: HITANS Version 6 mit chipTAN manuell, optisch, USB und QR (910 bis 913, TAN-Medium nicht
    erlaubt) und Version 7 mit 923 „pushTAN 2.0“: entkoppelt, TAN-Medium Pflicht, fünf aktive TAN-Medien,
    bis zu 180 Statusabfragen, Wartezeit vor der ersten und zwischen weiteren je 1 Sekunde. HIPINS nennt
    HKTAB (ohne TAN), eine TAN verlangen unter anderem HKSAL, HKCAZ und HKKAZ, nicht HKSPA. Angeboten sind
    HISALS 5 und 8, HISPAS 1 und 2, HITABS 2 bis 4, HIKAZS 4 und 5 (360 Tage) und HICAZS 1 mit
    camt.052.001.02 und camt.052.001.08 (450 Tage). PIN mit 5 bis 38 Zeichen.
  - Zweite Anmeldung (Verfahren 923, HKTAN Version 7, Prozess 4, TAN-Medium „Alle Geräte“): 3060 und 3920,
    zum HKTAN 3955 „Auftrag empfangen - Bitte Auftrag in Ihrer App freigeben.(MBT62870200005)“, dazu ein
    HITAN mit Auftragsreferenz, dem Text „Bitte Auftrag in Ihrer App freigeben.“ und dem TAN-Medium.
  - Statusabfragen (HKTAN Prozess S) im Sekundentakt, wie die Bank es vorgibt: 35-mal 3956 „Starke
    Kundenauthentifizierung noch ausstehend.“ Nach 38 Sekunden war freigegeben: 0020 „Ihr Gerät wurde
    erfolgreich als vertrauenswürdig gespeichert.“, 3050 „UPD nicht mehr aktuell, aktuelle Version
    enthalten.“, 3920, die Benutzerparameter und die Kontenliste.
  - Benutzerparameter mit Version 0. Als Benutzerkennung nennt die Bank darin eine andere als die
    eingetragene; im Debug-Log steht sie deshalb ungeschwärzt (geschwärzt wird, was im Bankzugang steht),
    ebenso als Kunden-ID in der Kontenliste.
  - Kontenliste (HIUPD Version 6), ohne Unterkontomerkmal und ohne Eintrag ohne Konto: ein Sparkassenbrief
    (Kontoart 20), ein Depot (Kontoart 30, ohne IBAN, ohne HKCAZ und HKKAZ, aber mit HKSAL) und zwei Konten der
    Kontoart 1; die drei mit IBAN erlauben HKCAZ, HKKAZ und HKSAL.
  - HKSPA in Version 2: drei Konten mit IBAN und BIC, das Depot fehlt. HKTAB in Version 4 (alle Medien,
    alle Klassen): eine Zeile, Klasse A, Status 1, Bezeichnung „Alle Geräte“; lib-fints liest sie richtig.
    HKEND, 0100 „Dialog beendet.“ Der Node meldete „synchronisiert, 4 Konto/Konten“.
- **Kontostand und Umsätze am 10.12.2026 mit 0.2.2-beta.4** (Angabe des Nutzers, ohne Log): Beide
  „funktionieren auch bei der Sparkasse. Eine erneute Anmeldung war nicht erforderlich.“ Gemeint ist nach dem
  Zusammenhang: keine weitere Freigabe in der App (gefragt war danach). Die Bank verzichtet nach der
  Erstanmeldung also darauf, obwohl HIPINS für HKSAL und HKCAZ eine TAN verlangt; wie die HypoVereinsbank und
  anders als die VR-Bank des Nutzers. Ein zeitgesteuerter Abruf ohne Zutun ist bei dieser Bank damit möglich,
  solange das so bleibt. Was dabei gelaufen sein muss: Der Saldenabruf geht in Version 8 mit der IBAN hinaus,
  der Umsatzabruf nennt beide CAMT-Formate, und in jedem Dialog fragt die Bibliothek vorher IBANs und
  TAN-Medien ab (siehe „Eigenheiten von lib-fints“); HKTAB ging also in jedem Dialog durch. Die Testbank
  bildet es mit `loginNeedsApproval: true` nach.
- Nicht bekannt: wie lange die Bank auf die Freigabe verzichtet, in welchem CAMT-Format sie Umsätze liefert,
  mit welchen Rückmeldungen sie antwortet (zu erwarten 3076), für welche Konten und welchen Zeitraum der
  Nutzer abgerufen hat, ob „alle Konten“ dabei war und was die Bank zum Saldo des Depots sagt, ob „nur neue
  Buchungen“ eingeschaltet war, ob Umsätze in Teilen kamen (3040), ob eine Anmeldung ganz ohne Bezeichnung
  angenommen würde und ob die Bank die abgelehnte Anmeldung als Fehlversuch gezählt hat (die PIN hatte sie
  angenommen).

Mit dem fertigen Paket 0.2.3 (10.12.2026, alle drei Banken, Angaben des Nutzers):

- „Abruf funktioniert bei allen drei Banken“: VR-Bank, HypoVereinsbank und Sparkasse. Vorgeschlagen war je
  Bank ein gewöhnlicher Abruf, *Umsätze* oder *Kontostand*, weil *Konten und TAN-Verfahren* nur den
  gespeicherten Stand zeigt; welche Abrufe es waren, hat der Nutzer nicht gesagt.
- Mehr hat er nicht gemeldet. Offen ist damit: ob HypoVereinsbank und Sparkasse weiter auf TAN und Freigabe
  verzichten, mit welchen Rückmeldungen die Banken antworten, ob im Log etwas stand. Über das Verhalten der
  Banken sagt der Lauf nichts Neues; an der Testbank war deshalb nichts zu ändern.
- Gegenüber der Bank nennt 0.2.3 die Produktversion 0.2.3. Bei der Sparkasse dürfte unter „Dienste und
  Anwendungen“ weiter derselbe Eintrag stehen (er hängt an der Produkt-ID, nicht an der Version); nachgesehen
  ist das nicht.

Mit dem Testpaket 0.2.4-beta.1 und lib-fints 1.7.0 (12.12.2026, alle drei Banken, Angaben des Nutzers):

- „Abruf funktioniert bei allen drei Banken mit 0.2.4-beta.1“: VR-Bank, HypoVereinsbank und Sparkasse.
  Vorgeschlagen war, das Paket einzuspielen, Node-RED neu zu starten und je Bank einmal *Umsätze* oder
  *Kontostand* abzurufen; welche Abrufe es waren, hat der Nutzer nicht gesagt.
- Was dabei gelaufen sein muss: Bei der Sparkasse folgen der Anmeldung in jedem Dialog die Abfragen der IBANs
  und der TAN-Medien (HKSPA, HKTAB); scheitert eine davon, scheitert seit 1.7.0 der ganze Aufruf. Beide gingen
  also durch. Bei der HypoVereinsbank trägt ein Stand, den 0.2.2 oder 0.2.3 abgelegt hat, die Adresse aus den
  Bankparametern, an die die Bibliothek von sich aus schicken würde und unter der kein FinTS-Server antwortet.
  Der Abruf gelang, die Anfragen gingen also an die eingestellte FinTS-URL. Ob der Stand des Nutzers die fremde
  Adresse wirklich trägt, ist nicht nachgesehen.
- Mehr hat er nicht gemeldet. Offen ist damit: ob eine neue Erstanmeldung nötig war (gemeldet hat er keine),
  ob HypoVereinsbank und Sparkasse weiter auf TAN und Freigabe verzichten, ob bei der HypoVereinsbank die
  Zeile zur abweichenden Adresse im Log stand, mit welchen Rückmeldungen die Banken antworten und ob sonst
  etwas im Log stand. Über das Verhalten der Banken sagt der Lauf nichts Neues; an der Testbank war deshalb
  nichts zu ändern.
- Gegenüber der Bank nennt die Testfassung die Produktversion 0.2.4.

Aus Berichten, nicht selbst beobachtet:

- Ob eine Bank nach einer Freigabe 90 oder 180 Tage lang darauf verzichtet, entscheidet jedes Institut
  selbst; manche verlangen sie bei jeder Anmeldung. Ein Hibiscus-Nutzer beschreibt 2024 dasselbe Verhalten
  bei einer Atruvia-Bank (homebanking-hilfe.de, Thema 26855), die VR Bank Lausitz nennt es für ihr
  Online-Banking ausdrücklich.
- Die Bank erkennt eine Installation an der Kundensystem-ID wieder. Fehlt sie oder wechselt sie, gilt die
  Installation als neues Gerät und braucht eine Freigabe.
- Umsätze, die mehr als 90 Tage zurückliegen, verlangen immer eine Freigabe, dann für den Auftrag.

Eigenheiten von lib-fints (Stand 1.7.0; 0.2.0 wurde mit 1.5.3 ausgeliefert, 0.2.1 bis 0.2.3 mit 1.6.0, 0.2.4
und seine Testfassung tragen 1.7.0):

- Datumsfelder werden beim Senden in UTC gelesen. Deshalb erzeugt `dayToDate` 12 Uhr UTC.
- Empfangene Daten haben je nach Quelle ein anderes Raster (Mitternacht UTC, Mitternacht oder 12 Uhr Ortszeit,
  exakter Zeitpunkt). `toDateString` kennt alle vier. Nach Änderungen daran die Tests auch in anderen
  Zeitzonen laufen lassen, z. B. `TZ=Asia/Tokyo npm test` und `TZ=America/New_York npm test`.
- Fehler meldet die Bibliothek seit 1.6.0 auf zwei Wegen. Als Ausnahme kommt nur noch, was an der Bedienung
  liegt (Konfiguration, Reihenfolge der Aufrufe, nicht unterstützte Aufträge). Alles andere ist eine Antwort
  mit `success: false` und `error` (`message`, `cause`), und zwar in zwei Fällen: Der Austausch mit der Bank
  ist gescheitert (Netzwerk, HTTP-Status, eine Umleitung, eine Antwort, die keine FinTS-Nachricht ist oder
  gegen das Protokoll verstößt). Oder die Bank hat geantwortet, die Antwort ließ sich aber nicht auswerten;
  dann stehen ihre Rückmeldungen in `bankAnswers`. Im ersten Fall war `bankAnswers` bis 1.6.0 immer leer.
  Seit 1.7.0 nicht mehr: Scheitert nach gelungener Anmeldung eine spätere Nachricht desselben Dialogs (die
  Abfrage der IBANs, HKSPA, oder der TAN-Medien, HKTAB), gibt die Bibliothek die Antwort auf die Anmeldung
  zurück, mit `success: false`, den Rückmeldungen beider Nachrichten und dem `error` der gescheiterten
  (`withDialogError` in `client.js`, Pull Request 57 dort). Hat die Bank die spätere Nachricht abgelehnt,
  fehlt `error`, und ihre Rückmeldungen stehen dabei. Bis 1.6.0 galt die Anmeldung in beiden Fällen als
  gelungen. Ausgenommen sind das Dialogende und, nur in `synchronize()`, die Abfrage der IBANs: Scheitert sie
  dort, bleibt es beim Erfolg; in `synchronizeWithTan()`, also nach einer Freigabe, nicht. `_exchangeError`
  in `lib/session.js` macht aus beiden Fällen `REQUEST` und hält sie auseinander: Gescheitert ist der
  Austausch, wenn `bankAnswers` leer ist oder der Node es mitgelesen hat (`exchangeFailed` in
  `lib/answer.js`). Die Anmeldesperre prüft jede Antwort mit `success: false` wie bisher
  (`_looksLikeAuthFailure`): Nach gelungener Anmeldung ist der Dialog eröffnet (`isInitialized`), eine
  spätere Ablehnung zählt deshalb nur mit einem der Codes für falsche Zugangsdaten. Nach einem gescheiterten
  Austausch gilt der Dialog in der Bibliothek als beendet, ohne dass sie ihn bei der Bank beendet; nach einer
  nicht auswertbaren Antwort schickt sie noch HKEND. Bis 1.5.3 kam der gescheiterte Austausch als Ausnahme.
- Scheitert das Lesen eines Umsatzdokuments, ist das eine solche Antwort mit `error` – für den ganzen Abruf,
  auch wenn nur eines von mehreren Dokumenten betroffen ist. Dafür genügt ein Bericht ohne Saldo.
  `statements` meldet dann `REQUEST` mit „ließen sich aber nicht lesen“. Bis 1.5.3 schrieb die Bibliothek nur
  eine Warnung auf die Konsole und lieferte eine leere Liste; der Node fing die Warnung ab. Liest die
  Bibliothek ein Dokument falsch, ohne zu scheitern, fällt das nicht auf. Die Antwort enthält die Dokumente
  auch so, wie die Bank sie geliefert hat (`rawDocuments`); der Node nutzt das nicht.
- Teillieferungen (Rückmeldecode 3040) holt die Bibliothek selbst ab, höchstens hundert Nachfragen je Auftrag;
  kündigt die Bank dann noch weitere Teile an, ist es ein gescheiterter Austausch. Ein Fehler oder eine
  Freigabe-Anforderung in einer Nachfrage bestimmt das Ergebnis. Bis 1.5.3 fehlten die weiteren Teile nach
  einer Freigabe für den Auftrag, ein Fehler in einer Nachfrage galt als Erfolg mit dem Anfang als Ergebnis,
  und die Nachfragen trugen im Nachrichtenende eine falsche Nummer. Gegenprobe am 07.12.2026: Mit 1.5.3 kommt
  gegen die Testbank von drei Teilen nur der erste an, ohne Fehler.
- MT940 nennt den Buchungstag ohne Jahr. Die Bibliothek legt ihn seit 1.5.4 in das Jahr, das der Wertstellung
  am nächsten liegt. Bis 1.5.3 lag er ein Jahr zu früh, wenn der Buchungsmonat nach dem Monat der Wertstellung
  lag (ausprobiert am 07.12.2026 mit dem Parser beider Fassungen: Wertstellung 31.03.2026, gebucht am 01.04.,
  ergab 2025-04-01). Der Buchungstag geht in die `id` einer Buchung ein (`assignIds`).
- Die Debug-Ausgabe der Bibliothek geht über `console.log`, bei einer nicht dekodierbaren Antwort auch über
  `console.error`. PIN und TAN lässt sie seit 1.5.4 selbst weg. `lib/redact.js` ersetzt trotzdem die
  Methoden der Konsole, solange ein Bankaufruf mit Debug-Option läuft, und schwärzt darin PIN, TAN,
  Benutzerkennung, Kunden-ID, Produkt-ID und seit 0.2.5 die Kundensystem-ID (`_confidential`, `_hideNewSystemId` in
  `lib/session.js`). Ersetzt anderer Code die Konsole in dieser Zeit selbst, kann er
  den Eingriff verdrängen;
  dann warnt der Node im Log (`onDisplaced`), verhindern kann er es nicht. Beim Zurücksetzen nimmt er nur
  zurück, was noch sein eigener Eingriff ist.
- Kann die Bibliothek eine Antwort der Bank nicht dekodieren, schreibt sie die Antwort nur noch mit
  Debug-Option auf die Konsole (`httpClient.js`), ebenso den Text zu einem HTTP-Fehler; in der Fehlermeldung
  steht er nicht mehr. Bis 1.5.3 stand die ganze Antwort immer auf der Konsole, samt Kontodaten.
- Vorgemerkte Umsätze wertet die Bibliothek nicht aus.
- `lib/session.js` liest ein internes Feld, `client.currentDialog.isInitialized` (in 1.7.0 vorhanden). Bei
  einem Update von lib-fints prüfen, ob es noch existiert; fehlt es, greift nur noch die Liste der
  Rückmeldecodes.
- Signatur- und Verschlüsselungskopf füllt die Bibliothek an vier Stellen anders als hbci4java und
  python-fints (siehe oben unter HypoVereinsbank). Seit 0.2.2-beta.2 berichtigt der Node das in jeder
  Nachricht, bevor sie hinausgeht (`lib/envelope.js`). Der erste Test in `test/envelope.test.js` hält fest, wie
  die Bibliothek die Köpfe baut: Behebt eine neue Fassung eine der Stellen, schlägt er fehl, und die
  Berichtigung kann dort entfallen. Die Debug-Ausgabe der Bibliothek zeigt die Nachricht, wie sie sie gebaut
  hat, und den Verschlüsselungskopf gar nicht; was der Node berichtigt hat, steht in einer eigenen Zeile
  („Vor dem Senden berichtigt: …“). In 1.7.0 ist es unverändert; der Test besteht. Dem Autor der Bibliothek
  ist das noch nicht gemeldet.
- `lib/answer.js` stützt sich auf weitere Einzelheiten (alle in 1.7.0 so, am Quelltext nachgesehen am
  12.12.2026): `FinTSClient` legt jeden Dialog in `currentDialog` ab, bevor er ihn startet; der Dialog schickt
  jede Nachricht über `httpClient.sendMessage`; `sendMessage` ruft `fetch` auf, bevor es zum ersten Mal
  wartet, mit der Nachricht in Base64 als `body`; und es liest die Antwort mit `text()`, auch die zu einem
  HTTP-Fehler. Der Node macht `currentDialog` dafür an seinen Clients zu einer Eigenschaft mit Setter. Trifft
  eine der Annahmen nicht mehr zu, liest er nichts mit, weist nichts ab, berichtigt nichts, bestimmt die
  Adresse nicht mehr und verhindert keine Umleitung; die Tests zu den unlesbaren Antworten, zu den Köpfen, zur
  Adresse und zur Umleitung schlagen dann fehl. Bei einem Update von lib-fints deshalb auch `httpClient.js`
  und `client.js` durchsehen.
- Der Dekoder konnte bis 1.6.0 hängen bleiben, statt zu scheitern (ausprobiert am 09.12.2026 ohne Netzwerk):
  `splitBySeparator` in `parser.js` und `decoder.js` las hinter jedem At-Zeichen, das nicht maskiert ist, mit
  `parseInt` eine Länge und sprang um sie weiter, gerechnet ab dem nächsten At-Zeichen. Gab es kein
  nächstes, rechnete es ab -1, sprang also an den Anfang zurück und kam immer wieder an dieselbe Stelle.
  Beispiel: `HIRMG:2:2+0010::Hilfe unter info@24bank.de.'` in einer sonst gültigen Nachricht. Die Schleife war
  synchron: Der ganze Prozess stand, und keine Frist griff. Derselbe Fehler verschluckte Segmente, ohne dass
  etwas scheiterte: Folgte dem At-Zeichen vor der Zahl später doch noch eines, sprang der Dekoder vorwärts
  über alles dazwischen, auch über Segmentenden. Bei einer HTML-Seite, die er als Base64 las, hing es am
  Wortlaut: an `<html><head><title>Error</title></head><body>Bitte wenden Sie sich an die
  QDatenbank-Hotline.</body></html>` jedes Mal („QDa“ ergibt dort ein At-Zeichen vor einer Ziffer); steht vor
  „Bitte“ ein Zeichen mehr, meldete der Dekoder stattdessen den Fehler mit `'segNr'`, den der Nutzer von der
  HypoVereinsbank gemeldet hat. Von 0.2.2-beta.1 bis 0.2.3 gab der Node der Bibliothek deshalb nur Antworten,
  die mit `HNHBK` beginnen und keine solche Stelle enthalten (`refusal` in `lib/answer.js`). Dem Autor
  gemeldet am 09.12.2026 als Issue 58 (github.com/robocode13/lib-fints/issues/58), angelegt auf Ja des Nutzers
  unter seinem Konto: mit Minimalbeispiel und dem Vorschlag, nur die genaue Form `@<Ziffern>@` als
  Längenangabe zu werten.
- Seit 1.7.0 ist das so behoben: eine einzige `splitBySeparator` (`parser.js`), die nur `@<Ziffern>@` als
  Längenangabe wertet und nur vorwärts geht. Geprüft am 12.12.2026 mit einer Zufallsprüfung, jeweils in einem
  eigenen Prozess, den ein zweiter überwacht: Kommt der prüfende vier Sekunden lang nicht weiter, gilt die
  Eingabe als Hänger, und er wird hinter ihr neu gestartet.
  - 180 000 fehlerhafte Eingaben (drei Startwerte zu je 60 000) gegen `Message.decode` von 1.7.0, jede einmal
    ohne und einmal mit einem Antwortsegment, das in Teilen kommen kann: zu 70 % gültige Antworten der
    Testbank aus ganzen Abläufen, verändert (eingestreute Bruchstücke mit At-Zeichen und Trennzeichen,
    Löschungen, abgeschnittene Enden, vertauschte und verdoppelte Segmente, veränderte Längenangaben,
    Anhängsel, zwei Antworten ineinander), dazu zufällige Bytes mit und ohne Nachrichtenkopf, HTML-Seiten als
    Base64 gelesen und die bekannten Hänger. Kein Hänger; rund ein Drittel der Dekodierungen endete ohne
    Fehler, der Rest mit einem.
  - Gegenprobe mit denselben Eingaben: Der Dekoder von 1.6.0 blieb an 24 der ersten 150 hängen, zuerst an der
    Nachricht mit `info@24bank.de`.
  - 20 000 ganze Abläufe durch den Node (Konten, Umsätze, Kontostand; vier Arten von Bank) gegen die
    Testbank, deren Antworten zu 15, 40 oder 100 % verändert ankamen: 220 658 Antworten, 84 463 davon
    verändert, kein Hänger, kein Absturz, und jeder Fehler war ein `FintsError` (39 615-mal `REQUEST`,
    3 811-mal `BANK`, 530-mal `ACCOUNT`, 90-mal `AUTH_BLOCKED`, einmal `APPROVAL_TIMEOUT`).
  Ein Beweis ist das nicht. Die Prüfung auf At-Zeichen in `refusal` ist damit seit 0.2.4-beta.1 entfallen, die
  auf den Nachrichtenkopf nicht. Die Skripte waren Wegwerfskripte außerhalb des Repositorys; im Repository
  lesen zwei Tests die bekannten Hänger, in einem eigenen Prozess mit Frist (`test/answer.test.js`,
  `test/session.test.js`).
- Eine leere Antwort (HTTP 200 ohne Inhalt) war für die Bibliothek bis 1.6.0 eine Nachricht ohne Segmente und
  ohne Fehlercode, also ein Erfolg. Die erste Anmeldung endete damit in „kein TAN-Verfahren gemeldet“, ein
  Auftrag in „Mandatory value is missing for element 'dialogId' in 'HNHBK'“. Auch von zufälligen Bytes las der
  Dekoder einen Teil ohne Fehler (35 von 600 Antworten mit 300 Bytes). Seit 1.7.0 weist die Bibliothek ab, was
  nicht mit `HNHBK` beginnt („The reply of the bank is not a FinTS message“), und nach dem Dekodieren, was
  weder HIRMG noch HIRMS enthält („The bank reply carried no answer“; Pull Request 56 dort), etwa eine
  Antwort, die nach dem Kopf abbricht. Der Node weist seit 0.2.2-beta.1 selbst ab, was nicht mit einem
  Nachrichtenkopf beginnt, und bleibt dabei: Seine Prüfung ist strenger (Kopf mit Nummer und Version), und mit
  ihr bestimmt er, was von einer solchen Antwort mit Debug-Option im Log steht. Die Bibliothek gäbe aus, was
  entsteht, wenn sie eine HTML-Seite als Base64 liest.
- Eine spätere Nachricht, die in einem Dialog scheitert, meldet die Bibliothek seit 1.7.0 (siehe oben, Fehler
  auf zwei Wegen). Geblieben ist eine Lücke: Scheitert in `synchronize()` die Abfrage der IBANs (HKSPA), gilt
  die Anmeldung trotzdem als gelungen. Gegen die Testbank gesehen am 12.12.2026: Kommt ohne Freigabe auf
  HKSPA eine HTML-Seite, gilt die Erstanmeldung, die Konten stehen ohne BIC da, wie die Benutzerparameter sie
  nennen, und die Bibliothek fragt im nächsten Dialog noch einmal; ein Test hält das fest. So war es schon
  mit 1.6.0 (ausprobiert am 09.12.2026).
- Umleitungen folgt die Bibliothek seit 1.7.0 nicht mehr (`redirect: 'manual'` in `httpClient.js`, Pull
  Request 56 dort). `fetch` von Node.js liefert die Umleitung dann als Antwort mit ihrem Status (301 bis 308)
  und dem Ziel in der Kopfzeile `Location`, nicht als undurchsichtige Antwort wie ein Browser (nachgesehen am
  12.12.2026 mit Node.js 26.12.1 gegen einen lokalen Server); die Bibliothek meldet „Request failed with
  status code 307“. Bis 1.6.0 folgte `fetch` der Umleitung: bei 307 und 308 samt Inhalt der Anfrage, also samt
  PIN, auch zu einem anderen Rechnernamen; bei 301 bis 303 wurde daraus eine Abfrage ohne Inhalt (nachgesehen
  am 09.12.2026). Der Node setzt `redirect: 'manual'` seit 0.2.4-beta.1 selbst (`withWatchedFetch`), verlässt
  sich also auch hier nicht auf die Bibliothek, und beschreibt die Umleitung in der Fehlermeldung: Status und
  Ziel, das Ziel ohne Abfrageteil und geschwärzt. Als Umleitung gelten 301, 302, 303, 307 und 308; ein anderer
  Status bleibt der HTTP-Fehler, als den die Bibliothek ihn meldet. Ein Test hält fest, dass auch die Bibliothek allein keiner
  Umleitung folgt. Beobachtet ist eine Umleitung bei keiner Bank.
- Die Produktversion darf höchstens fünf Zeichen haben (Segment HKVVB), sonst lehnt die Bibliothek jede
  Anfrage ab. `finTsProductVersion` kürzt deshalb die Versionsnummer des Pakets.
- Eine laufende Anfrage bricht der Node nicht ab. Die Bibliothek könnte es seit 1.6.0 (`HttpClient.timeoutMs`,
  eine Einstellung für den ganzen Prozess); der Node lässt sie ungesetzt, siehe Regel 4. Nach einer
  Zeitüberschreitung oder einem Abbruch läuft der ganze Dialog im Hintergrund zu Ende. `lib/session.js`
  vermerkt solche Aufrufe je
  Zugang (`abandonedCalls`), lässt den nächsten Aufruf darauf warten und wertet die verspätete Antwort für
  die Anmeldesperre aus. Node.js selbst gibt eine Anfrage ohne Antwort nach 300 s auf (gemessen mit
  Node.js 26 gegen einen lokalen Server, `UND_ERR_HEADERS_TIMEOUT`); länger hält eine einzelne verlassene
  Anfrage den Zugang nicht auf.
- Die Adresse, an die die Bibliothek schickt, liegt bei den Bankdaten (`bpd.url`, `config.bankingUrl`). Bis
  1.6.0 legte sie dort nach der ersten Antwort mit Bankparametern die Adresse aus dem Segment HIKOM ab statt
  der eingestellten URL, bei Bedarf mit vorangestelltem `https://`: den ersten Eintrag, ohne auf die
  Zugangsart zu sehen (2 ist HBCI über TCP/IP, 3 HTTPS); weitere Einträge las ihr Dekoder gar nicht. Die neue
  Adresse galt ab dem nächsten Dialog. Bei `fints2.atruvia.de` ist es dieselbe Adresse (beobachtet am
  29.11.2026), bei der HypoVereinsbank ein Rechnername, unter dem kein FinTS-Server für PIN/TAN antwortet
  (siehe dort). Dem Autor gemeldet am 10.12.2026 als Issue 59 (github.com/robocode13/lib-fints/issues/59),
  angelegt auf Ja des Nutzers unter seinem Konto: mit Minimalbeispiel ohne Netzwerk, der Zeile aus den
  Bankparametern der HypoVereinsbank und dem Vorschlag, alle bis zu neun Einträge zu lesen und nur die
  Adresse eines Eintrags für HTTPS zu übernehmen. Dass HIKOM bis zu neun Einträge haben darf und was die
  Zugangsarten bedeuten, steht so im Quelltext von python-fints (`HIKOM4`, `ServiceType2`); in der
  Spezifikation nachgelesen ist es nicht. python-fints baut seine Verbindung nur aus der Adresse, die man ihm
  nennt, und gibt HIKOM bloß zur Auskunft heraus (`client.py`: `FinTSHTTPSConnection(server)`,
  `get_communication_endpoints`); hbci4java schickt an den Rechner aus dem Passport (`CommPinTan.java`; ob
  etwas ihn aus den Bankparametern überschreibt, ist nicht nachgelesen). Beides gelesen am 10.12.2026.
- Seit 1.7.0 lässt die Bibliothek die Adresse, wie sie ist: Bei einer Erstanmeldung bleibt es bei der
  eingestellten URL. HIKOM liest sie mit bis zu neun Einträgen (`comParams` ist eine Liste), übernimmt daraus
  aber nur auf Wunsch (`config.followBankEndpoint = true`) und dann nur einen Eintrag für HTTPS. Der Node
  setzt das nie. „Wie sie ist“ gilt aber auch für eine fremde Adresse in abgelegten Bankdaten: Ein Stand, den
  0.2.2 oder 0.2.3 bei einer Bank wie der HypoVereinsbank abgelegt hat, trägt in `bpd.url` noch deren ersten
  HIKOM-Eintrag, die Bibliothek schickt weiter dorthin, und auch neue Bankparameter ändern daran nichts (die
  README der Bibliothek warnt davor). Der Node erzwingt deshalb weiter die eingestellte FinTS-URL
  (`_requestAddress`, seit 0.2.2-beta.3), und `msg.bank.url` nennt diese. Die fremde Adresse bleibt im Stand
  stehen und wird nicht benutzt; weicht sie ab, steht das einmal je Sitzung im Log („Bei den gespeicherten
  Bankdaten liegt eine andere Adresse …“). Erst eine neue Erstanmeldung (`msg.resync = true`) legt die
  eingestellte ab. Drei Tests halten das fest: Die Bibliothek bleibt bei der eingestellten Adresse; sie
  schickt an eine fremde aus abgelegten Bankdaten (liest eine neue Fassung die abgelegte Adresse nicht mehr,
  schlägt dieser Test fehl; der Node bleibt trotzdem bei der eingestellten); der Node schickt mit einem
  solchen Stand an die eingestellte.
- Verlangen die Bankparameter für das gewählte TAN-Verfahren die Bezeichnung eines TAN-Mediums
  (`tanMediaRequirement` 2) und ist keine gewählt, trägt die Bibliothek in jedes HKTAN den Namen `default` ein
  (`getTanMediaName` in `dialog.js`, auch in 1.7.0). Die Sparkasse lehnt die Anmeldung damit
  ab. hbci4java und python-fints erfinden keinen Namen: hbci4java fragt bei einer Pflichtangabe den Nutzer
  und schickt sonst nichts (`getTanMedia` in `AbstractPinTanPassport.java`), python-fints schickt die
  gewählte Bezeichnung oder eine leere, und auch das nur bei mehr als einem aktiven TAN-Medium
  (`is_tan_media_required` in `client.py`); beides gelesen am 10.12.2026. Wählen lässt sich eine Bezeichnung
  bei der Bibliothek nur aus der Liste, die die Bank nach einer gelungenen Anmeldung nennt (`selectTanMedia`
  prüft gegen `activeTanMedia`, auch im Konstruktor von `FinTSConfig`). Vor der ersten Anmeldung ist die Liste
  leer; der Node setzt deshalb das Feld `config.tanMediaName` selbst (`_applyTanMedia`). Ein Test hält fest,
  dass die Bibliothek `default` schickt; ändert eine neue Fassung das, schlägt er fehl. Dem Autor ist es
  nicht gemeldet. Seit 1.7.0 gibt es `client.getTanMedia()` (Pull Request 55 eines anderen Nutzers;
  `canGetTanMedia()` sagt, ob die Bank HKTAB anbietet): ein eigener Dialog nur für HKTAB, dessen HKTAN auf
  HKTAB verweist statt auf HKIDN und in dem die Bibliothek keinen Namen erfindet; so macht es auch hbci4java
  (`HBCIProcessTanMedia`). Der Node nutzt das noch nicht (siehe „Offene Punkte“), und die Testbank kennt
  einen solchen Dialog noch nicht: Sie verlangt im HKTAN der Anmeldung den Bezug HKIDN.
- Die Liste der TAN-Medien (HKTAB) fragt die Bibliothek nur ab, wenn HIPINS den Auftrag nennt, und dann in
  jedem Dialog nach der Anmeldung von neuem, auch wenn die Liste schon bekannt ist (gegen die Testbank
  gesehen am 10.12.2026: Anmeldung, HKTAB, dann erst der Auftrag). Lehnt die Bank HKTAB ab, meldet die
  Bibliothek den ganzen Aufruf als abgelehnt, seit 1.7.0 auch `synchronize()`: Die Erstanmeldung scheitert
  dann mit `BANK`, ohne Anmeldesperre (gegen die Testbank gesehen am 12.12.2026). Bis 1.6.0 gab
  `synchronize()` die Antwort auf die Anmeldung zurück, die Erstanmeldung galt, und es scheiterten erst die
  Abrufe danach. Aus der Liste nimmt die Bibliothek seit 1.7.0 nur die Namen aktiver TAN-Medien (Status 1
  und 3), gleich welcher Klasse; bis 1.6.0 alle.
- Von jedem Auftrag nimmt die Bibliothek die höchste Version, die die Bank anbietet und die sie selbst
  kennt (`getMaxSupportedTransactionVersion`): HKSAL bis 8, HKSPA bis 3, HKTAB bis 5, HKKAZ bis 7, HKCAZ 1.
  Im Umsatzabruf nennt sie jedes camt.052-Format, das die Bank anbietet; in welchem die Bank antwortet,
  entscheidet die Bank. Ihr Parser liest den älteren Aufbau (camt.052.001.02: Status ohne `<Cd>`, Name ohne
  `<Pty>`) wie den neueren – gegen die Testbank ausprobiert am 10.12.2026, an einer echten Bank nicht.
- Tragen die Benutzerparameter die Version 0 (Sparkasse), schickt die Bank sie bei jeder Anmeldung neu, und
  die Bibliothek fragt danach jedes Mal die IBANs ab (HKSPA). Mit dem Abruf der TAN-Medien sind das zwei
  Nachrichten mehr je Dialog: Anmeldung, HKSPA, HKTAB, Auftrag, Dialogende.
- Die Bibliothek ist in Bewegung: 1.5.4 und 1.6.0 erschienen am 04. und 05.12.2026, 1.7.0 am 12.12.2026 mit
  den Korrekturen zu beiden Issues des Nutzers (58, 59) und drei Pull Requests eines anderen (55 bis 57).
  Eine Folgefassung kann die Form der Fehler erneut ändern; dann schlagen die Tests zu `REQUEST`, zu den
  Teillieferungen und zu den späteren Fehlern im Dialog der Anmeldung fehl. Außerdem in 1.7.0: Meldet die
  Bank bei einer Teillieferung denselben Aufsetzpunkt noch einmal, ist das ein gescheiterter Austausch, und
  `fast-xml-parser` ist auf `^5.12.1` gehoben (die Lock-Datei hielt schon 5.12.1 fest).

Eigenheiten von Node-RED:

- `close` wird mit `removed = true` auch aufgerufen, wenn ein Node oder sein Tab nur deaktiviert wird, nicht
  nur beim Löschen. Beim Schließen gilt schon die neue Konfiguration: `RED.nodes.eachNode` zeigt, ob der Node
  noch darin steht (deaktiviert) oder nicht (gelöscht). Die Tests dazu laufen mit Node-RED 5.0.10, 4.1.18 und
  3.1.15.
- Für einen Node in einem Subflow wird nichts gelöscht, auch nicht, wenn die Instanz oder der ganze Subflow
  gelöscht wird (ausprobiert am 29.11.2026 mit Node-RED 5.0.10). Seine Liste bleibt dann liegen.
- Paketwechsel bei gleichen Node-Typen, hier von `node-red-contrib-fints` zu `@compeso/node-red-contrib-fints`
  (ausprobiert am 01.12.2026 mit Node-RED 5.0.10, 4.1.18 und 3.1.15 in einem echten Node-RED gegen die
  Testbank):
  - Die Palette entfernt kein Paket, dessen Typen in einem Flow stehen (`DELETE /nodes/…` → 400
    `type_in_use`), auch nicht, wenn ein zweites Paket dieselben Typen mitbringt.
  - Das neue Paket lässt sich neben dem alten installieren, seine Node-Sets melden aber `already registered`;
    es bleibt beim alten. Nach einem Neustart war es umgekehrt (das neue Paket aktiv, das alte mit
    `type_already_registered`); auf diese Reihenfolge ist kein Verlass.
  - Der Tausch auf der Kommandozeile bei gestopptem Node-RED (`npm uninstall` alt, `npm install` neu) lässt
    `flows.json`, `flows_cred.json` und den Ordner `fints` unberührt. Danach laufen die Flows weiter: keine neue
    Synchronisation, dieselbe Kundensystem-ID, nichts gilt als neu, und der Zähler der Anmeldesperre zählt
    weiter. Beim ersten Start steht einmal `Missing node modules` im Log. Am 02.12.2026 ist der Nutzer so mit
    seiner eigenen Installation und echtem Bankzugang umgestiegen (siehe „Im dritten echten Lauf“).
  - Wer die FinTS-Nodes löscht, um das alte Paket in der Palette entfernen zu können, verliert deren
    Zugangsdaten und Dateien.
- Die Palette installiert eine hochgeladene Datei über `POST /nodes` mit dem Feld `tarball`. Node-RED 5 legt
  sie unter `<Benutzerverzeichnis>/nodes/` ab und trägt sie als `file:nodes/…tgz` in dessen `package.json` ein.
- Im Import-Dialog steht das Beispiel unter dem Paketnamen samt Scope
  (`GET /library/examples/flows/@compeso/node-red-contrib-fints/`).
- Die Palette sucht nur im Katalog `https://catalogue.nodered.org/catalogue.json` (Vorgabe von
  `editorTheme.palette.catalogues`, nachgesehen im Quelltext von 5.0.10). In den Katalog kommt ein Paket nur,
  wenn es auf npmjs.com liegt und auf flows.nodered.org angemeldet wurde; von selbst geschieht das seit
  April 2020 nicht mehr (nodered.org, „Packaging“).
- Der Editor und die Zugangsdaten eines Konfigurationsknotens (nachgesehen am 10.12.2026 im Quelltext des
  Editors von 5.0.10, `red.js`, und im Browser ausprobiert):
  - Beim Öffnen eines Dialogs holt der Editor die Credentials mit `GET credentials/<Typ>/<id>` (Berechtigung
    `credentials.read`). Ein Credential vom Typ `text` kommt im Klartext, eines vom Typ `password` nur als
    `has_<Name>`. Für einen Node, den Node-RED nicht kennt (neu, noch nicht deployt), ist die Antwort `{}`.
  - Was er geholt hat, hängt der Editor als `credentials` an das Objekt des Nodes (`RED.nodes.node(id)`),
    ebenso, was in dieser Sitzung eingetragen wurde. Fehlt `credentials` dort, ist der Dialog des Nodes in
    dieser Sitzung noch nicht geöffnet worden.
  - `oneditprepare` läuft, nachdem die Felder der Credentials gefüllt sind. Danach löst der Editor an jedem
    Feld einmal `change` aus.
  - Ein neuer Konfigurationsknoten steht erst nach „Hinzufügen“ in `RED.nodes`; bis dahin ist
    `RED.nodes.node(id)` leer. `RED.nodes.eachConfig` nennt ihn dann noch nicht.
  - Einen Hinweiskasten (`.form-tips`) begrenzt der Editor im Dialog auf 450 px, mit einer Regel aus zwei
    Klassen; wer das ändern will, braucht eine ebenso starke Regel.
- Admin-Endpunkte eines Nodes: `RED.httpAdmin.get(…, RED.auth.needsPermission('<name>.read'), …)`. Wer in
  Node-RED nur lesen darf, bekommt alles, was auf `.read` endet (`@node-red/editor-api`, `permissions.js`);
  ohne `adminAuth` ist die Schnittstelle offen wie der Editor. Der Test-Helfer legt bei jedem `helper.load()`
  eine neue Admin-Schnittstelle an und ruft die Datei des Nodes erneut auf; `helper.request()` fragt sie ab.
  Ein Node, der nicht deployt oder deaktiviert ist, hat in der Laufzeit kein Objekt (`RED.nodes.getNode`
  liefert nichts).

## Offene Punkte

- 0.2.5-beta.1 (siehe „Stand“): Offen sind ein Abruf des Nutzers gegen seine Banken, der Push und alles Weitere
  nach „Veröffentlichung“, jeweils auf sein Ja. Vorgeschlagen und nicht begonnen sind die beiden anderen Pakete der
  Durchsicht vom Dezember 2026: weitere Angaben der Bank zu Buchungen und Saldo (Paket 2), und eine Freigabe je
  Abruf statt je Konto (Paket 3; Weg dazu unten, „Jedes Konto wird in einem eigenen Dialog abgerufen“).
- Eine nicht gesetzte Umgebungsvariable beim TAN-Verfahren meldet der Node nicht; er wählt dann selbst
  (`positiveInt` in `nodes/fints-config.js`). Ein `Date` gilt in der Zeitzone des Servers: Läuft der in UTC, liegt
  Mitternacht deutscher Zeit am Vortag. Das steht so in der README.
- 0.2.4 ist seit dem 12.12.2026 veröffentlicht, und die Veröffentlichung ist abgeschlossen (siehe
  „Veröffentlichung“, „So lief 0.2.4“): „request refresh“ hat der Nutzer am selben Tag ausgelöst, und der
  Katalog der Palette führt die Fassung seit 19:12 UTC. Vereinbart ist danach nichts Weiteres.
  Mit dem
  fertigen Paket hat der Nutzer nicht gegen seine Banken abgerufen, nur mit der Testfassung, von der es sich
  in Versionsnummer und README unterscheidet. Aus dem Lauf mit der Testfassung nicht bekannt: ob bei der
  HypoVereinsbank die Zeile „Bei den gespeicherten Bankdaten liegt eine andere Adresse …“ im Log stand und ob
  sonst etwas darin stand. Bittet man um ein Log: Gebraucht werden nur die Rückmeldungen (HIRMG, HIRMS) und
  die Fehlermeldung, nicht Namen, Kontonummern und Buchungen.
- Eine Erstanmeldung ist mit lib-fints 1.7.0 gegen keine echte Bank gelaufen, nur gegen die Testbank: Die
  drei Bankzugänge des Nutzers waren schon angemeldet. Anders als mit 1.6.0 scheitert sie, wenn nach
  gelungener Anmeldung die Abfrage der TAN-Medien scheitert oder, nach einer Freigabe, die der IBANs (siehe
  „Eigenheiten von lib-fints“). Wer mit 0.2.4 eine Bank neu einrichtet, macht den ersten echten Lauf.
- Die beiden Fragen des Autors von lib-fints in den geschlossenen Issues 58 und 59 sind beantwortet: am
  12.12.2026 als je ein Kommentar unter dem Konto des Nutzers, auf sein Ja zu den vorgelegten Texten, danach
  zurückgelesen und verglichen. In Issue 58 steht das Ergebnis der wiederholten Zufallsprüfung (180 000
  Eingaben und 20 000 ganze Abläufe ohne Hänger, 1.6.0 hängt an 24 der ersten 150; siehe „Eigenheiten von
  lib-fints“), in Issue 59, dass kein Bedarf besteht, die Einträge aus HIKOM aufzulisten, und dass Anfragen
  an die HypoVereinsbank mit 1.7.0 laufen. Vor dem Posten nachgeprüft: die Ergebnisdateien der
  Zufallsprüfung, eine neue Stichprobe gegen 1.7.0 (3000 Eingaben, kein Hänger) und die Gegenprobe gegen
  1.6.0 (wieder 24 von 150). Über das Projekt und die anderen Banken des Nutzers steht in den Kommentaren
  nichts; das gilt auch für jede weitere Antwort dort, und jede braucht wieder sein Ja.
- Vorgeschlagen, nicht gebaut: Mit `client.getTanMedia()` aus lib-fints 1.7.0 könnte der Node die
  Bezeichnungen der TAN-Medien selbst holen, bevor er sich mit dem TAN-Verfahren anmeldet, sie in der
  Fehlermeldung nennen, ein einziges von selbst nehmen und im Dialog des Bankzugangs zur Auswahl stellen. Das
  ist ein eigener Dialog mit PIN: Er muss durch die Anmeldesperre laufen wie jeder andere Aufruf (`_call`),
  und zwar nur innerhalb eines Abrufs, nie aus dem Editor (Regel 4 und „Konventionen“). Die Testbank muss
  einen solchen Dialog erst lernen (HKTAN der Anmeldung mit Bezug HKTAB statt HKIDN, ohne Bezeichnung). Ob
  eine Sparkasse ihn annimmt, ist nicht beobachtet; hbci4java geht so vor.
- Bei einem Bankzugang, der mit 0.2.2 oder 0.2.3 bei einer Bank wie der HypoVereinsbank angemeldet wurde,
  bleibt die Adresse der Bank im Stand stehen (`bpd.url`), bis eine neue Erstanmeldung sie ersetzt
  (`msg.resync = true`). Benutzt wird sie nicht, und im Log steht dazu einmal je Sitzung eine Zeile. Der Node
  könnte sie beim Laden selbst durch die eingestellte ersetzen; gebaut ist das nicht.
- Kommt in der Erstanmeldung ohne Freigabe auf die Abfrage der IBANs etwas Unlesbares, gilt die Erstanmeldung
  trotzdem (siehe „Eigenheiten von lib-fints“): Die Konten stehen bis zum nächsten Dialog ohne BIC da. Der
  Node hat den gescheiterten Austausch mitgelesen und könnte die Erstanmeldung scheitern lassen; gebaut ist
  das nicht.
- HypoVereinsbank: Mit 0.2.2-beta.3 laufen dort Erstanmeldung, Kontostand und Umsätze (siehe „Wissen über
  FinTS und Atruvia“); der Anlass für 0.2.2 ist damit erledigt. Offen ist, wie lange die Bank nach der
  Erstanmeldung auf die TAN verzichtet und mit welchen Rückmeldungen sie Umsatz- und Saldenabruf beantwortet;
  die Testbank antwortet dabei wie die Atruvia. Bittet man den Nutzer um das Log eines Umsatzabrufs: Es
  enthält die Buchungen. Gebraucht werden daraus nur die Rückmeldungen (HIRMG, HIRMS) und die Fehlermeldung.
  Die beiden Prüfskripte waren Wegwerfskripte außerhalb des Repositorys (Regel 1: Im Repository spricht
  nichts mit einer echten Bank) und gaben sich in keiner Form als Browser aus; das bleibt so.
- Sparkasse: Mit 0.2.2-beta.4 laufen dort Erstanmeldung, Kontostand und Umsätze (siehe „Wissen über FinTS und
  Atruvia“); der Anlass für diese Testfassung ist damit erledigt. Offen ist, wie lange die Bank nach der
  Erstanmeldung auf die Freigabe verzichtet, in welchem CAMT-Format sie liefert und was sie zum Saldenabruf
  für das Depot sagt: Bei „alle Konten“ steht es an zweiter Stelle und erlaubt den Saldenabruf; lehnt die
  Bank ihn dafür ab, bekommen die Konten danach keinen Kontostand mehr (siehe unten, „Ein Fehler bei einem
  Konto“). Bittet man den Nutzer um ein Log: Es enthält Namen, Kontonummern, Buchungen und die
  Benutzerkennung, die die Bank nennt. Gebraucht werden nur die Rückmeldungen (HIRMG, HIRMS), die Versionen
  der Aufträge und die Fehlermeldung.
- Die zwei Wünsche des Nutzers vom 10.12.2026 für den Bankzugang sind gebaut, als Testfassung 0.2.3-beta.1
  und daraus 0.2.3 (siehe „Stand“ und „Aufbau“): Die Produkt-ID wird aus den vorhandenen Bankzugängen
  übernommen, und TAN-Verfahren und TAN-Medium stehen zur Auswahl. Offen ist daran:
  - Der Nutzer hat die Testfassung am 10.12.2026 ausprobiert: „Funktioniert bei allen drei Banken“ (ohne
    Einzelheiten, siehe „Stand“). Danach hat er verlangt, 0.2.3 vorzubereiten; das ist am selben Tag
    geschehen (Schritte 1 und 2 der Veröffentlichung, siehe dort), ebenso auf sein Ja der Push mit grüner CI
    (Schritt 3), Tag `v0.2.3` und Release (Schritt 4), `npm publish` durch ihn selbst (Schritt 5) und
    „request refresh“ in der Flow Library (Schritt 6). Die Veröffentlichung ist damit abgeschlossen; der
    Katalog der Palette führt 0.2.3 seit dem 11.12.2026. Vor dem Tag hat der Nutzer mit dem
    fertigen Paket gegen seine drei Banken abgerufen, wie bei 0.2.2 (siehe „Stand“). Am Abruf ändert die
    Fassung nur, dass der
    Stand nach der ersten Anmeldung der Erstanmeldung einmal mehr geschrieben wird, und die Produktversion
    gegenüber der Bank (0.2.3). Ob eine Erstanmeldung mit dem früh abgelegten Stand bei einer echten Bank
    lief, ist nicht bekannt: Die drei Bankzugänge des Nutzers waren mit 0.2.2 schon angemeldet.
  - Im Browser angesehen ist der Dialog nur mit Node-RED 5.0.10, im dunklen und im hellen Erscheinungsbild.
    Mit Node-RED 3.1 und 4.1 laufen die Tests; wie der Dialog dort aussieht, ist nicht nachgesehen.
  - Bei den drei Banken des Nutzers war je genau ein Verfahren erlaubt; gefehlt hat dort die Bezeichnung des
    TAN-Mediums. Die kennt auch die Auswahl erst nach einer gelungenen Anmeldung mit dem Verfahren (siehe den
    nächsten Punkt); bis dahin sagt der Dialog nur, dass das Verfahren sie verlangt.
  - Die Auswahl gilt dem deployten Bankzugang. Ändert jemand im Dialog die Bankleitzahl, blendet der Dialog
    sie aus; eine geänderte Benutzerkennung oder FinTS-URL bemerkt er erst nach dem Deploy (dann ist der
    Stand einem anderen Zugang zugeordnet, und `tanOptions` nennt nichts).
  - Bis die Erstanmeldung abgeschlossen ist, wiederholt jeder Auslöser die erste Anmeldung (mit HKSYN), und
    die Bank teilt jedes Mal eine Kundensystem-ID zu. Das war schon vor 0.2.3-beta.1 so. Mit den vorab
    abgelegten Verfahren ließe sich die erste Anmeldung beim zweiten Versuch sparen; gebaut ist das nicht.
  - Die Beschriftungen *TAN-Verfahren* und *TAN-Medium* zeigen mit `for` auf das Eingabefeld, auch wenn
    gerade nur die Auswahl zu sehen ist.
- Ohne eingetragene Bezeichnung kommt der Node bei einer Bank mit Pflichtangabe nicht weiter: Der Nutzer muss
  sie kennen. Abrufen ließe sie sich vorab mit einem eigenen Dialog für HKTAB; lib-fints bietet ihn seit 1.7.0
  an (`getTanMedia()`, siehe oben).
- Dem Autor von lib-fints nicht gemeldet: der erfundene Name `default` für ein Pflicht-TAN-Medium.
- 0.2.2 ist seit dem 10.12.2026 veröffentlicht (siehe „Veröffentlichung“). Davor erledigt: Abrufe des Nutzers
  gegen VR-Bank und HypoVereinsbank mit dem fertigen Paket (bei der Sparkasse lief 0.2.2-beta.4), die
  Entscheidung über die Berichtigung der Köpfe (sie bleibt, siehe unten), der Umstieg von einem installierten
  0.2.1 (siehe unten) und die Anleitung zur TAN-Eingabe ohne Deploy. Die danach vereinbarten Hilfen für den
  Bankzugang sind als Testfassung 0.2.3-beta.1 gebaut und als 0.2.3 am 10.12.2026 veröffentlicht (siehe oben
  und „Veröffentlichung“). Vereinbart ist danach nichts Weiteres.
- Wie eine TAN im laufenden Flow an den wartenden Node kommt, steht seit dem 10.12.2026 in der README
  (*TAN eingeben*), und das Beispiel *TAN eingeben* bringt ein Formular dafür mit (`examples/TAN
  eingeben.json`: `http in` für GET und POST unter `/fints-tan`, ein Function-Node gibt nur `{ tan }` weiter;
  die TAN steht nicht in der URL und nicht in der Antwort an den Browser). Ausprobiert im eingebetteten
  Node-RED 5.0.10 gegen die Testbank (Verfahren 904, HKTAN Version 6), mit dem Beispiel so, wie es im Paket
  liegt. Dabei auch gesehen: Ein Deploy, der nur geänderte Nodes neu startet (`Node-RED-Deployment-Type:
  nodes`), lässt den wartenden Node bestehen; ein Inject-Node mit `msg.tan` geht dann auch. Schickt ein Deploy
  die Zugangsdaten des Bankzugangs mit, gilt der als geändert, und das Warten endet. Auf welchem Weg der
  Nutzer bei der HypoVereinsbank die TAN übergeben hat, ist nicht bekannt. Das Beispiel ist in keinem
  Testpaket; es kommt mit 0.2.2.
- Bei den drei Versuchen gegen die HypoVereinsbank ging die zweite Anmeldung samt PIN an
  `https://hbci.hypovereinsbank.de/`, einen Webserver der Bank, der kein FinTS spricht. Der Rechner gehört
  der Bank, und sie nennt ihn selbst; ob der Nutzer die PIN trotzdem ändern will, entscheidet er.
- Dass lib-fints die Adresse aus HIKOM übernahm, ohne auf die Zugangsart zu sehen, und nur den ersten Eintrag
  las, ist dem Autor seit dem 10.12.2026 gemeldet (Issue 59 dort) und in lib-fints 1.7.0 behoben, ebenso
  Issue 58. Der Node hängt davon nicht ab: Er schickt in jedem Fall an die eingestellte Adresse.
- Dem Autor von lib-fints nicht gemeldet: die vier Abweichungen in Signatur- und Verschlüsselungskopf. Sie
  geben bei keiner der beiden Banken den Ausschlag; der fehlende Eintrag der Kundensystem-ID (`partyID` statt
  `partyId`) ist trotzdem ein Fehler.
- Die Berichtigung der Köpfe (`lib/envelope.js`) bleibt in 0.2.2 (entschieden am 10.12.2026: vorgeschlagen,
  der Nutzer hat die Liste der offenen Punkte so übernommen). Dafür sprach: Es ist die Form der anderen
  Programme, und alle drei Banken haben sie angenommen – HypoVereinsbank und Sparkasse in ganzen Abläufen, die
  VR-Bank in einem Abruf mit 0.2.2-beta.3. Sie behebt kein beobachtetes Problem und greift in jede Nachricht
  ein; das bleibt der Preis.
- Umstieg von einem installierten 0.2.1 im laufenden Node-RED, durchgespielt am 10.12.2026 (eingebettetes
  Node-RED 5.0.10, Node.js 26.12.1, Testbank mit Freigabe je Anmeldung): 0.2.1 aus der Registry installiert
  (`POST /nodes` mit `module` und `version`), Konten und Umsätze mit „nur neue Buchungen“ abgerufen; dann das
  neue Paket darüber hochgeladen (`POST /nodes` mit `tarball`): HTTP 200, Node-RED nennt weiter 0.2.1 und als
  `pending_version` die neue Fassung, bis es neu startet. Nach dem Neustart: neue Fassung geladen, keine neue
  Erstanmeldung, die abgelegte Kundensystem-ID in den Anfragen, nichts gilt als neu, *Konten* zeigt den
  gespeicherten Stand ohne Anfrage an die Bank. Geprüft mit einem Paket aus dem Arbeitsstand (Code wie
  0.2.2-beta.4, dazu das neue Beispiel); mit dem fertigen 0.2.2 zu wiederholen, falls sich `lib/` oder
  `nodes/` bis dahin ändern.
- Der Hänger im Dekoder von lib-fints ist erledigt: dem Autor am 09.12.2026 gemeldet (Issue 58 dort), in
  lib-fints 1.7.0 behoben und am 12.12.2026 mit einer Zufallsprüfung nachgeprüft (siehe „Eigenheiten von
  lib-fints“). Seit 0.2.4-beta.1 trägt der Node 1.7.0, und die Prüfung auf At-Zeichen ist entfallen, die auf
  den Nachrichtenkopf nicht.
- Umleitungen: erledigt mit 0.2.4-beta.1. lib-fints 1.7.0 folgt keiner Umleitung mehr, der Node setzt
  `redirect: 'manual'` außerdem selbst und meldet eine Umleitung mit `REQUEST`, Status und Ziel (siehe
  „Eigenheiten von lib-fints“). Entschieden ist damit auch die Frage, ob der Node sie selbst abweisen soll:
  ja, über denselben Eingriff in `fetch`, der schon die Adresse bestimmt – die Anfrage enthält die PIN, und
  wohin sie geht, soll nicht von der Fassung der Bibliothek abhängen. Beobachtet ist eine Umleitung bei keiner
  Bank.
- Flow Library: erledigt für 0.2.3 und für 0.2.4 (Katalog seit dem 12.12.2026, siehe oben). Der Katalog der
  Palette führte 0.2.3 seit
  dem 11.12.2026 (siehe
  „Veröffentlichung“, „So lief 0.2.3“). Bei jeder weiteren Fassung braucht es wieder „request refresh“ durch
  den Nutzer auf flows.nodered.org/node/@compeso/node-red-contrib-fints; ohne das bleibt die Palette bei der
  alten. Am 10.12.2026 bot sie noch 0.2.1 an, obwohl 0.2.2 und 0.2.3 veröffentlicht waren, und mit 0.2.1
  scheitert die Erstanmeldung bei HypoVereinsbank und Sparkassen.
- Ob die Bank des Nutzers Umsätze in Teilen schickt, ist weiter nicht bekannt: Im Debug-Log stünde der
  Rückmeldecode 3040.
- Die Testbank bildet Teillieferungen und die Prüfung der Nachrichtennummern so nach, wie lib-fints 1.6.0 sie
  umsetzt. Wie groß die Teile einer echten Bank sind und wie sie auf eine falsche Nummer antwortet, ist nicht
  bekannt.
- Eine neue Fassung von lib-fints meldet niemand: 1.5.4 und 1.6.0 fielen erst bei einer Durchsicht am
  07.12.2026 auf, 1.7.0 über die geschlossenen Issues. Dependabot ist im Repository auf GitHub ausgeschaltet.
- Die VR-Bank des Nutzers verlangt bei jeder Anmeldung eine Freigabe (siehe oben). Ein zeitgesteuerter Abruf
  ohne Zutun ist damit bei dieser Bank nicht möglich. Ob sie die Ausnahme für den FinTS-Zugang einrichten
  kann, muss der Nutzer bei der Bank erfragen.
- Jedes Konto wird in einem eigenen Dialog abgerufen, bei einer solchen Bank also mit je einer Freigabe.
  Mehrere Konten in einem Dialog würden das auf eine Freigabe je Abruf senken. Möglicher Weg: `FinTSClient`
  ableiten und `startCustomerOrderInteraction` überschreiben, sodass die Aufträge in einem `Dialog` gesammelt
  werden. `Dialog` ist exportiert, die Auftragsklassen sind es nicht, und `Dialog.responses` ist nach der
  Segmentkennung geordnet, liefert also je Auftragsart nur die letzte Antwort.
- Grenzen der Anmeldesperre, die bleiben: Lehnt die Bank in der Erstanmeldung erst die zweite Anmeldung ab
  (wie die Sparkasse wegen des TAN-Mediums), erreicht der Zähler nie zwei: Die erste Anmeldung gelingt jedes
  Mal und setzt ihn zurück. Gesperrt ist dann bis zum nächsten Deploy oder Neustart, nicht bis
  `msg.resetAuthBlock` (gegen die Testbank gesehen am 10.12.2026). Sie gilt je Konfigurationsknoten, zwei Bankzugänge mit derselben
  Benutzerkennung zählen getrennt. Wird Node-RED beendet, während eine Anfrage offen ist, geht eine Ablehnung
  in deren Antwort verloren. Dasselbe gilt für eine Ablehnung, die sich nicht speichern ließ, wenn Node-RED
  neu gestartet wird, bevor das Speichern wieder gelingt. Umgekehrt gilt nach einem Deploy wieder der alte
  Zähler aus der Datei, wenn sich sein Zurücksetzen nach einer gelungenen Anmeldung nicht speichern ließ; das
  führt höchstens zu einer Sperre zu früh. Wer die Datei mit dem Stand löscht oder den Bankzugang löscht und
  neu anlegt, beginnt mit dem Zähler bei null.
- Unter Windows ist nichts ausprobiert. Die Tests prüfen Dateirechte (0600), die es dort so nicht gibt; die
  Dateien im Ordner `fints` sind dort nicht auf den Benutzer beschränkt.
- Für TAN-Verfahren mit Lesegerät (Flickercode, Foto) gibt es nur die Rohdaten, keine Anzeige.
- lib-fints kann auch Kreditkartenumsätze, Depots und elektronische Kontoauszüge; der Node bietet sie nicht an.
- Aus der unabhängigen Durchsicht vom 01.12.2026, bewusst offen gelassen:
  - Ein Fehler bei einem Konto beendet den Abruf aller folgenden Konten (`nodes/fints-request.js`). Seit
    Lesefehler als Fehler gelten, blockiert ein Konto mit unlesbaren Umsätzen damit die Konten nach ihm, bis
    der Nutzer sie einzeln abruft. Besser wäre, bei solchen Fehlern mit dem nächsten Konto weiterzumachen und
    den Fehler je Konto zu melden.
  - Eine Anmeldung mit unbekanntem Ausgang (HTTP-Fehler, nicht dekodierbare Antwort) zählt für die
    Anmeldesperre nicht. Hat die Bank dabei abgelehnt, bleibt das unbemerkt, und jeder Auslöser versucht es
    erneut. Eine Obergrenze für solche Versuche in Folge gibt es nicht.
  - Die Frist von 60 s gilt für einen ganzen Aufruf von lib-fints (Anmeldung, Auftrag, alle Fortsetzungen)
    und ist im Editor nicht einstellbar (`requestTimeout` wird nicht durchgereicht).
  - Zwei Konten mit derselben IBAN (Unterkonten) haben denselben Schlüssel und lassen sich nicht einzeln
    ansprechen (`accountKey`, `_resolveAccount`). Ob eine Bank solche Konten liefert, ist nicht bekannt.
  - Die Dateien eines Nodes, der deaktiviert und danach gelöscht wird, bleiben liegen: Ein deaktivierter
    Node läuft nicht und erfährt von seinem Löschen nichts.
  - Ohne Test: `TAN_TIMEOUT` und alles zu MT940 (Abruf über HKKAZ, Lesefehler, Buchungstag), weil die
    Testbank wie Atruvia nur CAMT liefert.
- Die Schwärzung der Debug-Ausgabe hängt an einem Eingriff in die Konsole, den anderer Code im selben
  Prozess verdrängen kann. Sauberer wäre, die Debug-Ausgabe der Bibliothek gar nicht zu nutzen und selbst zu
  protokollieren; lib-fints exportiert `HttpClient` und `Dialog`, über die das gehen könnte (nicht ausprobiert).
- Die Texte der Oberfläche stehen fest in den HTML- und JS-Dateien und sind deutsch. Über `locales/`
  übersetzbar wären sie erst mit einer englischen Grundfassung, weil Node-RED auf `en-US` zurückfällt. Ob
  das kommen soll, ist nicht entschieden.
