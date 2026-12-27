# Änderungen

## 0.3.0-beta.2 – 2026-12-27

Testfassung, nicht veröffentlicht. Sie unterscheidet sich von 0.3.0-beta.1 in der Produktversion, die der Node der Bank
nennt.

**Wer von 0.2.5 oder 0.3.0-beta.1 kommt,** aktualisiert das Paket und startet Node-RED neu. Eine neue Erstanmeldung ist
nicht nötig. Die HypoVereinsbank verlangt beim ersten Abruf voraussichtlich einmal eine TAN; ihn deshalb von Hand
auslösen.

### Geändert

- **Feste Produktversion:** Der Node nennt der Bank immer die Produktversion `1.0.0` statt der Version des Pakets. Die
  HypoVereinsbank verzichtet auf die TAN offenbar nur bei einer Produktversion, die sie schon kennt: Mit 0.3.0-beta.1
  verlangte sie bei jedem Abruf eine, bis einmal eine eingegeben war; mit 0.2.5 verlangte sie keine. Künftige Fassungen sollten dort keine TAN
  mehr kosten. Welche Fassung des Pakets läuft, erfährt die Bank damit nicht mehr

Mit 0.3.0-beta.1 lief der gemeinsame Abruf mehrerer Konten am 27.12.2026 gegen zwei echte Banken: Bei der HypoVereinsbank
genügte eine TAN für alle Konten, der zweite Abruf verlangte keine mehr. Eine VR-Bank lieferte Kontostände und Umsätze von
27 Konten in je einer Anmeldung, ohne Freigabe.

## 0.3.0-beta.1 – 2026-12-27

Testfassung, nicht veröffentlicht. Sie ruft mehrere Konten in einer einzigen Anmeldung bei der Bank ab. Gelaufen ist
sie nur gegen die simulierte Bank; ob eine echte Bank mehrere Aufträge in einer Anmeldung annimmt und dann nur eine
Freigabe verlangt, muss sich erst zeigen. Die Bibliothek lib-fints bleibt bei 1.7.0.

**Wer von 0.2.5 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der gespeicherte
Stand bleiben; eine neue Erstanmeldung ist nicht nötig.

### Geändert

- **Eine Freigabe je Abruf statt je Konto:** Bis 0.2.5 meldete sich der Node für jedes Konto neu an. Eine Bank, die
  jede Anmeldung freigeben lässt, verlangte damit bei drei Konten drei Freigaben. Jetzt meldet er sich einmal an und
  schickt die Aufträge für alle Konten nacheinander, beim Umsatzabruf wie beim Kontostand. Verlangt die Bank die
  Freigabe für den Auftrag selbst, etwa bei Umsätzen von vor mehr als 90 Tagen, bleibt es bei einer je Konto
- **Ausgabe am Ende:** Die Nachrichten kommen, wenn alle Konten abgerufen sind, nicht mehr nach jedem Konto. Endet der
  Abruf mit einem Fehler, gibt der Node vorher aus, was die Bank bis dahin geliefert hat, auch beim Ausbleiben einer
  Freigabe oder bei einer Zeitüberschreitung. Nach einem Deploy während des Abrufs gibt er nichts aus und merkt sich
  nichts als ausgegeben; der nächste Abruf holt es nach
- **Frist von 60 Sekunden:** Sie beginnt mit jedem fertigen Konto von vorn. Nach einer Zeitüberschreitung oder einem
  Deploy schickt der Node keine weiteren Aufträge mehr, sondern meldet sich nur noch ab. Bisher ging der Auftrag, auf
  den niemand mehr wartete, noch hinaus

Wer nur ein Konto abruft, merkt davon nichts: Der Node schickt dieselben Nachrichten wie bisher. Nimmt eine Bank nur
einen Auftrag je Anmeldung an, lassen sich die Konten einzeln abrufen, mit `msg.account` oder einem eigenen FinTS-Node
je Konto.

## 0.2.5 – 2026-12-27

Behebt, was bei einer Durchsicht des ganzen Pakets aufgefallen ist: Angaben, die der Node falsch las oder
stillschweigend überging. Am Gespräch mit der Bank ändert die Fassung nichts; die Bibliothek lib-fints bleibt bei
1.7.0.

Vorausgegangen ist die Testfassung 0.2.5-beta.1 vom 24.12.2026. Sie lief mit echten Bankzugängen ohne Beanstandung
(gemeldet am 27.12.2026: „Es passt alles“); welche Abrufe es waren, ist nicht festgehalten. Die Angaben, die der Node
neu abweist oder anders liest, sind gegen die simulierte Bank geprüft. 0.2.5 unterscheidet sich von der Testfassung
nur in Versionsnummer und Dokumentation.

**Wer von 0.2.4 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der gespeicherte
Stand bleiben; eine neue Erstanmeldung ist nicht nötig. Was sich für bestehende Flows ändern kann, steht unten.

### Behoben

- **Datum:** `msg.from = "01.02.2026"` galt als 2. Januar, `"5"` als 1. Mai 2001 und ein Zeitstempel in Sekunden als
  Tag im Januar 1970, jeweils ohne Meldung. Der Node liest jetzt `2026-02-01`, `01.02.2026`, ISO-Zeitpunkte, ein
  Date und Zeitstempel in Millisekunden; alles andere endet mit `CONFIG`
- **Konto:** Eine Zahl oder ein Kontoobjekt in `msg.account` überging der Node und rief das eingestellte oder alle
  Konten ab, bei manchen Banken mit je einer Freigabe. Beides gilt jetzt als Konto; was kein Konto nennt, endet mit
  `CONFIG`, ohne Kontakt zur Bank
- **PIN:** Eine PIN mit Zeichen, die FinTS nicht übertragen kann (etwa `€`), ging verfälscht hinaus und zählte bei
  der Bank als Fehlversuch, ebenso der Text `${NAME}`, wenn es die Umgebungsvariable nicht gibt. Beides endet jetzt
  mit `CONFIG`, bevor sich der Node anmeldet; dasselbe gilt für Benutzerkennung, Produkt-ID und Kunden-ID. Ein
  Zeilenende am Rand der PIN, wie es Dateien mit Geheimnissen oft mitbringen, stört nicht mehr
- **TAN:** Eine TAN als Zahl verliert führende Nullen und wurde abgelehnt. Eine Zahl mit weniger als sechs Stellen
  schickt der Node nicht mehr ab; er warnt und wartet weiter. Eine leere `msg.tan` löste einen Abruf aus, jetzt
  nicht mehr
- **„Nur Buchungen ausgeben, die noch nicht ausgegeben wurden“:** Bei einem Zeitraum von mehr als 800 Tagen kamen die
  ältesten Buchungen bei jedem Abruf noch einmal. Und mit „Beim ersten Abruf nichts ausgeben, nur merken“ gab der
  Node nach einer Vergrößerung des Zeitraums den älteren Bestand als neu aus
- **Ohne Bankzugang** fehlte dem Fehler `msg.fintsError`; er trägt jetzt den Code `CONFIG`
- **`msg.from` und `msg.to`** blieben beim Umsatzabruf in den Ausgangsnachrichten. Ein Mail-Node dahinter konnte
  `msg.to` als Empfänger nehmen. Der Zeitraum steht weiter in `msg.range`

### Debug-Log

- Auch die Kundensystem-ID, an der die Bank die Installation wiedererkennt, ist jetzt geschwärzt, schon in der
  Antwort, mit der die Bank sie zuteilt
- Der Dialog des Bankzugangs sagt bei der Option, dass Kontonummern, Namen und Umsätze im Log stehen; der Hilfetext
  beschreibt sie

### Dialog und Beschreibungen

- Leere Produkt-ID, Benutzerkennung und PIN markiert der Dialog des Bankzugangs, und die Meldungen des Editors nennen
  die Felder, wie sie im Formular heißen, statt `blz` und `url`
- In einem schmalen Browserfenster ragten die Felder des Bankzugangs rechts aus dem Dialog; das ist behoben
- Hilfe und README beschreiben, was bisher fehlte: Zugangsdaten aus Umgebungsvariablen, die Felder von Konto,
  Kontostand und Status, die Einstellungen des Nodes, ein eigenes `credentialSecret`
- Die README beginnt mit dem Nutzen und einer englischen Zusammenfassung; was wann gegen welche Bank gelaufen ist,
  steht unter *Grenzen*

### Was sich für bestehende Flows ändern kann

- Andere Schreibweisen eines Datums, die `new Date()` richtig las (etwa `2026/01/31` oder der Text eines Date),
  enden jetzt mit `CONFIG`
- Leitet ein Flow die Ausgabe eines FinTS-Nodes in einen zweiten, gilt dort jetzt das Konto des ersten. Gehört der
  zweite zu einer anderen Bank, endet er mit `ACCOUNT`; dann `msg.account` dazwischen löschen. Ein mitgegebener
  Zeitraum gilt für den zweiten nicht mehr
- Wie weit frühere Abrufe zurückreichten, weiß der Node erst nach dem ersten Abruf mit dieser Fassung. Wer „nur
  merken“ benutzt und den Zeitraum vergrößern will, ruft deshalb vorher einmal mit dem bisherigen ab

## 0.2.4 – 2026-12-12

Hebt die Bibliothek lib-fints, über die der Node mit der Bank spricht, von 1.6.0 auf 1.7.0. Anlass: 1.7.0
behebt die beiden Fehler, die aus den Läufen gegen die HypoVereinsbank dem Autor der Bibliothek gemeldet
wurden (Issues 58 und 59 dort), und folgt keiner Umleitung mehr.

Weil sich die Bibliothek ändert, die mit der Bank spricht, lief der Stand vorher als Testfassung 0.2.4-beta.1
gegen die drei Banken, bei denen 0.2.3 läuft: Am 12.12.2026 gelangen damit Abrufe gegen die VR-Bank, die
HypoVereinsbank und die Sparkasse („Abruf funktioniert bei allen drei Banken“). Welche Abrufe es waren und ob
im Log etwas stand, ist nicht festgehalten. Eine Erstanmeldung ist mit lib-fints 1.7.0 nur gegen die
simulierte Bank gelaufen: Die drei Bankzugänge waren schon angemeldet. 0.2.4 unterscheidet sich von der
Testfassung nur in Versionsnummer und Dokumentation.

**Wer von 0.2.3 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der
gespeicherte Stand bleiben; eine neue Erstanmeldung ist nicht nötig.

### Was lib-fints 1.7.0 ändert

- Der Dekoder bleibt an keiner Antwort mehr hängen: Als Längenangabe von Binärdaten gilt nur noch die genaue
  Form `@<Ziffern>@`. Bis 1.6.0 konnte ein At-Zeichen, das die Bank nicht maskiert hatte, eine Endlosschleife
  auslösen, die ganz Node-RED anhielt, oder Segmente verschwinden lassen
- Die Bibliothek bleibt bei der Adresse, die man ihr nennt. Bis 1.6.0 schickte sie nach der ersten Antwort an
  die erste Adresse aus den Bankparametern, gleich für welche Zugangsart; bei der HypoVereinsbank ging die
  Anmeldung samt PIN so an einen Webserver, der kein FinTS spricht
- Sie folgt keiner Umleitung mehr: Bei HTTP 307 und 308 ginge die Anfrage samt PIN sonst an das Ziel der
  Umleitung
- Sie weist selbst ab, was nicht mit einem Nachrichtenkopf beginnt, und verlangt in jeder Antwort eine
  Rückmeldung der Bank; eine Antwort, die nach dem Kopf abbricht, ist damit ein Fehler
- Scheitert nach gelungener Anmeldung eine spätere Nachricht desselben Dialogs, meldet sie das mit der
  Antwort auf die Anmeldung. Bis 1.6.0 galt die Anmeldung dann als gelungen
- Aus der Liste der TAN-Medien übernimmt sie nur noch aktive
- Unverändert: Für ein TAN-Medium, das Pflicht ist und fehlt, schickt die Bibliothek weiter den erfundenen
  Namen `default`, und Signatur- und Verschlüsselungskopf füllt sie weiter an vier Stellen anders als andere
  FinTS-Programme. Beides fängt der Node wie bisher ab

### Was der Node weiter selbst tut und was entfällt

- **Entfallen:** die Prüfung jeder Antwort auf ein At-Zeichen, das weder maskiert ist noch Binärdaten
  einleitet. Sie war ein Notbehelf gegen den Hänger im Dekoder. Vorher geprüft, jeweils in einem eigenen
  Prozess mit Frist: 180 000 fehlerhafte Eingaben gegen den Dekoder von 1.7.0 und 20 000 ganze Abrufe gegen
  die simulierte Bank mit verfälschten Antworten – kein Hänger. Zur Gegenprobe blieb der Dekoder von 1.6.0 an
  24 der ersten 150 dieser Eingaben hängen. Eine Nachricht mit einer unmaskierten E-Mail-Adresse liest die
  Bibliothek jetzt einfach
- **Bleibt:** Der Bibliothek gibt der Node nur, was mit einem Nachrichtenkopf beginnt. So bestimmt er, was
  mit der Debug-Option von einer HTML-Seite oder anderem im Log steht: lesbar, geschwärzt und ohne lange
  Zeichenketten, in denen eine zitierte Anfrage samt PIN stecken kann
- **Bleibt:** Jede Anfrage geht an die FinTS-URL aus dem Bankzugang. Nötig ist das weiter für Bankzugänge,
  die mit 0.2.3 oder früher angemeldet wurden: Bei deren gespeicherten Bankdaten kann noch die Adresse liegen,
  die die Bank genannt hat, und die Bibliothek schickt an die Adresse aus den Bankdaten. Im Log steht dann
  einmal je Sitzung „Bei den gespeicherten Bankdaten liegt eine andere Adresse …“. Mit `msg.resync = true`
  legt eine neue Erstanmeldung die eingestellte Adresse ab
- **Neu:** Der Node sorgt selbst dafür, dass keiner Umleitung gefolgt wird, und verlässt sich dabei nicht auf
  die Bibliothek. Antwortet unter der FinTS-URL eine Umleitung, endet der Abruf mit `REQUEST` und der Meldung
  „Statt einer Antwort der Bank kam eine Umleitung (HTTP 307) nach … Ihr folgt der Node nicht …“; das Ziel
  steht ohne Abfrageteil und geschwärzt darin. Für die Anmeldesperre zählt das nicht
- **Bleibt:** die Berichtigung von Signatur- und Verschlüsselungskopf und die Regel, dass es ohne Bezeichnung
  keine Anmeldung mit einem Verfahren gibt, das ein TAN-Medium verlangt

### Was sich im Verhalten ändert

- Lehnt die Bank nach gelungener Anmeldung die Abfrage der TAN-Medien ab oder kommt darauf etwas Unlesbares,
  scheitert schon die Erstanmeldung: mit dem Fehler der Bank (`BANK`) oder mit `REQUEST` und der Beschreibung
  dessen, was ankam. Dasselbe gilt für die Abfrage der IBANs, wenn die Anmeldung eine Freigabe brauchte. Bis
  0.2.3 galt die Erstanmeldung dann als gelungen, und es scheiterten erst die Abrufe danach. Für die
  Anmeldesperre zählt beides nicht, solange die Bank dabei nicht die PIN ablehnt
- Die Meldung zu einer HTML-Seite nennt nicht mehr, wohin die Anfrage umgeleitet wurde: Dazu kommt es nicht
  mehr. Die Meldung „… der Node hat sie ihr deshalb nicht übergeben“ gibt es nicht mehr
- TAN-Medien, die bei der Bank nicht aktiv sind, stehen im Dialog des Bankzugangs und in `msg.tanMethods`
  nicht mehr zur Auswahl
- Der Aufbau des gespeicherten Stands ist derselbe; ein Wechsel zurück zu 0.2.3 ist ohne Weiteres möglich
- Gegenüber der Bank nennt diese Fassung die Produktversion 0.2.4

### Tests

- Die simulierte Bank nennt in ihren Bankparametern bis zu neun Adressen, kann unter ihrer Adresse eine
  Umleitung antworten lassen, die Abfrage der TAN-Medien ablehnen und TAN-Medien nennen, die nicht aktiv sind
- Neu gefasst sind die Tests, die das alte Verhalten der Bibliothek zur Adresse festhielten: Die Bibliothek
  bleibt bei der eingestellten Adresse, schickt aber an eine fremde aus abgelegten Bankdaten; der Node schickt
  auch mit einem solchen Stand an die eingestellte
- Was der Dekoder von 1.6.0 nicht zu Ende las, läuft weiter in einem eigenen Prozess mit Frist: Bliebe eine
  künftige Fassung wieder hängen, scheitert der Test, statt den Testlauf anzuhalten
- 205 Tests (vorher 192). In der CI liefen sie mit dem Stand der Testfassung in allen sieben Kombinationen
  von Node.js 18 bis 26 und Node-RED 3.1 bis 5.0

## 0.2.3 – 2026-12-10

Zwei Hilfen im Dialog des Bankzugangs, beide aus der Einrichtung dreier Banken mit 0.2.2: Die Produkt-ID
musste jedes Mal neu eingetragen werden, und was die Bank an TAN-Verfahren und TAN-Medien erlaubt, stand nur
in Fehlermeldungen und im Abruf *Konten und TAN-Verfahren*. Am Abruf selbst und an der Anmeldesperre ändert
sich nichts.

Die Oberfläche ist im Editor von Node-RED 5.0.10 gegen die simulierte Bank ausprobiert. Als Testfassung
0.2.3-beta.1 lief der Stand am 10.12.2026 außerdem in einer Installation mit drei Banken (VR-Bank,
HypoVereinsbank, Sparkasse), mit der Rückmeldung „funktioniert bei allen drei Banken“. Ob dabei Abrufe oder
eine Erstanmeldung gegen die Banken liefen, ist nicht bekannt; die drei Bankzugänge waren mit 0.2.2 schon
angemeldet. 0.2.3 unterscheidet sich von der Testfassung nur in Versionsnummer und Dokumentation. Mit dem
fertigen Paket liefen am selben Tag Abrufe gegen alle drei Banken.

**Wer von 0.2.2 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der
gespeicherte Stand bleiben. Für Bankzugänge, die schon angemeldet waren, steht die Auswahl sofort bereit: Sie
kommt aus den Bankdaten, die 0.2.2 abgelegt hat.

### Produkt-ID übernehmen

- Die Produkt-ID gehört zur Registrierung bei der Deutschen Kreditwirtschaft, nicht zur Bank, und ist in jedem
  Bankzugang dieselbe. Ist das Feld leer und tragen alle anderen Bankzugänge dieselbe Produkt-ID, ist sie
  vorbelegt; darunter steht, aus welchen Bankzugängen sie stammt
- Tragen die anderen Bankzugänge verschiedene Produkt-IDs, stehen sie neben dem Feld zur Auswahl. Das Feld
  bleibt frei überschreibbar, und was schon darin steht, wird nie ersetzt
- Das geschieht allein im Editor. Für einen Bankzugang, der in derselben Sitzung angelegt und noch nicht
  deployt ist, nimmt der Dialog den Wert aus dem Editor; für die übrigen holt er ihn dort, wo Node-RED ihn auch
  deren eigenem Dialog liefert

### Auswahl von TAN-Verfahren und TAN-Medium

- Welche TAN-Verfahren die Bank dem Zugang erlaubt, erfährt der Node bei der ersten Anmeldung der
  Erstanmeldung. Er legt es jetzt gleich danach ab, nicht erst mit der abgeschlossenen Erstanmeldung, also auch
  dann, wenn der Abruf mit `CONFIG` endet, weil mehrere Verfahren in Frage kommen oder die Bezeichnung des
  TAN-Mediums fehlt
- Der Dialog des Bankzugangs bietet diese Verfahren unter *TAN-Verfahren* zur Auswahl an: Nummer, Name,
  Freigabe in der App oder TAN-Eingabe. *Nicht festlegen* nennt das Verfahren, das der Node von sich aus nimmt
- Ein Hinweis darunter sagt, von wann die Angaben der Bank sind und ob das gewählte Verfahren die Bezeichnung
  eines TAN-Mediums verlangt, freistellt oder nicht zulässt
- Unter *TAN-Medium* stehen die Bezeichnungen zur Auswahl, die die Bank nennt. Das tut sie erst nach einer
  gelungenen Anmeldung mit dem Verfahren; verlangt das Verfahren die Bezeichnung, ist sie beim ersten Mal
  weiter von Hand einzutragen. Hat die Bank die Anmeldung mit einer Bezeichnung angenommen, die ihre Liste
  nicht nennt, steht auch diese zur Auswahl
- Freie Eingabe bleibt: *andere Nummer …* und *andere Bezeichnung …* geben das Feld frei, und ohne Angaben
  der Bank stehen die Felder da wie bisher. Vor dem ersten Abruf sagt ein Hinweis, dass die Auswahl erst
  danach gefüllt ist
- Der Dialog meldet sich nie bei der Bank an: Das liefe am Flow und an der Anmeldesperre vorbei. Er liest über
  die Admin-Schnittstelle von Node-RED, was der Node abgelegt hat (`fints-config/<id>/tan-methods`,
  Berechtigung `fints-config.read`). Zugangsdaten stehen nicht in der Antwort
- Die Auswahl gilt dem Zugang, für den sie abgelegt wurde. Nach geänderter Bankleitzahl, FinTS-URL oder
  Benutzerkennung ist sie leer, bis ein Abruf gelaufen ist; `msg.resync = true` verwirft sie mit den übrigen
  Bankdaten

### Gespeicherter Stand

- `bank-<id>.json` enthält zwischen der ersten Anmeldung und dem Ende der Erstanmeldung die erlaubten
  TAN-Verfahren (`allowedTanMethods`). Nach der Erstanmeldung sieht die Datei aus wie bei 0.2.2; ein Wechsel
  zurück zu 0.2.2 ist deshalb ohne Weiteres möglich
- Fällt das Ablegen nach der ersten Anmeldung aus, läuft die Erstanmeldung weiter wie bei jedem Speicherfehler
  während eines Aufrufs; der nächste Abruf beginnt erst, wenn sich der Stand wieder speichern lässt
- Gegenüber der Bank nennt diese Fassung die Produktversion 0.2.3

### Dokumentation

- README: Abschnitt *Auswahl im Bankzugang*; was die neue Adresse der Admin-Schnittstelle herausgibt und wie
  sie geschützt ist
- Hilfetexte zu *Produkt-ID*, *TAN-Verfahren* und *TAN-Medium* im Bankzugang

### Tests

- Die simulierte Bank kann in ihren Bankparametern TAN-Verfahren nennen, die dem Zugang nicht erlaubt sind,
  wie die Sparkasse ihre vier chipTAN-Verfahren neben pushTAN
- Der Dialog des Bankzugangs läuft in den Tests gegen ein kleines Stück nachgebildetes jQuery: was er
  einträgt, was er zur Auswahl stellt, dass die freie Eingabe bleibt
- 192 Tests, 22 mehr als in 0.2.2. Gelaufen lokal unter macOS mit Node.js 26.12.1 und Node-RED 5.0.10, 4.1.18
  und 3.1.15, mit Node-RED 5.0.10 auch mit `TZ=Asia/Tokyo` und `TZ=America/New_York`; danach auf GitHub in
  allen sieben Kombinationen von Node.js 18 bis 26 und Node-RED 3.1 bis 5.0

## 0.2.2 – 2026-12-10

Macht den Node bei zwei weiteren Banken nutzbar, der HypoVereinsbank und den Sparkassen. Mit 0.2.1
scheiterte dort schon die Erstanmeldung, aus zwei verschiedenen Gründen. Dazu sagt der Node jetzt, was
ankam, wenn eine Bank nicht mit einer FinTS-Nachricht antwortet.

Erprobt ist der Stand gegen drei echte Banken, mit den Testfassungen vom 10.12.2026: gegen die
HypoVereinsbank mit 0.2.2-beta.3 (Erstanmeldung mit TAN-Eingabe, Kontostand, Umsätze), gegen eine Sparkasse
mit 0.2.2-beta.4 (Erstanmeldung mit Freigabe in der App, Kontostand, Umsätze) und gegen eine VR-Bank mit
einem Abruf von 0.2.2-beta.3. Von 0.2.2-beta.4 unterscheidet sich 0.2.2 in Versionsnummer, Dokumentation,
einem Hilfetext und einem zusätzlichen Beispiel. Mit dem fertigen Paket liefen am selben Tag Abrufe gegen die
VR-Bank und die HypoVereinsbank. Den Weg dorthin, mit drei falschen Vermutungen, zeigen die Abschnitte zu den
Testfassungen weiter unten.

**Wer von 0.2.1 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der
gespeicherte Stand bleiben; eine neue Erstanmeldung ist nicht nötig (gegen die simulierte Bank geprüft, auch
als Upload über ein installiertes 0.2.1 in einem laufenden Node-RED). Für Volks- und Raiffeisenbanken ändert
sich am Ablauf nichts.

**Was sich im Verhalten ändert:**

- Jede Anfrage geht an die FinTS-URL aus dem Bankzugang, auch wenn die Bank in ihren Bankparametern eine
  andere Adresse nennt. `msg.bank.url` nennt die eingestellte
- Verlangt die Bank für das TAN-Verfahren die Bezeichnung eines TAN-Mediums und steht keine im Bankzugang,
  endet der Abruf mit `CONFIG`, bevor sich der Node mit dem Verfahren anmeldet. Wer bei einer solchen Bank
  bisher ohne Eintrag auskam, weil sie den Namen `default` hinnahm, trägt ihn jetzt selbst ein
- Signatur- und Verschlüsselungskopf jeder Nachricht sind so gefüllt, wie andere FinTS-Programme es tun
- Was keine lesbare FinTS-Nachricht ist, gibt der Node nicht mehr an die Bibliothek lib-fints weiter

### HypoVereinsbank

- Die Bank nennt in ihren Bankparametern an erster Stelle eine Adresse für HBCI ohne PIN/TAN
  (`hbci.hypovereinsbank.de`). Die Bibliothek lib-fints übernimmt die erste Adresse, ohne auf die Zugangsart
  zu sehen, und schickte die zweite Anmeldung der Erstanmeldung samt PIN dorthin; dort antwortet ein Webserver
  mit einer HTML-Seite. Der Node schickt jetzt jede Anfrage an die eingestellte FinTS-URL
- Eingerichtet wird die Bank mit der FinTS-URL `https://hbci-01.hypovereinsbank.de/bank/hbci` und der
  Bankleitzahl 70020270. Das TAN-Verfahren 904 „appTAN-Verfahren“ erwartet eine TAN; verlangt wurde sie bei
  der Erstanmeldung, Kontostand und Umsätze liefen danach ohne

### Sparkassen

- Das Verfahren 923 „pushTAN 2.0“ verlangt die Bezeichnung des TAN-Mediums schon in der Anmeldung. Die
  Bibliothek trägt den erfundenen Namen `default` ein, solange keine gewählt ist, und der Node wählte bisher
  erst nach der Anmeldung; die Bank lehnte ab mit 9955 „Die Gerätebezeichnung ist unbekannt“. Jetzt gilt die
  Bezeichnung aus dem Feld *TAN-Medium* des Bankzugangs von der ersten Anmeldung mit dem Verfahren an
- Einzutragen ist `Alle Geräte`; so führt es die Bank auch in ihrer Liste der TAN-Medien. Freigegeben wird in
  der S-pushTAN-App, bei der Erstanmeldung; Kontostand und Umsätze liefen danach ohne weitere Freigabe
- Eine Bezeichnung, die sich mit FinTS nicht übertragen lässt (Zeichen außerhalb von ISO 8859-1, mehr als 32
  Zeichen), weist der Node vor der Anmeldung ab
- Im Online-Banking zeigt die Sparkasse den Node mit dem Kontozugriff „Komplettzugriff“. Das beschreibt, was
  ein FinTS-Zugang dürfte, nicht was der Node tut: Er liest nur. Die README sagt dazu mehr

### Antworten, die keine FinTS-Nachricht sind

- Kommt unter der FinTS-URL mit einem HTTP-Status für Erfolg etwas anderes an als eine FinTS-Nachricht, nennt
  die Fehlermeldung (`REQUEST`), was es war: eine HTML-Seite mit ihrem Titel, Text, Daten oder nichts, dazu
  HTTP-Status, Content-Type, Länge und eine Umleitung. Aus der Antwort zitiert sie höchstens den Titel oder
  einen kurzen Text, geschwärzt wie die Debug-Ausgabe
- Der Dekoder von lib-fints 1.6.0 kann an solchen Antworten hängen bleiben, statt zu scheitern, und hält
  dann ganz Node-RED an. Der Node gibt der Bibliothek deshalb nur noch Antworten, die mit einem
  Nachrichtenkopf beginnen und nichts enthalten, woran der Dekoder hängen bleibt. Dem Autor der Bibliothek
  ist der Fehler gemeldet

### TAN eingeben

- Neues Beispiel *TAN eingeben*: ein kleines Formular unter `/fints-tan`, über das eine TAN den wartenden
  Node erreicht, ohne dass deployt wird
- Die README beschreibt den Weg und sagt, welche Deploy-Art das Warten auf die TAN bestehen lässt

### Dokumentation

- README: Abschnitte zur HypoVereinsbank und zu Sparkassen; *TAN eingeben*; `tanMedia` in `msg.tanMethods`;
  was „Komplettzugriff“ bedeutet
- Hilfetexte zum Feld *TAN-Medium* im Bankzugang und zu `msg.tan`

### Tests

- 170 Tests, 44 mehr als in 0.2.1. Die simulierte Bank bildet nach, was an HypoVereinsbank und Sparkasse
  beobachtet ist: eine fremde Adresse in den Bankparametern, TAN-Eingabe mit HKTAN Version 6, ein
  Pflicht-TAN-Medium und die Liste der TAN-Medien, Benutzerparameter mit Version 0, zwei CAMT-Formate, ein
  Depot ohne IBAN
- Gelaufen in der CI in allen sieben Kombinationen von Node.js 18 bis 26 mit Node-RED 3.1 bis 5.0

## 0.2.2-beta.4 – 2026-12-10

Vierte Testfassung zu 0.2.2, nicht auf npmjs.com. Anlass ist eine dritte Bank: Bei einer Sparkasse lehnte
die Bank am 10.12.2026 die Anmeldung mit 0.2.2-beta.3 ab – 9955 „Auftrag nicht ausgeführt - Die
Gerätebezeichnung ist unbekannt.“ Mit 0.2.2-beta.3 lief am selben Tag ein Abruf gegen die VR-Bank.
Nachtrag: Mit dieser Fassung und dem TAN-Medium „Alle Geräte“ ist dem Nutzer am 10.12.2026 die Erstanmeldung
bei der Sparkasse gelungen, mit Freigabe in der App (*Konten und TAN-Verfahren*), und danach liefen dort
*Kontostand* und *Umsätze* ohne weitere Freigabe.

### Das TAN-Medium steht schon in der Anmeldung

- Manche TAN-Verfahren verlangen die Bezeichnung eines TAN-Mediums, also des Geräts oder der Karte, mit der
  freigegeben wird; so das pushTAN-Verfahren der Sparkassen. Die Bezeichnung muss dann schon in der Anmeldung
  stehen. Bisher trug der Node sie erst nach der Anmeldung ein, wenn die Bank ihre TAN-Medien genannt hatte.
  Bis dahin schickte die Bibliothek lib-fints den Namen `default`, den sie erfindet, wenn keine Bezeichnung
  gewählt ist – auch dann, wenn im Bankzugang eine stand. Die Sparkasse kennt kein TAN-Medium dieses Namens
  und lehnte die Anmeldung ab
- Jetzt gilt die Bezeichnung aus dem Feld *TAN-Medium* des Bankzugangs von der ersten Anmeldung mit dem
  TAN-Verfahren an, auch bevor die Bank ihre Liste genannt hat und auch, wenn sie keine nennt
- Verlangt das Verfahren eine Bezeichnung und steht keine im Bankzugang, endet der Abruf mit dem Fehler
  `CONFIG`, bevor sich der Node mit dem TAN-Verfahren anmeldet. Eine Anmeldung mit erfundener Bezeichnung
  gibt es nicht mehr: Die Bank lehnte sie ab, und eine abgelehnte Anmeldung sperrt weitere Versuche
- Eine Bezeichnung, die sich mit FinTS nicht übertragen lässt (Zeichen außerhalb von ISO 8859-1, etwa
  typografische Anführungszeichen, oder mehr als 32 Zeichen), weist der Node ebenfalls vorher ab. Einen
  Umlaut aus zwei Zeichen, wie er aus Dateinamen unter macOS kommt, fügt er zu einem zusammen
- Nimmt die Bank die Anmeldung mit einer Bezeichnung an, die ihre eigene Liste der TAN-Medien nicht nennt,
  bleibt es bei der Bezeichnung; im Log steht ein Hinweis
- Für Verfahren ohne TAN-Medium ändert sich nichts; so ist es bei den Volks- und Raiffeisenbanken und bei der
  HypoVereinsbank. Wer bei einer Bank mit Pflichtangabe bisher ohne Eintrag auskam, weil sie den Namen
  `default` hinnahm, trägt ihn jetzt selbst ein

### Dokumentation

- README: Abschnitt zu Sparkassen; was die Anzeige „Komplettzugriff“ im Online-Banking der Sparkasse bedeutet
  und dass der Node nur liest; `tanMedia` in `msg.tanMethods`
- Hilfetext zum Feld *TAN-Medium* im Bankzugang
- Nachtrag, noch in keinem Testpaket: Beispiel *TAN eingeben* mit einem kleinen Formular unter `/fints-tan`,
  über das eine TAN den wartenden Node erreicht, ohne dass deployt wird; README-Abschnitt *TAN eingeben*, der
  auch sagt, welche Deploy-Art das Warten bestehen lässt

### Tests

- Die simulierte Bank kann für ein TAN-Verfahren die Bezeichnung eines TAN-Mediums verlangen oder freistellen,
  nennt ihre TAN-Medien auf Anfrage (HKTAB) und lehnt eine unbekannte Bezeichnung so ab wie die Sparkasse
- Ein Test hält fest, dass lib-fints 1.6.0 den Namen `default` schickt: Ändert eine neue Fassung das,
  schlägt er fehl
- 168 Tests, 10 mehr als in 0.2.2-beta.3. Gelaufen lokal unter macOS mit Node.js 26.12.1 und Node-RED 5.0.10
- Nachtrag nach dem Lauf gegen die Sparkasse: Die simulierte Bank bildet auch nach, was deren Bankparameter
  und Kontenliste zeigen – Benutzerparameter mit Version 0, zwei CAMT-Formate für den Umsatzabruf, ein Depot
  ohne IBAN, der Text zur Freigabe. Zwei Tests rufen damit Kontostand und Umsätze ab, einmal je CAMT-Format;
  170 Tests

## 0.2.2-beta.3 – 2026-12-10

Dritte Testfassung zu 0.2.2, nicht auf npmjs.com. Ein Lauf des Nutzers mit 0.2.2-beta.2 und eingeschalteter
Debug-Option hat gezeigt, woran die Anmeldung bei der HypoVereinsbank scheitert: nicht an der Nachricht,
sondern an der Adresse, an die sie ging. Nachtrag: Mit dieser Fassung ist dem Nutzer am selben Tag die
Erstanmeldung bei der HypoVereinsbank gelungen, mit TAN-Eingabe (*Konten und TAN-Verfahren*), und danach
liefen dort *Kontostand* und *Umsätze* ohne weitere TAN. Gegen die VR-Bank ist die Fassung nicht gelaufen.

### Anfragen gehen nur noch an die eingestellte FinTS-URL

- Bisher schickte der Node nach der ersten Antwort der Bank an die Adresse, die sie in ihren Bankparametern
  nennt: So macht es die Bibliothek lib-fints, und zwar ohne darauf zu sehen, für welche Zugangsart die
  Adresse gilt. Bei der HypoVereinsbank steht dort an erster Stelle `hbci.hypovereinsbank.de`, eine Adresse
  für HBCI ohne PIN/TAN, und nur den ersten Eintrag liest die Bibliothek. Die zweite Anmeldung der
  Erstanmeldung ging deshalb samt PIN an `https://hbci.hypovereinsbank.de`, und dort antwortet ein Webserver
  mit seiner Startseite („New Project -QHI“). Jetzt geht jede Anfrage an die FinTS-URL aus dem Bankzugang.
  Auch python-fints schickt nur an die Adresse, die man ihm nennt
- Nennt die Bank eine andere Adresse als die eingestellte, steht das einmal im Log. `msg.bank.url` nennt die
  Adresse, an die die Anfragen gehen, also die eingestellte
- Bei Banken, die in ihren Bankparametern dieselbe Adresse nennen, ändert sich nichts; so war es bei der
  VR-Bank der bisherigen Läufe (`fints2.atruvia.de`)

### Berichtigung zu 0.2.2-beta.2

- Die Köpfe der Nachricht waren nicht die Ursache. Nach den Fehlermeldungen vom 09.12.2026 hatte die
  HypoVereinsbank die erste Anmeldung auch in der Form angenommen, die lib-fints von sich aus schickt;
  gescheitert ist jedes Mal die zweite. Die Berichtigung der Köpfe bleibt vorerst: Die Bank hat sie am
  10.12.2026 angenommen, und es ist die Form, die andere FinTS-Programme schicken. Gegen die VR-Bank ist sie
  weiter nicht gelaufen
- Die Fehlermeldungen bis hierher nannten die Seite eine Antwort „der Bank“ und rieten, die FinTS-URL zu
  prüfen. Die war richtig; die Seite kam von einer anderen Adresse

### Tests

- Die simulierte Bank kann in ihren Bankparametern eine andere Adresse nennen und nur unter ihrer eigenen
  antworten; unter jeder anderen kommt die Seite, die der Nutzer im Log hatte
- Sie kann das TAN-Verfahren wie die HypoVereinsbank mit HKTAN Version 6 anbieten statt mit Version 7
- Nachtrag nach dem Lauf gegen die HypoVereinsbank: Die simulierte Bank bildet auch deren Kontenliste nach
  (Depot, Unterkontomerkmal, Eintrag ohne Konto) und die älteren Versionen von IBAN-Abfrage und Saldenabruf
- 158 Tests statt 155

## 0.2.2-beta.2 – 2026-12-10

Zweite Testfassung zu 0.2.2, nicht auf npmjs.com. Mit 0.2.2-beta.1 stand fest, was die HypoVereinsbank auf die
erste Anmeldung antwortet: eine HTML-Seite mit dem Titel „New Project -QHI“ (HTTP 200), obwohl Adresse und
Bankleitzahl stimmen. Zwei Prüfläufe des Nutzers ohne Zugangsdaten haben die Ursache eingegrenzt: Eine anonyme
Anfrage beantwortet die Bank mit FinTS, gleich in welcher Form sie ankommt; die Seite entsteht erst, wenn die
Bank die signierte Nachricht eines echten Zugangs verarbeitet. Diese Fassung ändert deshalb, was der Node in
einer solchen Nachricht schickt. Ob das bei der HypoVereinsbank hilft, ist nicht ausprobiert: Gelaufen ist die
Fassung nur gegen die simulierte Bank.

**Wer eine andere Bank abruft:** Auch dorthin gehen die Nachrichten jetzt mit berichtigten Köpfen. Es ist die
Form, die andere FinTS-Programme seit jeher schicken; gegen eine echte Bank ist sie mit diesem Paket aber
noch nicht gelaufen, auch nicht gegen die VR-Bank der bisherigen Läufe.

### Signatur- und Verschlüsselungskopf

- lib-fints 1.6.0 füllt die beiden Köpfe einer signierten Nachricht an vier Stellen anders als hbci4java (die
  Bibliothek hinter Hibiscus) und python-fints: Im Verschlüsselungskopf fehlt die Kundensystem-ID, die
  Schlüsselart dort ist `S` statt `V`, der Schlüssel besteht aus acht Ziffern `0` statt aus acht Null-Bytes,
  und der Signaturkopf nennt den Hashalgorithmus 3 statt 999. Der Node berichtigt das jetzt in jeder
  Nachricht, bevor sie hinausgeht. Die Server der Atruvia nahmen die bisherige Form hin
- Was schon stimmt, bleibt unverändert, ebenso eine Nachricht mit anderem Aufbau als erwartet. Mit der
  Debug-Option steht im Log, was berichtigt wurde. Die Debug-Ausgabe der Bibliothek zeigt die Nachricht, wie
  die Bibliothek sie gebaut hat, also ohne die Berichtigung

### Fehlermeldungen

- Kommt statt einer FinTS-Nachricht eine Seite, Text oder anderes, sagt die Meldung jetzt auch, was zu tun
  ist, wenn die FinTS-URL stimmt: Die Debug-Option im Bankzugang zeigt im Log, was ankam

### Tests

- Die simulierte Bank nimmt nur noch Nachrichten an, deren Köpfe an den vier Stellen so gefüllt sind, wie
  die anderen Programme es tun. So fällt auf, wenn eine Nachricht unberichtigt hinausgeht
- 155 Tests statt 146

## 0.2.2-beta.1 – 2026-12-09

Testfassung, nicht auf npmjs.com; veröffentlicht ist weiterhin 0.2.1. Anlass ist ein erster Versuch gegen die
HypoVereinsbank am 09.12.2026: Mit 0.2.1 scheiterte dort schon die erste Anmeldung mit der Meldung „Not all
mandatory values are present in 'segHeader', expected a value for element 'segNr'“. So meldet der Dekoder der
Bibliothek lib-fints eine Antwort, die keine lesbare FinTS-Nachricht ist, etwa eine HTML-Seite. Was die Bank
geschickt hat, ließ sich daraus nicht erkennen; es ist weiter offen. Diese Fassung sagt in so einem Fall, was
ankam. Sie ist nur gegen die simulierte Bank gelaufen, die dafür unlesbare Antworten gelernt hat.

**Wer von 0.2.1 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der
gespeicherte Stand bleiben.

### Antworten, die keine lesbare FinTS-Nachricht sind

- Die Fehlermeldung sagt, was statt einer FinTS-Nachricht ankam: eine HTML-Seite mit ihrem Titel, Text, Daten
  oder nichts, dazu HTTP-Status, Content-Type und Größe, und wohin die Anfrage umgeleitet wurde, falls sie es
  wurde. Bisher stand dort nur die Meldung des Dekoders. Vom Inhalt nennt die Meldung nicht mehr als den Titel
  oder einen kurzen Text, und auch das geschwärzt. Der Code bleibt `REQUEST`
- Ist die Antwort eine FinTS-Nachricht, an der die Bibliothek scheitert, nennt die Meldung, was am Aufbau
  auffällt: Zeichen hinter dem letzten Segment, ein Stück ohne Segmentkopf, eine Längenangabe, die nicht passt.
  Die Meldung der Bibliothek steht weiter dabei
- Schutz vor einem Hänger: Der Dekoder von lib-fints 1.6.0 kann an einer unlesbaren Antwort in eine
  Endlosschleife geraten, statt mit einem Fehler zu enden. Das hält ganz Node-RED an, und keine Frist greift
  mehr. Auslöser ist ein At-Zeichen, das weder maskiert ist noch Binärdaten einleitet, vor einer Zahl. So
  etwas kann eine Bank schicken, etwa eine E-Mail-Adresse wie `info@24bank.de` in einem Hinweistext, und es
  entsteht, wenn die Bibliothek etwas als Base64 liest, das keines ist. In Versuchen am 09.12.2026 blieb der
  Dekoder an 3 bis 4 von 100 Antworten aus zufälligen Bytes hängen. Bei einer HTML-Seite hängt es am Wortlaut:
  an 4500 Seiten aus erfundenem Fließtext nie, an einer Seite mit dem Satz „Bitte wenden Sie sich an die
  QDatenbank-Hotline.“ an passender Stelle jedes Mal, während dieselbe Seite um ein Zeichen verschoben nur die
  Meldung oben auslöst. Der Node prüft deshalb jede Antwort, bevor die Bibliothek sie liest: Was nicht mit
  einem Nachrichtenkopf beginnt oder ein solches At-Zeichen enthält, bekommt sie nicht, und der Abruf endet
  mit `REQUEST`. Ob der gemeldete Fehlversuch gegen die HypoVereinsbank ein solcher Hänger hätte werden
  können, ist nicht bekannt
- Eine leere Antwort ist jetzt ein Fehler. Die Bibliothek ließ sie gelten; die erste Anmeldung endete damit in
  „Die Bank hat für diesen Zugang kein TAN-Verfahren gemeldet“
- Mit der Debug-Option steht eine Antwort, die keine FinTS-Nachricht ist, so im Log, wie sie ankam: höchstens
  die ersten 4000 Zeichen, geschwärzt und ohne lange Zeichenketten, in denen eine zitierte Anfrage samt PIN
  stehen könnte. Bisher gab die Bibliothek aus, was sie daraus dekodiert hatte, und das war nicht lesbar
- Für die Anmeldesperre ändert sich nichts: Ein solcher Versuch zählt nicht als abgelehnte Anmeldung, weil der
  Node nicht weiß, ob die Bank die Anfrage überhaupt gesehen hat

### Intern

- `lib/answer.js` liest die Antworten der Bank mit und beschreibt sie. Dafür greift der Node in `fetch` ein,
  aber nur für den einen Aufruf, mit dem die Bibliothek eine Nachricht abschickt; fremde Anfragen laufen nie
  über den Eingriff. Er stützt sich auf Einzelheiten von lib-fints 1.6.0, die in `CLAUDE.md` stehen
- Die simulierte Bank antwortet mit echten `Response`-Objekten, nennt im Nachrichtenkopf die Länge der
  Nachricht und kann Antworten verändern (`alterAnswer`) oder durch etwas anderes ersetzen (`garbledAnswer` mit
  Content-Type und Umleitung)
- 146 Tests statt 126. Was die Bibliothek zum Hängen bringen kann, läuft in den Tests in einem eigenen Prozess
  mit Frist

## 0.2.1 – 2026-12-07

Hebt die Bibliothek lib-fints von 1.5.3 auf 1.6.0. Die neue Fassung der Bibliothek behebt Fehler, durch die
ein Umsatzabruf unvollständig bleiben konnte, ohne dass der Node davon erfuhr, und sie meldet Fehler auf
anderem Weg; darauf ist der Node umgestellt.

Als Testfassung 0.2.1-beta.1 lief dieser Stand am 07.12.2026 gegen eine echte VR-Bank: Umsätze, Kontostand
sowie Konten und TAN-Verfahren. 0.2.1 unterscheidet sich davon nur in Versionsnummer und Dokumentation. Was
unten zu Teillieferungen, zu MT940 und zu den Fehlerfällen steht, lief nur gegen die simulierte Bank, die
dafür Teillieferungen gelernt hat; ob die echte Bank Umsätze in Teilen geliefert hat, ist nicht bekannt.

**Wer von 0.2.0 kommt,** aktualisiert das Paket und startet Node-RED neu. Flows, Zugangsdaten und der
gespeicherte Stand bleiben; eine neue Erstanmeldung ist nicht nötig (gegen die simulierte Bank geprüft).

**Wer eine Bank mit dem Format MT940 abruft** und „nur neue Buchungen“ nutzt, bekommt nach dem Update einzelne
Buchungen einmal erneut, siehe unten.

### Umsatzabruf

- Teillieferungen: Verteilt die Bank die Umsätze auf mehrere Nachrichten (Rückmeldecode 3040), kamen mit
  lib-fints 1.5.3 nicht in jedem Fall alle an, und der Abruf endete trotzdem grün. Nach einer Freigabe oder TAN
  für den Auftrag selbst, etwa bei Umsätzen, die länger zurückliegen, holte die Bibliothek die weiteren Teile
  nicht ab. Lehnte die Bank die Nachfrage nach einem weiteren Teil ab, galt der Abruf als gelungen, mit dem
  Anfang als Ergebnis. Und die Nachfragen trugen am Ende der Nachricht eine falsche Nachrichtennummer; eine
  Bank, die das prüft, lehnt sie ab. Jetzt kommen alle Teile an, oder der Abruf endet mit einem Fehler: `BANK`
  mit den Rückmeldungen der Bank, oder `REQUEST`, wenn die Bank auch nach hundert Nachfragen noch weitere
  Teile ankündigt. Ob die bisherigen Läufe gegen die echte Bank Teillieferungen enthielten, ist nicht bekannt
- MT940: Lag der Buchungstag in einem späteren Monat als die Wertstellung, etwa Wertstellung am 31.03. und
  Buchung am 01.04. oder über den Jahreswechsel, setzte lib-fints 1.5.3 ihn ein Jahr zu früh an. Das ist
  behoben. Der Buchungstag geht in die `id` einer Buchung ein: Betroffene Buchungen bekommen damit eine andere
  `id` und kommen mit „nur neue Buchungen“ einmal erneut, soweit sie im abgerufenen Zeitraum liegen. Banken
  mit CAMT, also auch die Volks- und Raiffeisenbanken, betrifft das nicht
- Unlesbare Umsätze erkennt der Node jetzt an der Antwort der Bibliothek statt an einer Warnung, die sie auf
  die Konsole schrieb. Der Code (`REQUEST`) und der Aufbau der Meldung bleiben. Ohne die Debug-Option greift
  der Node damit gar nicht mehr in die Konsole von Node-RED ein

### Anmeldesperre

- Lehnt die Bank die PIN erst in der Nachfrage nach einem weiteren Teil ab, zählt das jetzt für die
  Anmeldesperre. Bisher blieb eine solche Ablehnung unbemerkt, weil der Abruf als gelungen galt
- Ein Abruf, dessen Umsätze sich nicht lesen lassen, setzt den Zähler der abgelehnten Anmeldungen nicht mehr
  zurück. Zurückgesetzt wird er nur von einem Abruf, der ganz gelingt, wie bei jedem anderen Fehler nach der
  Anmeldung auch
- Die neue Frist der Bibliothek für Anfragen (`HttpClient.timeoutMs`) benutzt der Node nicht. Sie bräche eine
  Anfrage ab, und eine Ablehnung in der verspäteten Antwort käme nicht mehr an. Es bleibt dabei, dass der
  nächste Abruf auf eine offene Anfrage wartet

### Log und Fehlermeldungen

- Eine Antwort, die keine FinTS-Nachricht ist, schreibt die Bibliothek nur noch mit der Debug-Option ins Log,
  und dann durch die Schwärzung des Nodes. Bisher stand sie immer dort, samt Kontodaten
- Bei einem HTTP-Fehler nennt die Meldung nur noch den Status, nicht mehr den Anfang der Antwort
- PIN und TAN lässt die Bibliothek in der Debug-Ausgabe jetzt selbst weg. Der Node schwärzt weiterhin, auch
  Benutzerkennung, Kunden-ID und Produkt-ID

### Tests

- Die simulierte Bank liefert Umsätze auf Wunsch in Teilen und prüft bei jeder Nachricht die fortlaufende
  Nummer in Kopf und Ende. Beides folgt dem, was lib-fints 1.6.0 umsetzt; an einer echten Bank beobachtet ist
  es nicht
- Neue Tests für Teillieferungen (ohne Freigabe, mit Freigabe der Anmeldung, mit Freigabe oder TAN für den
  Auftrag, Ablehnung eines weiteren Teils, Teillieferungen ohne Ende) und für Antworten, die keine
  FinTS-Nachricht sind. Mit lib-fints 1.5.3 schlagen die Tests für Teillieferungen fehl: Von drei Teilen kommt
  dort nur der erste an, ohne Fehlermeldung

## 0.2.0 – 2026-12-02

Erste veröffentlichte Fassung, als `@compeso/node-red-contrib-fints` auf npmjs.com. Die Vorabfassung
0.2.0-beta.3 lief am 01.12.2026 gegen eine echte VR-Bank: Konten und TAN-Verfahren, Umsätze, Kontostand und
„nur neue Buchungen“, mit Freigabe über VR SecureGo plus. Die Änderungen unten stammen aus der Vorbereitung der
Veröffentlichung und aus einer unabhängigen Durchsicht des Codes. Mit ihnen lief 0.2.0 am 02.12.2026 gegen
dieselbe Bank: Umstieg vom alten Paket ohne neue Erstanmeldung, Umsätze, Kontostand und „nur neue Buchungen“.
Was in einem gewöhnlichen Abruf nicht vorkommt, ist nur gegen die simulierte Bank gelaufen: die Anmeldesperre
nach einer abgelehnten Anmeldung, unlesbare Umsätze, eine beschädigte Liste der ausgegebenen Buchungen,
`msg.resetAuthBlock` und die erweiterte Schwärzung der Debug-Ausgabe.

**Wer von einer Vorabfassung kommt,** tauscht das Paket auf der Kommandozeile (siehe README, „Umstieg“) und
stellt `msg.reset` auf `msg.resetAuthBlock` um.

### Paket

- Das Paket heißt jetzt `@compeso/node-red-contrib-fints`. Die Node-Typen und der Ordner `fints` im
  Benutzerverzeichnis heißen wie bisher; Flows, Zugangsdaten und gespeicherter Stand bleiben erhalten, wenn das
  alte Paket `node-red-contrib-fints` auf der Kommandozeile gegen das neue getauscht wird
- Die Bibliothek lib-fints ist auf die Fassung 1.5.3 festgelegt, mit der die Tests laufen. Bisher hätte eine
  Installation jede neuere 1.x-Fassung genommen, ohne dass sie hier ausprobiert wäre. Für ihre eigenen
  Abhängigkeiten gilt das weiterhin
- Die Tests laufen in der CI mit allen versprochenen Fassungen: Node.js 18 bis 26, Node-RED 3.1 bis 5.0
- Der Beispiel-Flow ist nicht mehr auf eine bestimmte Bank vorbelegt. Bankleitzahl und FinTS-URL sind leer;
  wer ihn importiert, trägt die seiner eigenen Bank ein

### Anmeldesperre

- Sie wird mit `msg.resetAuthBlock = true` aufgehoben, nicht mehr mit `msg.reset = true`. `msg.reset` steuert
  in Node-RED schon die Nodes Delay, Trigger und Join; eine Nachricht aus einem anderen Zweig des Flows hätte
  die Sperre sonst unbeabsichtigt aufheben können. Eine Nachricht mit `msg.reset` ist jetzt ein Auslöser wie
  jeder andere
- Der Zähler der abgelehnten Anmeldungen bleibt, wenn im Bankzugang Bankleitzahl, FinTS-URL oder
  Benutzerkennung geändert werden. Bisher begann er dann bei null: Nach zwei Ablehnungen genügte ein
  Schrägstrich hinter der URL, und die Bank bekam mit derselben falschen PIN einen dritten Versuch
- Eine Ablehnung zählt vom Stand beim Absenden weiter, auch wenn die Sperre aufgehoben wird, während die
  Anmeldung noch unterwegs ist. Bisher war danach eine Ablehnung vergessen, und der nächste Deploy erlaubte
  einen Versuch zu viel
- Ein abgelegter Stand, der gültiges JSON ist, aber nicht der Stand dieses Nodes, ist wie eine beschädigte
  Datei ein Fehler (`STORAGE`) und kein Neuanfang

### Abruf und Ausgabe

- Umsätze, die sich nicht lesen lassen, sind ein Fehler (`REQUEST`) und keine leere Liste mehr. Die Bibliothek
  lib-fints meldet einen solchen Lesefehler nur als Warnung auf der Konsole und liefert dann keine Buchungen,
  als gäbe es keine; dafür genügt ein Bericht der Bank ohne Saldo. Bisher endete der Abruf dann grün mit
  „0 Buchungen“. Jetzt meldet der Node den Fehler mit dem Grund aus der Bibliothek, gibt für das Konto nichts
  aus und merkt sich nichts als ausgegeben. Bei mehreren Konten endet der Abruf an dieser Stelle
- Eine beschädigte Liste der bereits ausgegebenen Buchungen ist ein Fehler (`STORAGE`), und zwar bevor die
  Bank gefragt wird. Bisher galt sie als leer: Mit „nur neue Buchungen“ kamen dann alle Buchungen des
  Zeitraums noch einmal, mit „beim ersten Abruf nur merken“ wurden die seit dem letzten Abruf verschluckt
- Debug-Ausgabe: Neben PIN und TAN werden auch Benutzerkennung, Kunden-ID und Produkt-ID geschwärzt, damit
  ein weitergegebenes Log sie nicht verrät. Ersetzt anderer Code die Konsole, während der Node sie filtert,
  steht eine Warnung im Log, und der Node nimmt beim Zurücksetzen nichts Fremdes mehr mit
- Kleinigkeiten: Bei einem HTTP-Fehler ist die Fehlermeldung gekürzt, statt die ganze Antwort eines Proxys zu
  enthalten. Das Feld *Freigabe* im Bankzugang verlangt mindestens 10 Sekunden, wie die Laufzeit es immer
  schon tat. Ergebnisnachrichten tragen kein `msg.fintsError` eines früheren Fehlers mehr, wenn ein Catch-Node
  den Abruf wiederholt
- Die README nennt jetzt, was bisher fehlte: dass das Benutzerverzeichnis dauerhaft sein muss, was bei einem
  Fehler mit mehreren Konten geschieht, wofür die Frist von 60 Sekunden gilt und dass auch eine Störungsmeldung
  der Bank bei der Anmeldung für die Anmeldesperre zählt

## 0.2.0-beta.3 – 2026-11-29

Zwei Fehler, die beim Bau des Schwesterprojekts node-red-contrib-ebics aufgefallen sind. Beide konnten die
Anmeldesperre aushebeln.

- Deaktivieren löscht nichts mehr. Node-RED meldet einem Node beim Deaktivieren dasselbe wie beim Löschen;
  bisher verschwand damit die Liste der bereits ausgegebenen Buchungen eines FinTS-Nodes (auch wenn nur sein
  Tab deaktiviert wurde) und der Stand eines Bankzugangs samt Zähler der Anmeldesperre und
  Kundensystem-ID. Nach dem Wiedereinschalten galten alle Buchungen wieder als neu, und die Sperre war
  aufgehoben. Jetzt werden die Dateien nur noch gelöscht, wenn der Node wirklich gelöscht wurde
- Eine beschädigte Datei mit dem Stand des Bankzugangs ist ein Fehler (`STORAGE`) und kein Neuanfang mehr.
  Bisher galt sie als „nicht vorhanden“; der Zähler der Anmeldesperre begann dann stillschweigend bei null.
  Die README beschreibt unter *Fehlersuche*, was zu tun ist
- Die Dateien im Ordner `fints` werden vor dem Umbenennen auf die Platte gezwungen (fsync), damit ein
  Stromausfall keine halbe Datei hinterlässt; scheitert das Schreiben, bleibt keine temporäre Datei liegen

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
