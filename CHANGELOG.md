# Änderungen

## 0.1.0 – 2026-11-19

Erste Version.

- Konfigurationsknoten „Bankzugang“ und Node „FinTS“ mit den Abrufen Umsätze, Kontostand sowie Konten und
  TAN-Verfahren
- Freigabe in der Banking-App (entkoppelte TAN-Verfahren) und TAN-Eingabe über `msg.tan`
- Option „nur neue Buchungen“, die jede Buchung genau einmal ausgibt
- Schutz vor einer Zugangssperre nach abgelehnten Anmeldungen
- Tests gegen eine simulierte Bank nach dem Vorbild der Atruvia-Server; noch kein Lauf gegen eine echte Bank
