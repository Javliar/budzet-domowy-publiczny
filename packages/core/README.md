# @domowy-portfel/core

Wspólna logika Budżetu Domowego bez zależności od Electron i bazy danych:

- `src/xtbReport.ts`: odczyt raportów XTB (operacje gotówkowe, zamknięte pozycje, prowizje, tożsamość operacji).

Kwoty są w groszach jako tekst, czasy w ISO 8601 (UTC). Testy: `npm test` w głównym katalogu projektu.
