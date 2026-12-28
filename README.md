# @compeso/node-red-contrib-fints

Holt Umsätze, Kontostände und die Kontenliste Ihrer Bankkonten in Node-RED: direkt von der Bank über FinTS 3.0
(früher HBCI) mit PIN/TAN, ohne Dienstleister dazwischen. Freigaben in der Banking-App (VR SecureGo plus, pushTAN
der Sparkassen) werden unterstützt, ebenso die Eingabe einer TAN. Die Nodes lesen nur; Überweisungen sind nicht
möglich.

> **In English:** Node-RED nodes that fetch account transactions, balances and the account list from German banks
> via FinTS 3.0 (formerly HBCI) with PIN/TAN, including approval in the banking app. Read-only: no transfers. You
> need a free FinTS product registration ID (see [Voraussetzungen](#voraussetzungen)). The editor texts, help and
> documentation are in German.

Erprobt mit einer VR-Bank (Atruvia), der HypoVereinsbank und einer Sparkasse; was genau gelaufen ist, steht unter
[Grenzen](#grenzen). Was sich von Fassung zu Fassung ändert, steht im
[CHANGELOG](https://github.com/Harpau/node-red-contrib-fints/blob/main/CHANGELOG.md). Die FinTS-Kommunikation
übernimmt die Bibliothek [lib-fints](https://www.npmjs.com/package/lib-fints).

> **Stand 0.3.0:** Ruft mehrere Konten in einer einzigen Anmeldung ab. Verlangt die Bank für jede Anmeldung eine
> Freigabe oder TAN, genügt damit eine je Abruf statt einer je Konto. Die Testfassung 0.3.0-beta.2 mit demselben Code
> lief vorher gegen alle drei Banken ohne Beanstandung. Bei der HypoVereinsbank kostet der Umstieg voraussichtlich
> einmal eine TAN, siehe [Freigaben und Abrufhäufigkeit](#freigaben-und-abrufhäufigkeit).

## Voraussetzungen

- Node-RED ab 3.1 und Node.js ab 18. Die Tests laufen bei jeder Änderung in diesen Kombinationen: Node-RED 3.1
  und 4.1 mit Node.js 18, Node-RED 4.1 mit Node.js 20 und 22, Node-RED 5.0 mit Node.js 22, 24 und 26.
  Ausprobiert unter Linux und macOS, unter Windows nicht. Node.js 18 und 20 erhalten keine Sicherheitsupdates
  mehr; für die Verbindung zu einer Bank ist eine gepflegte Fassung die bessere Wahl.
- eine **FinTS-Produkt-ID**. Die Deutsche Kreditwirtschaft vergibt sie kostenlos:
  <https://www.fints.org/de/hersteller/produktregistrierung>
- ein Online-Banking-Zugang, den die Bank für FinTS freigeschaltet hat
- ein dauerhaftes Benutzerverzeichnis von Node-RED. Dort liegen der Zähler der Anmeldesperre, die Kennung, an
  der die Bank die Installation wiedererkennt, und die Liste der ausgegebenen Buchungen. In einem Container
  gehört es deshalb auf ein Volume; sonst beginnt nach jedem Neustart alles von vorn.

## Installation

In Node-RED unter *Palette verwalten → Installieren* nach `@compeso/node-red-contrib-fints` suchen und
installieren. Oder auf der Kommandozeile im Benutzerverzeichnis von Node-RED:

```
cd ~/.node-red
npm install @compeso/node-red-contrib-fints
```

und Node-RED neu starten. Die Nodes stehen danach in der Palette unter *Banking*.

Jede Fassung liegt außerdem als Datei `compeso-node-red-contrib-fints-<Version>.tgz` unter
[Releases](https://github.com/Harpau/node-red-contrib-fints/releases), etwa um eine bestimmte Fassung über den
Upload der Palette zu installieren (Upload-Symbol neben dem Suchfeld). Auch dann lädt npm die Bibliothek
lib-fints aus dem Internet nach.

Wer eine neuere Fassung über eine vorhandene installiert, muss Node-RED danach neu starten.

### Umstieg von `node-red-contrib-fints`

Die Vorabfassungen bis 0.2.0-beta.3 hießen `node-red-contrib-fints`. Die Node-Typen und der Ordner `fints` im
Benutzerverzeichnis heißen weiter wie bisher. Flows, Zugangsdaten, die Liste der ausgegebenen Buchungen und der
Stand des Bankzugangs samt Anmeldesperre bleiben deshalb erhalten, wenn das Paket auf der Kommandozeile
getauscht wird:

1. Node-RED stoppen.
2. Im Benutzerverzeichnis von Node-RED (meist `~/.node-red`):

   ```
   npm uninstall node-red-contrib-fints
   npm install @compeso/node-red-contrib-fints
   ```

3. Node-RED starten. Beim ersten Start steht einmal `Missing node modules` mit dem Namen des alten Pakets im
   Log; das ist nur der Hinweis, dass es nicht mehr da ist.

In der Palette gelingt der Tausch nicht. Sie entfernt kein Paket, dessen Nodes in einem Flow stehen, und das
neue Paket lässt sich neben dem alten zwar installieren, meldet dann aber `already registered`. Wer es so
installiert hat, entfernt das alte Paket wie in Schritt 1 bis 3, nur ohne die zweite Zeile. Die FinTS-Nodes
vorher aus den Flows zu löschen ist kein Ausweg: Damit gehen ihre Zugangsdaten und ihre Dateien im Ordner
`fints` verloren.

Mit dem Umstieg auf 0.2.0 ändert sich eine Nachrichteneigenschaft: Die Anmeldesperre hebt jetzt
`msg.resetAuthBlock = true` auf, nicht mehr `msg.reset = true`.

## Einrichtung

1. Einen Node **FinTS** in den Flow ziehen und unter *Bank* einen neuen Bankzugang anlegen:

   | Feld | Wert |
   | --- | --- |
   | Bankleitzahl | achtstellige BLZ der Bank |
   | FinTS-URL | Adresse des FinTS-Servers der Bank |
   | Produkt-ID | die Registrierungsnummer von fints.org |
   | Benutzerkennung | Anmeldename des Online-Bankings (bei VR-Banken VR-NetKey oder Alias) |
   | PIN | PIN des Online-Bankings |

   Die übrigen Felder bleiben in der Regel leer. Ausnahme ist das Feld *TAN-Medium*: Verlangt die Bank für das
   TAN-Verfahren die Bezeichnung des Geräts oder der Karte, mit der freigegeben wird (so die Sparkassen),
   gehört sie dorthin. Fehlt sie, meldet der Node das mit dem Fehler `CONFIG`, bevor er sich mit dem
   TAN-Verfahren anmeldet: Eine Anmeldung mit unbekannter Bezeichnung lehnt die Bank ab.

   Gibt es schon einen Bankzugang, ist die Produkt-ID im neuen vorbelegt: Sie gehört zur Registrierung, nicht
   zur Bank.

   Statt eines Werts nimmt jedes Textfeld den Namen einer Umgebungsvariablen an, auch die PIN; siehe
   [Zugangsdaten aus Umgebungsvariablen](#zugangsdaten-aus-umgebungsvariablen).

2. Beim ersten Mal den Abruf **Konten und TAN-Verfahren** wählen, einen Inject-Node davor und Debug-Nodes an
   beide Ausgänge hängen, deployen und auslösen. Die Bank verlangt jetzt eine Freigabe in der App oder, je
   nach TAN-Verfahren, eine TAN (siehe [TAN eingeben](#tan-eingeben)). Danach
   zeigt der Debug-Node die Konten. Später fragt dieser Abruf die Bank nicht mehr, sondern zeigt den
   gespeicherten Stand; mit `msg.resync = true` holt er ihn neu.

   Endet dieser erste Abruf mit `CONFIG`, weil die Bank mehrere TAN-Verfahren erlaubt oder das Verfahren die
   Bezeichnung eines TAN-Mediums verlangt, den Bankzugang noch einmal öffnen: Was die Bank erlaubt, steht
   jetzt dort zur Auswahl (siehe [Auswahl im Bankzugang](#auswahl-im-bankzugang)). Wählen oder eintragen,
   deployen, erneut auslösen.

3. Den Abruf auf **Umsätze** umstellen. Zwei fertige Beispiele liegen unter *Import → Beispiele →
   @compeso/node-red-contrib-fints*: *Konten und Umsaetze abrufen* und, für Banken mit TAN-Eingabe, *TAN
   eingeben*.

### Auswahl im Bankzugang

Ab 0.2.3. Der Dialog des Bankzugangs hilft an zwei Stellen, ohne dass er sich je selbst bei der Bank anmeldet.

**Produkt-ID.** Ist das Feld leer und tragen alle anderen Bankzugänge dieselbe Produkt-ID, ist sie vorbelegt,
und darunter steht, woher sie stammt. Tragen die anderen verschiedene, stehen sie neben dem Feld zur Auswahl
(*übernehmen aus …*). Das Feld bleibt frei überschreibbar.

**TAN-Verfahren und TAN-Medium.** Welche TAN-Verfahren die Bank dem Zugang erlaubt, erfährt der Node bei der
ersten Anmeldung. Er legt es sofort ab, auch wenn der Abruf danach mit `CONFIG` endet. Beim nächsten Öffnen
des Bankzugangs gilt dann:

- Unter *TAN-Verfahren* stehen die erlaubten Verfahren zur Auswahl, mit Nummer, Name und der Angabe, ob in der
  App freigegeben oder eine TAN eingegeben wird. *Nicht festlegen* nennt das Verfahren, das der Node von sich
  aus nimmt, oder sagt, dass keines eindeutig ist.
- Darunter steht, von wann die Angaben der Bank sind, ob die Erstanmeldung abgeschlossen ist und ob das
  gewählte Verfahren die Bezeichnung eines TAN-Mediums verlangt, freistellt oder nicht zulässt.
- Unter *TAN-Medium* stehen die Bezeichnungen zur Auswahl, die die Bank nennt. Das tut sie erst nach einer
  gelungenen Anmeldung mit dem Verfahren. Verlangt das Verfahren die Bezeichnung, ist sie beim ersten Mal
  deshalb von Hand einzutragen, genau so, wie die Bank sie führt (bei Sparkassen mit pushTAN in der Regel
  `Alle Geräte`).
- *andere Nummer …* und *andere Bezeichnung …* geben das Feld zur freien Eingabe frei.

Vor dem ersten Abruf ist die Auswahl leer, und ein Hinweis sagt das: Der Bankzugang muss deployt und ein Abruf
gelaufen sein, am besten *Konten und TAN-Verfahren*. Die Auswahl gilt der Bank, für die deployt wurde. Wer
Bankleitzahl, FinTS-URL oder Benutzerkennung ändert, bekommt sie mit dem nächsten Abruf neu; `msg.resync = true`
verwirft sie mit den übrigen Bankdaten.

### Zugangsdaten aus Umgebungsvariablen

In jedem Textfeld des Bankzugangs kann statt des Werts der Name einer Umgebungsvariablen stehen, zum Beispiel
`${FINTS_PIN}` als PIN. Node-RED setzt den Wert beim Start ein; das kann es für jeden Node. So müssen die
Zugangsdaten nicht in Node-RED gespeichert sein, etwa in einem Container:

```
docker run -e FINTS_USER=… -e FINTS_PIN=… … nodered/node-red
```

Gibt es die Variable nicht, bliebe der Text `${FINTS_PIN}` stehen und ginge als PIN an die Bank. Seit 0.2.5 endet
der Abruf stattdessen mit `CONFIG`, ohne dass sich der Node anmeldet.

### Volks- und Raiffeisenbanken (Atruvia)

| | |
| --- | --- |
| FinTS-URL | `https://fints2.atruvia.de/cgi-bin/hbciservlet` für Banken des früheren Rechenzentrums Fiducia (Süddeutschland), `https://fints1.atruvia.de/cgi-bin/hbciservlet` für das frühere Rechenzentrum GAD. Welche gilt, sagt die Bank. |
| Benutzerkennung | VR-NetKey oder Alias |
| TAN-Verfahren | 946 „SecureGo plus (Direktfreigabe)“. Der Node wählt es selbst, wenn die Bank nur dieses anbietet. |
| Umsatzformat | CAMT (camt.052); das ältere MT940 bieten diese Banken nicht mehr für alle Konten an. Der Node nimmt, was die Bank anbietet. |

### HypoVereinsbank

Ab 0.2.2; frühere Fassungen scheitern dort an der Erstanmeldung.

| | |
| --- | --- |
| FinTS-URL | `https://hbci-01.hypovereinsbank.de/bank/hbci` |
| Bankleitzahl | 70020270. Mit ihr ist der Abruf erprobt; nach Berichten zu anderen FinTS-Programmen nimmt die Bank die Bankleitzahl einer Filiale nicht an. |
| Benutzerkennung | die Kennung fürs Online-Banking; die Bank nennt sie in ihren Bankparametern „Onlinenummer“ |
| TAN-Verfahren | 904 „appTAN-Verfahren“ mit TAN-Eingabe: Die Bank schickt die TAN in ihre App, der Node erwartet sie als `msg.tan`. Verlangt wurde sie bei der Erstanmeldung; *Kontostand* und *Umsätze* liefen danach ohne. Wie lange das so bleibt, ist nicht bekannt. |
| TAN übergeben | Die TAN muss den wartenden Node erreichen, ohne dass dazwischen vollständig deployt wird. Wie das geht, steht unter [TAN eingeben](#tan-eingeben); das Beispiel *TAN eingeben* bringt ein Formular dafür mit. |
| Umsatzformat | CAMT (camt.052), bis zu 370 Tage zurück |
| Konten | Ein Depot erscheint in der Kontenliste, bietet über FinTS aber weder Umsätze noch Kontostand; bei „alle Konten“ lässt der Node es aus. |

### Sparkassen

Ab 0.2.2; frühere Fassungen scheitern dort an der Anmeldung. Erprobt an einer bayerischen Sparkasse am
10.12.2026: Erstanmeldung (*Konten und TAN-Verfahren*), *Kontostand* und *Umsätze*.

| | |
| --- | --- |
| FinTS-URL | nennt die Sparkasse; die Server betreibt die Finanz Informatik. Erprobt ist `https://banking-by2.s-fints-pt-by.de/fints30`. |
| TAN-Verfahren | 923 „pushTAN 2.0“ mit Freigabe in der S-pushTAN-App. Der Node wählt es selbst, wenn die Bank dem Zugang nur dieses erlaubt. Die Bank lässt die Freigabe bis zu 180-mal im Sekundentakt abfragen; länger als etwa drei Minuten wartet der Node deshalb nicht, auch wenn im Bankzugang mehr eingestellt ist. |
| TAN-Medium | Pflichtangabe: `Alle Geräte`. So führt es die Bank auch in ihrer Liste der TAN-Medien. Ohne Eintrag meldet der Node `CONFIG`; der Dialog des Bankzugangs zeigt danach, dass das Verfahren die Angabe verlangt, und nach der Erstanmeldung steht die Bezeichnung dort zur Auswahl. Bis 0.2.1 schickte er stattdessen den Namen `default`, den die Bibliothek lib-fints erfindet, wenn keine Bezeichnung gewählt ist, und die Bank lehnte die Anmeldung ab: 9955 „Die Gerätebezeichnung ist unbekannt“. |
| Freigabe | Bei der Erstanmeldung. Danach meldete die Bank, das Gerät sei als vertrauenswürdig gespeichert; *Kontostand* und *Umsätze* liefen ohne weitere Freigabe. Wie lange das so bleibt, ist nicht bekannt. |
| Umsatzformat | CAMT (camt.052), bis zu 450 Tage zurück. Die Bank bietet zwei Fassungen des Formats an; der Node liest beide. |
| Konten | Ein Depot erscheint in der Kontenliste ohne IBAN. Ansprechen lässt es sich mit seiner Kontonummer; Umsätze bietet die Bank dafür über FinTS nicht an. |
| Nach einer Ablehnung | Der Node sperrt weitere Anmeldungen (siehe [Schutz vor einer Zugangssperre](#schutz-vor-einer-zugangssperre)). Nach einer einzelnen Ablehnung hebt ein Deploy des geänderten Bankzugangs oder ein Neustart von Node-RED die Sperre auf, nach zweien in Folge nur `msg.resetAuthBlock = true`. |
| Anzeige bei der Bank | Im Online-Banking der Sparkasse steht der Node unter „Dienste und Anwendungen“ mit dem Namen des registrierten FinTS-Produkts und dem Kontozugriff „Komplettzugriff“. Siehe [Sicherheit](#sicherheit-und-gespeicherte-daten). |

## Der Node „FinTS“

### Einstellungen

- **Abruf:** Umsätze, Kontostand oder Konten und TAN-Verfahren
- **Konto:** IBAN oder Kontonummer. Leer bedeutet: alle Konten des Zugangs, die den Abruf erlauben.
- **Zeitraum:** die letzten *n* Tage (Vorgabe 30)
- **Nur Buchungen ausgeben, die noch nicht ausgegeben wurden:** Der Node merkt sich jede ausgegebene Buchung
  in einer Datei, 800 Tage lang ab dem Buchungstag und länger, solange der Abruf so weit zurückreicht. Sinnvoll
  für Benachrichtigungen oder das Fortschreiben einer Datenbank. Mit der Zusatzoption gibt der allererste Abruf
  nichts aus, sondern merkt sich nur den Bestand. Wird der Zeitraum später vergrößert, zählen die Buchungen vor
  dem bisher frühesten Tag ebenfalls zum Bestand; ohne die Zusatzoption gibt der Node sie aus. Lässt sich die
  Datei nicht lesen, ruft der Node nichts ab, statt von vorn zu beginnen.
- **Ausgabe:** eine Nachricht je Konto mit einer Liste der Buchungen oder eine Nachricht je Buchung

### Eingang

Jede Nachricht löst einen Abruf aus. Läuft noch einer, wird sie mit einer Warnung verworfen. Optional:

| Eigenschaft | Bedeutung |
| --- | --- |
| `msg.account` | IBAN oder Kontonummer (Text oder Zahl), oder ein Konto, wie der Node es selbst ausgibt (`msg.account`, ein Eintrag der Kontenliste); überschreibt das Konto aus den Einstellungen. Nennt die Angabe kein Konto, endet der Abruf mit `CONFIG`. |
| `msg.from`, `msg.to` | erster und letzter Tag des Umsatzabrufs; überschreibt den Zeitraum. Möglich sind `"2026-01-31"`, `"31.01.2026"`, ein ISO-Zeitpunkt wie `"2026-01-31T08:00:00Z"`, ein Date und ein Zeitstempel in Millisekunden; Zeitpunkte gelten in der Zeitzone des Servers. Alles andere endet mit `CONFIG`. |
| `msg.resync = true` | gespeicherte Bankdaten verwerfen und neu anmelden (nach neuem Konto oder geändertem TAN-Verfahren). Solange die Anmeldesperre greift, bleibt alles unverändert. |
| `msg.resetAuthBlock = true` | Anmeldesperre aufheben, siehe [Schutz vor einer Zugangssperre](#schutz-vor-einer-zugangssperre). Löst selbst keinen Abruf aus. Der Name ist mit Absicht kein allgemeiner: `msg.reset` steuert in Node-RED schon die Nodes Delay, Trigger und Join und hat hier keine besondere Bedeutung. |
| `msg.tan` | TAN als Antwort auf eine TAN-Anforderung, als Text; bei App-Freigabe nicht nötig. Eine Nachricht mit `msg.tan` löst nie einen Abruf aus, auch nicht mit einer leeren TAN. |

Wer die Ausgabe eines FinTS-Nodes in einen zweiten leitet, gibt ihm damit auch das Konto vor: `msg.account` ist dann
das Konto des ersten. Gehört der zweite zu einer anderen Bank, `msg.account` dazwischen löschen (Change-Node).

### Ausgang 1: Ergebnis

Beim Umsatzabruf je Konto eine Nachricht; bei mehreren Konten kommen sie, sobald der ganze Abruf beendet ist:

```json
{
  "topic": "DE02700934000000123456",
  "payload": [
    {
      "id": "ce131549c27e08a01abea35032688236",
      "iban": "DE02700934000000123456",
      "accountNumber": "123456",
      "bookingDate": "2026-11-03",
      "valueDate": "2026-11-03",
      "amount": -12.5,
      "currency": "EUR",
      "name": "Bäckerei Müller",
      "counterpartAccount": "DE12500105170648489890",
      "purpose": "Brötchen & Kuchen",
      "bookingText": "Basislastschrift",
      "mandateReference": "M-77",
      "bankReference": "R-1002"
    }
  ],
  "count": 1,
  "account": { "iban": "DE02700934000000123456", "bic": "GENODEF1ISV", "holder": "ERIKA MUSTERMANN", "type": "CheckingAccount", "currency": "EUR" },
  "balance": { "amount": 1675.01, "currency": "EUR", "date": "2026-11-18" },
  "range": { "from": "2026-11-01" }
}
```

- `amount` ist bei Abbuchungen negativ.
- Felder ohne Inhalt fehlen. Je nach Bank und Buchung kommen `counterpartBank`, `endToEndReference`,
  `creditorId`, `customerReference`, `transactionCode`, `primeNotesNumber` und `additionalInformation`
  (Zusatztext der Bank, sofern er vom Buchungstext abweicht) hinzu.
- FinTS kennt keine eindeutige Buchungsnummer. Die `id` wird aus den Feldern der Buchung berechnet und ist bei
  jedem Abruf dieselbe; zwei völlig gleiche Buchungen am selben Tag erhalten `-2`, `-3` … als Anhang.
- `balance` ist der Schlusssaldo des jüngsten Auszugs, sofern die Bank ihn mitliefert.
- `count` ist die Zahl der Buchungen in der Liste; bei einer Nachricht je Buchung fehlt es.
- `range` ist der abgerufene Zeitraum. `msg.from` und `msg.to` der Eingangsnachricht gibt der Node beim
  Umsatzabruf nicht weiter: Ein Mail-Node dahinter nähme sie als Absender und Empfänger.
- Vorgemerkte Umsätze sind nicht enthalten, nur gebuchte.

Beim Abruf *Kontostand* ist `payload` ein Objekt wie `{ "iban": "…", "amount": 1675.01, "currency": "EUR", "date": "2026-11-18" }`.
Sofern die Bank sie nennt, kommen hinzu: `pending` (Saldo der vorgemerkten Umsätze), `creditLimit` (Kreditlinie)
und `available` (verfügbarer Betrag).

Beim Abruf *Konten* ist `payload` die Liste der Konten. Jedes Konto ist aufgebaut wie `msg.account` bei den anderen
Abrufen; was die Bank nicht nennt, fehlt:

| Feld | Bedeutung |
| --- | --- |
| `key` | womit sich das Konto als `msg.account` ansprechen lässt: die IBAN, ohne IBAN die Kontonummer (mit Unterkonto als `Nummer/Unterkonto`) |
| `iban`, `bic`, `blz`, `accountNumber`, `subAccountId` | IBAN, BIC, Bankleitzahl, Kontonummer und Unterkontomerkmal |
| `holder`, `product`, `type`, `currency` | Inhaber, Bezeichnung des Kontos, Kontoart (etwa `CheckingAccount`) und Währung |
| `canStatements`, `canBalance` | ob die Bank für das Konto Umsätze und Kontostand anbietet |

`msg.tanMethods` nennt dann die TAN-Verfahren mit ihren Nummern und unter `tanMedia` die Bezeichnungen der
TAN-Medien, soweit die Bank sie nach der Anmeldung nennt.
`msg.bank` enthält Name, Bankleitzahl und die FinTS-Adresse, an die die Anfragen gehen (`url`): die FinTS-URL aus
dem Bankzugang, auch wenn die Bank in ihren Bankparametern eine andere nennt. `msg.bank.hasSystemId`
sagt, ob die Bank dieser Installation eine Kundensystem-ID zugeteilt hat; an ihr erkennt sie sie wieder.

### Ausgang 2: Status und Freigabe-Anforderungen

`msg.payload.state` ist einer dieser Werte:

| Wert | Bedeutung |
| --- | --- |
| `synchronizing` | erste Anmeldung bei der Bank läuft |
| `approval-required` | bitte in der Banking-App freigeben; `payload.challenge` enthält den Text der Bank, `payload.step` den Anlass: `login` für die Anmeldung, `order` für den Auftrag selbst. `payload.bankAnswers` nennt die Rückmeldungen der Bank mit Code und Text, `payload.tanMethod` und `payload.tanMedia` das Verfahren und das Gerät, `payload.timeoutSeconds`, wie lange der Node höchstens wartet. |
| `tan-required` | die Bank erwartet eine TAN in `msg.tan` (nur bei Verfahren ohne App-Freigabe); die übrigen Angaben wie oben. Bei Verfahren mit Lesegerät stehen die Rohdaten in `payload.hhduc` (Flickercode) oder `payload.photo` (Bild). |
| `approved` | freigegeben; bei einem Abruf von Umsätzen oder Kontostand kommt es, sobald das nächste Konto abgerufen ist |
| `done` | Abruf beendet; `payload.accounts` nennt beim Umsatzabruf je Konto die Zahl der abgerufenen (`fetched`) und ausgegebenen Buchungen (`sent`), beim Kontostand die Salden und beim Abruf *Konten* die Zahl der Konten |

`approval-required` lässt sich an einen Benachrichtigungs-Node hängen (Telegram, Pushover, E-Mail), damit die
Freigabe nicht unbemerkt bleibt.

### TAN eingeben

Verlangt die Bank eine TAN statt einer Freigabe in der App, meldet der zweite Ausgang `tan-required`, und unter
dem Node steht „TAN nötig“. Der Node wartet dann darauf, dass eine Nachricht mit `msg.tan` bei ihm ankommt, so
lange, wie im Bankzugang unter *Freigabe* eingestellt ist. Danach endet der Abruf mit `TAN_TIMEOUT`.

- Die TAN muss den Node erreichen, der sie angefordert hat, und zwar während er wartet. Ein vollständiger
  Deploy in dieser Zeit bricht das Warten ab, ebenso jeder Deploy, der den FinTS-Node oder seinen Bankzugang
  ändert.
- Die TAN gehört als Text in `msg.tan`. Als Zahl verliert sie führende Nullen: Aus `012345` würde `12345`, und die
  Bank zählte einen Fehlversuch. Eine Zahl mit weniger als sechs Stellen, eine leere TAN und alles, was weder Text
  noch Zahl ist, schickt der Node deshalb nicht ab; er warnt und wartet weiter.
- **Mit Formular:** Das Beispiel *TAN eingeben* (*Import → Beispiele → @compeso/node-red-contrib-fints*)
  stellt unter `/fints-tan` ein kleines Formular bereit, etwa `http://localhost:1880/fints-tan`. Was dort
  eingetragen wird, gibt ein Function-Node als `msg.tan` an den FinTS-Node. Deployt wird dabei nichts.
- **Mit einem Inject-Node:** Ein Inject-Node, der `msg.tan` setzt, geht auch, wenn der Editor nur geänderte
  Nodes neu startet (Deploy-Art „Modified Nodes“ im Menü neben dem Deploy-Knopf): TAN eintragen, deployen,
  auslösen. Mit der Vorgabe „Full“ und mit „Modified Flows“ startet der wartende Node neu, und die TAN kommt
  zu spät.
- Hängen mehrere FinTS-Nodes an demselben Eingang für die TAN, schreibt jeder, der gerade nicht wartet, eine
  Warnung ins Log. An die Bank geht dabei nichts.
- Wer das Formular erreicht, kann eine TAN übergeben, und eine falsche TAN zählt bei der Bank als Fehlversuch.
  Ist Node-RED aus dem Netz erreichbar, das Formular mit `httpNodeAuth` in `settings.js` schützen oder nach der
  Einrichtung wieder entfernen. Ein Passwort allein hält nicht alles ab: Eine fremde Webseite, die im selben
  Browser offen ist, könnte das Formular absenden, während der Node auf die TAN wartet. Nach der Einrichtung ist
  es deshalb am besten entfernt oder deaktiviert.
- Die TAN steht in keiner Ausgangsnachricht und in keinem Status des Nodes.

### Fehler

Fehler meldet der Node an Catch-Nodes. Werden mehrere Konten abgerufen, endet der Abruf beim ersten Fehler:
Die Konten davor gibt der Node noch aus, die danach fehlen. `msg.fintsError.code` nennt die Art:

| Code | Bedeutung |
| --- | --- |
| `CONFIG` | Angaben im Bankzugang oder in der Nachricht (etwa `msg.from`) fehlen, sind ungültig oder passen nicht zur Bank |
| `BANK` | die Bank hat abgelehnt; `msg.fintsError.bankAnswers` enthält alle Rückmeldungen mit Code und Text |
| `AUTH_BLOCKED` | Anmeldesperre des Nodes, siehe unten |
| `APPROVAL_TIMEOUT` | nicht rechtzeitig in der App freigegeben |
| `TAN_TIMEOUT` | die TAN kam nicht rechtzeitig per `msg.tan` |
| `REQUEST` | Bank nicht erreichbar oder Antwort nicht verständlich; auch Umsätze, die sich nicht lesen lassen. Kam statt einer lesbaren FinTS-Nachricht etwas anderes an, sagt die Meldung, was es war; siehe [Fehlersuche](#fehlersuche) |
| `TIMEOUT` | Die Bank hat nicht innerhalb von 60 Sekunden geantwortet. Die Frist gilt für ein Konto mit allen Teillieferungen, beim ersten Konto samt Anmeldung, und beginnt mit jedem fertigen Konto von vorn. Einstellen lässt sie sich nicht; bei sehr langen Zeiträumen kann sie zu knapp sein, dann den Zeitraum teilen. Konten, die noch ausstehen, ruft der Node nach einer Zeitüberschreitung nicht mehr ab. Solange eine Anfrage unbeantwortet ist, beginnt keine neue; der nächste Abruf wartet darauf und meldet notfalls denselben Code. Node.js gibt eine Anfrage ohne Antwort nach fünf Minuten auf. |
| `ACCOUNT` | Konto unbekannt oder für den Abruf nicht freigeschaltet |
| `STORAGE` | der Stand des Bankzugangs lässt sich im Benutzerverzeichnis nicht lesen oder speichern, oder die Liste der bereits ausgegebenen Buchungen lässt sich nicht lesen; dann meldet sich der Node nicht bei der Bank an, siehe unten |
| `ERROR` | jeder andere Fehler, etwa vom Dateisystem; die Meldung nennt die Ursache |

## Freigaben und Abrufhäufigkeit

- Die erste Anmeldung braucht eine Freigabe in der App. Der Node wartet darauf so lange, wie im Bankzugang
  unter *Freigabe* eingestellt ist (Vorgabe 300 s).
- Wie oft die Bank danach eine Freigabe verlangt, entscheidet sie selbst. Viele verzichten für 90 oder 180
  Tage darauf, manche verlangen sie bei jeder Anmeldung. Von den drei erprobten Banken verlangte die VR-Bank sie
  Anfang Dezember 2026 jedes Mal, Ende Dezember nicht mehr. HypoVereinsbank und Sparkasse verlangten sie nur bei der
  Erstanmeldung, die HypoVereinsbank außerdem bei einer neuen Produktversion (siehe unten). Der Node meldet sich für
  jeden Abruf neu an; bei einer Bank, die jede Anmeldung freigeben lässt, ist also jeder Abruf einmal freizugeben,
  gleich für wie viele Konten.
  Ein zeitgesteuerter Abruf ohne Zutun ist dann nicht möglich. Ob die Bank die Ausnahme für den FinTS-Zugang
  einrichten kann, weiß nur sie.
- Die HypoVereinsbank verzichtet auf die TAN nur bei einer Programmversion, die sie schon kennt. Der Node nennt der
  Bank deshalb seit 0.3.0 immer die Produktversion `1.0.0`, gleich welche Fassung des Pakets installiert ist. Wer von
  einer früheren Fassung kommt, wird dort voraussichtlich einmal nach einer TAN gefragt. Ein zeitgesteuerter Abruf
  bleibt so lange stehen; den ersten nach dem Update deshalb von Hand auslösen.
- Mehrere Konten ruft der Node seit 0.3.0 in einer Anmeldung ab, einen Auftrag nach dem anderen. Das gilt je
  FinTS-Node und Auslöser: Zwei Nodes, oder ein Node für Umsätze und einer für Kontostände, melden sich weiter
  jeder für sich an.
- Am zweiten Ausgang zeigt `payload.step`, wofür die Freigabe verlangt wird: `login` für die Anmeldung,
  `order` für den Auftrag. Die App der Bank nennt den Anlass nicht immer; bei VR-Banken steht dort für eine
  Anmeldung „Kundenauthentifizierung 2FA“.
- Umsätze, die länger zurückliegen (meist mehr als 90 Tage), geben Banken nur mit Freigabe heraus, dann für
  den Auftrag (`order`).
- Ein Abruf alle paar Stunden genügt in der Regel.

## Schutz vor einer Zugangssperre

Banken sperren das Online-Banking nach mehreren Anmeldungen mit falscher PIN. Damit ein zeitgesteuerter Flow
das nicht auslöst, gilt:

- Lehnt die Bank eine Anmeldung ab, meldet sich der Bankzugang nicht noch einmal an, bis er neu deployt wurde.
- Nach zwei Ablehnungen in Folge bleibt er gesperrt, auch über Neustarts hinweg, bis ein FinTS-Node eine
  Nachricht mit `msg.resetAuthBlock = true` erhält. Vorher die Zugangsdaten prüfen, am besten durch eine Anmeldung im
  Online-Banking der Bank.
- Der Zähler gehört zum Bankzugang, nicht zu den eingetragenen Angaben. Er bleibt, wenn Bankleitzahl,
  FinTS-URL oder Benutzerkennung geändert werden; zurückgesetzt wird er nur durch eine gelungene Anmeldung
  oder durch `msg.resetAuthBlock = true`.
- Antwortet die Bank erst nach einer Zeitüberschreitung oder einem Deploy, wartet der nächste Abruf auf diese
  Antwort, statt sich parallel anzumelden. Lehnt sie darin die Anmeldung ab, zählt das ebenfalls, auch wenn
  inzwischen `msg.resetAuthBlock = true` eingetroffen ist: Aufheben lässt sich nur, was die Bank schon beantwortet hat.
  Über einen Neustart von Node-RED hinweg gilt das nicht: Eine Antwort, die dann noch aussteht, geht verloren.
- Ohne speicherbaren Stand meldet sich der Node nicht an. Lässt sich im Benutzerverzeichnis nicht lesen oder
  schreiben, etwa weil es voll oder schreibgeschützt ist, endet jeder Abruf mit `STORAGE`, ohne die Bank zu
  kontaktieren. Sonst ließe sich eine Ablehnung nicht über einen Neustart hinweg zählen. Auch
  `msg.resetAuthBlock = true` wirkt nur, wenn es sich speichern lässt.
- Dasselbe gilt, wenn die Datei mit dem Stand des Bankzugangs beschädigt ist, etwa nach einem Stromausfall,
  oder etwas anderes enthält als den Stand dieses Nodes.
  Der Node beginnt dann nicht stillschweigend von vorn, denn damit wären die gezählten Ablehnungen vergessen.
  Was zu tun ist, steht unter [Fehlersuche](#fehlersuche).
- Die Sperre übersteht es, wenn der Bankzugang, ein FinTS-Node oder sein Tab deaktiviert und wieder
  eingeschaltet wird. Erst wenn der Bankzugang gelöscht wird, ist sein Zähler weg.
- Fällt das Speichern erst aus, während die Bank antwortet, wird ihre Antwort trotzdem ausgewertet: Die Sperre
  greift, und das Log weist darauf hin. Gespeichert wird beim nächsten Abruf, sobald es wieder geht, auch
  nach einem Deploy. Wird Node-RED vorher neu gestartet, ist diese eine Ablehnung vergessen.
- Der Schutz gilt je Bankzugang. Für dieselbe Benutzerkennung deshalb nur einen Bankzugang anlegen; zwei
  würden getrennt zählen und sich auch gleichzeitig anmelden.

Als Ablehnung zählt vorsichtshalber jeder Fehler, den die Bank schon bei der Anmeldung meldet, also auch eine
falsche Produkt-ID oder eine Störungsmeldung der Bank. Ein zeitgesteuerter Flow ruft danach nicht mehr ab, bis
der Bankzugang neu deployt oder die Sperre aufgehoben wird. Netzwerkfehler und abgelehnte oder ausgebliebene
Freigaben zählen nicht. Kommt statt einer Antwort der Bank ein HTTP-Fehler oder etwas Unlesbares zurück, weiß
der Node nicht, ob die Bank die Anmeldung gezählt hat; auch das zählt er nicht.

## Sicherheit und gespeicherte Daten

- Der Node liest nur: Er meldet sich an und fragt Kontenliste, TAN-Medien, Kontostand und Umsätze ab. Einen
  Auftrag, der Geld bewegt, enthält weder der Node noch die ausgelieferte Fassung der Bibliothek lib-fints.
  Die Bank weiß das nicht. Ein FinTS-Zugang meldet sich mit Benutzerkennung und PIN des Online-Bankings an
  und darf damit grundsätzlich, was dieser Zugang darf; eine Beschränkung auf das Lesen kennt das Verfahren
  nicht. Sparkassen zeigen ein FinTS-Programm deshalb mit dem Kontozugriff „Komplettzugriff“ an, auch dieses.
  Aufträge, die Geld bewegen, verlangen bei der Bank in aller Regel eine eigene Freigabe. Wer den Zugriff auch auf Seiten der
  Bank auf das Lesen beschränken will, braucht von ihr einen eigenen Online-Banking-Zugang, der nur abfragen
  darf; ob sie das anbietet, sagt die Bank.
- Produkt-ID, Benutzerkennung und PIN sind Node-RED-Credentials. Sie werden mit dem `credentialSecret` der
  Installation verschlüsselt und nicht mit Flows exportiert. **In `settings.js` ein eigenes `credentialSecret`
  setzen:** Ohne erzeugt Node-RED selbst einen Schlüssel und legt ihn neben die verschlüsselten Daten
  (`.config.runtime.json` im Benutzerverzeichnis). Wer das Verzeichnis oder eine Sicherung davon hat, kann die PIN
  dann lesen. Beim nächsten Start verschlüsselt Node-RED vorhandene Zugangsdaten mit dem neuen Schlüssel; den
  Schlüssel gut aufbewahren, ohne ihn sind sie verloren.
- Bankleitzahl, FinTS-URL, Kunden-ID, TAN-Verfahren und TAN-Medium stehen im Flow und werden mit ihm exportiert. Wer
  einen Flow weitergibt, in dem eine Kunden-ID eingetragen ist, gibt sie mit.
- Im Ordner `fints` des Node-RED-Benutzerverzeichnisses liegen die Bankparameter mit der Kontenliste
  (`bank-<id>.json`) und die Liste der bereits ausgegebenen Buchungen (`seen-<id>.json`). Zu den Bankparametern
  gehören die TAN-Verfahren, die die Bank dem Zugang erlaubt; sie stehen schon nach der ersten Anmeldung in
  der Datei, auch wenn die Erstanmeldung nicht zu Ende kommt. Die PIN steht dort
  nicht. Die Dateien sind unter Linux und macOS nur für den Benutzer lesbar und werden gelöscht, wenn der
  zugehörige Node gelöscht wird. War er dabei deaktiviert, bleiben sie liegen.
  Wird ein Node oder sein Tab nur deaktiviert, bleiben sie erhalten: Nach dem Wiedereinschalten gelten
  bereits ausgegebene Buchungen weiter als ausgegeben, und die Bank erkennt die Installation wieder. Die Liste
  eines FinTS-Nodes in einem Subflow bleibt auch nach dem Löschen liegen.
  `bank-<id>.json` entsteht schon vor der ersten Anmeldung, weil dort auch abgelehnte Anmeldungen gezählt werden,
  und wird vor jedem Abruf neu geschrieben. So fällt ein volles oder schreibgeschütztes Verzeichnis auf, bevor
  die Bank gefragt wird.
- Die Option *FinTS-Nachrichten ins Log schreiben* gibt den vollständigen Nachrichtenverkehr im Node-RED-Log
  aus, also auch Kontonummern, Namen und Umsätze. PIN, TAN, Benutzerkennung, Kunden-ID, Produkt-ID und die
  Kundensystem-ID, an der die Bank die Installation wiedererkennt, werden durch `***` ersetzt. Nennt die Bank
  selbst eine andere Kennung als die eingetragene (so die Sparkassen), bleibt diese stehen. Dafür filtert der
  Node die Konsolenausgabe von Node-RED, solange ein Aufruf an die Bank läuft. Ersetzt anderer Code im selben
  Node-RED die Konsole in dieser Zeit ebenfalls, ist das Schwärzen nicht mehr sicher; der Node schreibt dann
  eine Warnung ins Log. Geschwärzt wird jede Stelle, an der die Zeichenfolge vorkommt: Steht eine kurze PIN
  zufällig auch in einer Kontonummer, verrät die geschwärzte Stelle sie dem, der die Kontonummer kennt. Die
  Option nur zur Fehlersuche und nur vorübergehend einschalten, und ein Log vor dem Weitergeben durchsehen.
- Mit der Option steht auch im Log, was statt einer lesbaren Antwort der Bank ankam: der Text zu einem
  HTTP-Fehler oder eine Antwort, die keine FinTS-Nachricht ist. Von einer solchen Antwort erscheinen höchstens
  die ersten 4000 Zeichen, und lange Zeichenketten ohne Leerzeichen bleiben weg: Zitiert eine Fehlerseite die
  Anfrage, stünde darin die PIN in einer Form, die sich nicht schwärzen lässt. Ohne die Option stehen im Log nur
  die Meldungen des Nodes, bei einer Ablehnung mit den Rückmeldungen der Bank, und der Node greift nicht in die
  Konsole von Node-RED ein.
- Kommt statt einer FinTS-Nachricht etwas anderes an, nennt die Fehlermeldung Art, Größe, HTTP-Status und bei
  einer HTML-Seite den Titel, bei kurzem Text den Text. Mehr vom Inhalt nennt sie nicht, und was sie zitiert,
  ist geschwärzt wie die Debug-Ausgabe. Die Meldung steht im Status des Nodes, im Log und in der Nachricht an
  Catch-Nodes.
- Jede Antwort der Bank prüft der Node, bevor die Bibliothek lib-fints sie liest. Was nicht mit einem
  FinTS-Nachrichtenkopf beginnt, bekommt die Bibliothek nicht; der Abruf endet dann mit `REQUEST`. Bis 0.2.3
  wies der Node außerdem jede Nachricht mit einem At-Zeichen ab, das weder maskiert ist noch Binärdaten
  einleitet: Der Dekoder von lib-fints 1.6.0 konnte daran in eine Endlosschleife geraten, und die hielt ganz
  Node-RED an. lib-fints 1.7.0 behebt das, und die Prüfung ist entfallen.
- Jede Anfrage enthält die PIN und geht deshalb nur an die FinTS-URL aus dem Bankzugang: nicht an eine Adresse,
  die die Bank in ihren Bankparametern nennt, nicht an eine, die noch bei den gespeicherten Bankdaten liegt,
  und nicht an das Ziel einer Umleitung. Antwortet unter der FinTS-URL eine Umleitung, endet der Abruf mit
  `REQUEST`, und die Meldung nennt ihr Ziel.
- Für die Auswahl im Dialog des Bankzugangs fragt der Editor Node-RED, nicht die Bank. Die Adresse
  `fints-config/<id>/tan-methods` der Admin-Schnittstelle liefert, was in `bank-<id>.json` dazu abgelegt ist:
  Nummer und Name der erlaubten TAN-Verfahren, ob sie ein TAN-Medium verlangen, die Bezeichnungen der
  TAN-Medien, Name und Bankleitzahl der Bank und den Zeitpunkt. Zugangsdaten stehen nicht darin. Geschützt ist
  sie wie der Editor selbst (`adminAuth` in `settings.js`, Berechtigung `fints-config.read`); ohne `adminAuth`
  ist sie wie der ganze Editor für jeden erreichbar, der Node-RED erreicht. Die Produkt-ID der anderen
  Bankzugänge holt der Dialog dort, wo Node-RED sie auch deren eigenem Dialog liefert
  (`credentials/fints-config/<id>`); die PIN gibt Node-RED an dieser Stelle nie heraus.
- Die Verbindung geht direkt von Node-RED zur Bank, ohne Dienstleister dazwischen.

## Fehlersuche

| Meldung | Hinweis |
| --- | --- |
| `CONFIG` mit „die eingetragene Umgebungsvariable gibt es nicht“ | In dem Feld steht `${NAME}`, Node-RED kennt aber keine Umgebungsvariable `NAME`. Sie muss gesetzt sein, wenn Node-RED startet, bei einem Dienst oder Container also in dessen Konfiguration. An die Bank ging nichts. |
| `CONFIG` mit „enthält Zeichen, die sich mit FinTS nicht übertragen lassen“ | FinTS kennt nur den Zeichensatz ISO 8859-1, also auch Umlaute, aber nicht etwa `€`, Gedankenstriche oder typografische Anführungszeichen. Enthält die PIN so ein Zeichen, muss sie im Online-Banking geändert werden. An die Bank ging nichts. |
| `[9931]`, `[9942]`, `[9340]` oder „PIN“ im Text | Benutzerkennung oder PIN stimmen nicht. Erst im Online-Banking der Bank prüfen, dann korrigieren. |
| Fehler schon bei der ersten Anmeldung, ohne Hinweis auf die PIN | Produkt-ID, BLZ und FinTS-URL prüfen. Auch dieser Fehler zählt für die Anmeldesperre, und eine Korrektur der Angaben hebt sie nicht auf: Nach zwei Ablehnungen braucht es `msg.resetAuthBlock = true`. |
| `[9260]`, `[3070]` Challenge-Anfrage abgebrochen | Das TAN-Verfahren passt nicht. Tritt der Fehler schon bei der Anmeldung auf, greift die Anmeldesperre: erst mit `msg.resetAuthBlock = true` aufheben, dann mit dem Abruf *Konten und TAN-Verfahren* und `msg.resync = true` neu anmelden. |
| `[3999]` oder „keine Berechtigung“ | Das Konto ist bei der Bank nicht für diesen Abruf freigeschaltet. |
| `REQUEST` mit „Die Bank hat nicht mit einer FinTS-Nachricht geantwortet“ oder „Die Antwort der Bank ist leer“ | Unter der FinTS-URL kam mit einem HTTP-Status für Erfolg etwas anderes an als eine FinTS-Nachricht. Die Meldung nennt, was: eine HTML-Seite mit ihrem Titel, Text, Daten oder nichts, dazu HTTP-Status, Content-Type und Größe. Zuerst FinTS-URL und Bankleitzahl im Bankzugang mit den Angaben der Bank für FinTS vergleichen; manche Banken erwarten für FinTS eine andere Bankleitzahl als die der Filiale. Stimmt beides, kommt die Seite von der Bank oder von einem System vor ihr: eine Wartungsseite, eine Störung, eine Firewall, die die Anfrage abweist, oder ein Server, der mit der Nachricht nicht zurechtkommt. Mit der Option *FinTS-Nachrichten ins Node-RED-Log schreiben* steht der Anfang der Seite im Log. Für die Anmeldesperre zählt ein solcher Versuch nicht; ob die Bank ihn als Anmeldung gezählt hat, weiß der Node nicht. |
| `REQUEST` mit „Statt einer Antwort der Bank kam eine Umleitung“ | Unter der FinTS-URL antwortet eine Umleitung (HTTP 301, 302, 303, 307 oder 308) auf eine andere Adresse; die Meldung nennt sie ohne Abfrageteil. Der Node folgt ihr nicht: Die Anfrage enthält die PIN und ginge sonst an eine Adresse, die niemand eingetragen hat. Die FinTS-URL im Bankzugang mit den Angaben der Bank für FinTS vergleichen; oft fehlt ein Pfad, oder die Bank hat ihre Adresse geändert. Die neue Adresse erst eintragen, wenn feststeht, dass sie der Bank gehört. Für die Anmeldesperre zählt ein solcher Versuch nicht. |
| `REQUEST` mit „Die FinTS-Nachricht der Bank lässt sich nicht lesen“ | Die Bank hat eine FinTS-Nachricht geschickt, die die Bibliothek lib-fints nicht lesen kann. Die Meldung nennt, was am Aufbau auffällt, etwa Zeichen hinter dem letzten Segment, und die Meldung der Bibliothek (englisch). Das lässt sich im Bankzugang nicht beheben und ist ein Fall für einen Fehlerbericht: mit der Meldung und, über die Debug-Option, der Antwort aus dem Log. Das Log vorher durchsehen, es enthält Kontodaten. |
| `BANK` beim Abruf mehrerer Konten, obwohl das erste ausgegeben wurde | Die Bank hat den Auftrag für ein weiteres Konto abgelehnt; die Rückmeldungen in der Meldung nennen den Grund. Die Konten einzeln abrufen, mit `msg.account` oder einem eigenen FinTS-Node je Konto: Dann meldet sich der Node für jedes Konto neu an, wie bis 0.2.5. Scheitert auch dabei nur dieses eine, liegt es am Konto; gelingt es, nimmt die Bank nicht mehrere Aufträge in einer Anmeldung an, und das ist ein Fall für einen Fehlerbericht. |
| `REQUEST` mit „ließen sich aber nicht lesen“ | Die Bank hat Umsätze geliefert, die die Bibliothek lib-fints nicht lesen kann, etwa einen Bericht ohne Saldo. Der Node gibt dann für dieses Konto nichts aus, auch keine leere Liste, und merkt sich nichts als ausgegeben. Sind mehrere Konten abzurufen, endet der Abruf hier; die Konten danach lassen sich einzeln abrufen, mit `msg.account` oder einem eigenen FinTS-Node je Konto. Die Meldung nennt den Grund so, wie die Bibliothek ihn meldet (englisch). Betrifft es nur einzelne Tage, lassen sie sich mit `msg.from` und `msg.to` aussparen. |
| `STORAGE` mit „Der Stand des Bankzugangs lässt sich nicht lesen“ und „ist beschädigt“ oder „hat nicht den erwarteten Aufbau“ | Die Meldung nennt die Datei: `bank-<id>.json` im Ordner `fints` ist kein gültiges JSON mehr oder enthält nicht den Stand dieses Nodes. Lässt sie sich nicht aus einer Sicherung wiederherstellen, löschen. Danach meldet sich der Bankzugang wie beim ersten Mal an (mit Freigabe), und der Zähler der Anmeldesperre beginnt bei null; deshalb vorher die Zugangsdaten prüfen. |
| `STORAGE` mit „Die Liste der bereits ausgegebenen Buchungen lässt sich nicht lesen“ | Hier geht es um eine andere Datei, `seen-<id>.json` im Ordner `fints`; sie ist beschädigt oder hat einen unbekannten Aufbau. Die Datei `bank-<id>.json` dabei nicht anrühren. Mit „nur neue Buchungen“ ruft der Node dann nichts ab. Lässt sie sich nicht aus einer Sicherung wiederherstellen, löschen. Der nächste Abruf gibt danach alle Buchungen des Zeitraums noch einmal aus; mit „beim ersten Abruf nur merken“ gibt er nichts aus und merkt sich nur den Bestand, sodass Buchungen seit dem letzten gelungenen Abruf fehlen. |

Die Rückmeldungen der Bank stehen vollständig in `msg.fintsError.bankAnswers`.

## Grenzen

- Erprobt sind drei Banken. Eine VR-Bank (Atruvia) mit dem Verfahren 946
  „SecureGo plus (Direktfreigabe)“ und Umsätzen im Format CAMT, in Läufen am 29.11., 01.12., 02.12., 07.12.,
  10.12. und 12.12.2026. Die HypoVereinsbank am 10.12.2026 mit der Testfassung 0.2.2-beta.3: Erstanmeldung mit dem
  Verfahren 904 „appTAN-Verfahren“ und TAN-Eingabe, danach *Kontostand* und *Umsätze* ohne weitere TAN. Und
  eine Sparkasse am 10.12.2026 mit der Testfassung 0.2.2-beta.4: Erstanmeldung mit dem Verfahren 923
  „pushTAN 2.0“ und Freigabe in der App, danach *Kontostand* und *Umsätze* ohne weitere Freigabe. Mit den
  fertigen Paketen 0.2.2 und 0.2.3 lief am 10.12.2026 je ein Abruf: 0.2.2 gegen VR-Bank und HypoVereinsbank,
  0.2.3 gegen alle drei. Mit lib-fints 1.7.0 lief am 12.12.2026 je ein Abruf gegen alle drei, mit der
  Testfassung 0.2.4-beta.1; die Erstanmeldungen liefen alle mit lib-fints 1.6.0. Die Testfassung 0.2.5-beta.1 lief
  bis zum 27.12.2026 ohne Beanstandung, die Testfassung 0.3.0-beta.2 am 28.12.2026 gegen alle drei Banken; welche
  Abrufe es waren, ist beide Male nicht festgehalten. Eine TAN für einen einzelnen
  Auftrag ist gegen keine echte Bank gelaufen, das Format
  MT940 auch nicht. lib-fints nennt als getestete Banken comdirect, DKB, ING und Renault Bank; Atruvia-Banken, die
  HypoVereinsbank und Sparkassen stehen dort nicht.
- Nur gegen die simulierte Bank gelaufen ist, was in einem gewöhnlichen Abruf nicht vorkommt: die Meldung
  unlesbarer Umsätze oder einer beschädigten Liste der ausgegebenen Buchungen, `msg.resetAuthBlock`, eine
  Erstanmeldung mit lib-fints 1.7.0 und die Angaben, die 0.2.5 neu abweist oder anders liest. Mehrere Konten in einer
  Anmeldung liefen am 27.12.2026 mit der Testfassung 0.3.0-beta.1 gegen die HypoVereinsbank (eine TAN für alle Konten)
  und die VR-Bank (27 Konten, ohne Freigabe); ob bei der Sparkasse mehrere Konten in einem Abruf dabei waren, ist nicht
  festgehalten. „Nur neue Buchungen“
  lief nachweislich zuletzt mit 0.2.0 am 02.12.2026 gegen die VR-Bank; ob es bei späteren Abrufen eingeschaltet war,
  ist nicht festgehalten.
- Bei der HypoVereinsbank und bei Sparkassen scheitern Fassungen bis 0.2.1 an der Erstanmeldung: bei der
  HypoVereinsbank, weil die zweite Anmeldung an die Adresse aus den Bankparametern ging
  (`hbci.hypovereinsbank.de`), unter der eine HTML-Seite antwortet statt FinTS; bei Sparkassen, weil als
  TAN-Medium ein erfundener Name hinausging.
- Lehnt eine Bank nach gelungener Anmeldung die Abfrage der TAN-Medien oder, nach einer Freigabe, die der
  IBANs ab, scheitert seit 0.2.4 schon die Erstanmeldung mit dem Fehler der Bank; lib-fints 1.6.0
  ließ sie gelten, und es scheiterten erst die Abrufe danach. Beobachtet ist das bei keiner Bank.
- Verteilt eine Bank die Umsätze auf mehrere Nachrichten, holt der Node alle Teile oder meldet einen Fehler.
  Das ist nur gegen die simulierte Bank gelaufen; ob es in den echten Läufen vorkam, ist nicht bekannt.
- Verlangt die Bank bei jeder Anmeldung eine Freigabe, braucht jeder Abruf eine. Verlangt sie sie zusätzlich für
  den Auftrag, etwa bei Umsätzen von vor mehr als 90 Tagen, braucht weiterhin jedes Konto seine eigene.
- Nur lesende Abrufe für Giro-, Spar- und ähnliche Konten. Keine Überweisungen, keine Depots, keine
  Kreditkartenumsätze, keine elektronischen Kontoauszüge.
- Die Auswahl im Bankzugang kennt nur, was die Bank dem Node schon genannt hat: die TAN-Verfahren nach der
  ersten Anmeldung, die Bezeichnungen der TAN-Medien erst nach einer gelungenen Anmeldung mit dem Verfahren.
  Vorab abfragen kann der Node die TAN-Medien nicht.
- Oberfläche, Hilfe und Fehlermeldungen sind deutsch.
- TAN-Verfahren mit TAN-Eingabe werden über `msg.tan` bedient. Verfahren, die ein Lesegerät mit Flickercode oder Foto brauchen, liefern die Rohdaten in
  `payload.hhduc` bzw. `payload.photo`; eine Anzeige dafür gibt es nicht.

## Entwicklung

Für die Entwicklung ist Node.js ab 22.9 nötig: `npm ci` installiert Node-RED 5, gegen das die Tests
normalerweise laufen.

```
git clone https://github.com/Harpau/node-red-contrib-fints.git
cd node-red-contrib-fints
npm ci
npm test
```

| Befehl | Zweck |
| --- | --- |
| `npm test` | alle Tests, ohne Netzwerk |
| `npm run dev` | lokales Node-RED auf <http://127.0.0.1:1880/>, das die Nodes direkt aus `nodes/` lädt |
| `npm pack` | installierbares Paket `compeso-node-red-contrib-fints-<version>.tgz` bauen |

Die Tests starten keine Verbindung zu einer Bank. `test/fake-bank.js` ersetzt `fetch()` durch eine simulierte
Bank, die echte FinTS-Nachrichten versteht und beantwortet.

`npm run dev` legt Flows, Zugangsdaten und gespeicherte Bankdaten im Ordner `.node-red-dev/` ab. Er steht in
`.gitignore` und gehört nicht ins Repository. Den Beispiel-Flow lädt man dort über *Import* aus der Datei
`examples/Konten und Umsaetze abrufen.json`.

Bei jedem Push und Pull Request auf GitHub laufen die Tests automatisch in den oben genannten Kombinationen
von Node.js und Node-RED (`.github/workflows/test.yml`). Für eine ältere Fassung von Node-RED ersetzt der
Workflow sie nach `npm ci`; lokal geht das genauso:

```
npm install --no-save node-red@4.1
npm test
```

`CLAUDE.md` beschreibt Aufbau, Regeln und offene Punkte für die Arbeit mit Claude Code; `CHANGELOG.md` führt
die Änderungen je Version.

Die Bibliothek lib-fints ist in `package.json` auf eine genaue Fassung festgelegt (derzeit 1.7.0). Der Node verlässt sich auf
Einzelheiten der Bibliothek, die sich mit einer neuen Fassung ändern können: auf interne Felder, darauf, in
welcher Form sie Fehler meldet, und darauf, wie sie ihre Anfragen abschickt. Bevor eine Nachricht hinausgeht,
berichtigt der Node außerdem vier Stellen in ihrem Signatur- und Verschlüsselungskopf, die die Bibliothek anders
füllt als hbci4java und python-fints (`lib/envelope.js`). Näheres steht in `CLAUDE.md`. Eine neue Fassung der Bibliothek kommt deshalb
erst mit einer neuen Fassung dieses Pakets, nachdem die Tests damit gelaufen sind. Für die Abhängigkeiten der
Bibliothek selbst, vor allem ihren XML-Parser, gilt das nicht: Sie kommen bei der Installation in der jeweils
neuesten passenden Fassung.

Eine Fassung wird von Hand veröffentlicht: Versionsnummer und `CHANGELOG.md`, Tag `v<Version>`, Release auf
GitHub mit dem Paket aus `npm pack`, dann `npm publish`. Die Schritte stehen in `CLAUDE.md`.

## Lizenz

MIT. lib-fints steht unter LGPL-2.1-or-later und wird als eigenständige Abhängigkeit installiert.
