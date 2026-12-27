# Budowanie ze źródeł

Potrzebne są [Node.js 22](https://nodejs.org/) i git. Kompilator nie jest potrzebny: moduły bazy danych i haseł mają gotowe pliki dla Windows i Linuksa.

```bash
git clone https://github.com/Javliar/budzet-domowy-publiczny budzet-domowy
cd budzet-domowy
npm ci --ignore-scripts   # bez tej opcji npm próbuje kompilować moduł bazy
npm run postinstall       # klient bazy danych i Electron
npm run dev               # uruchomienie w trybie programisty
npm run build             # kompilacja do katalogu out/
npm run build:win         # instalator i wersja portable w katalogu release/ (tylko Windows)
```

Kontrola zmian:

```bash
npm run typecheck
npm test                      # testy programu i pakietu packages/core
npm run test:first-run-ui     # pierwsze uruchomienie: profil, konto, import, hasło
npm run test:tour-ui          # samouczek: wszystkie kroki w trzech rozmiarach okna
npm run test:damaged-start    # start z uszkodzonym plikiem danych
npm run test:release-safety   # kopie, szyfrowanie, migracje
npm run test:ui               # wszystkie ekrany na danych demo
```

Testy z końcówką `ui`, `damaged-start` i `release-safety` uruchamiają ukryte okno programu na danych zmyślonych. Ustaw im katalog roboczy w zmiennej `TEMP`, a przed testami ekranów wykonaj `npm run build`. Na Linuksie bez magazynu kluczy ustaw też testowy klucz `TWOJ_BUDZET_DB_KEY`.

### Budowa projektu

| Katalog | Co zawiera |
|---|---|
| `src/main` | baza danych, importy, obliczenia, pobieranie kursów |
| `src/renderer` | ekrany programu (React, MUI) |
| `src/shared` | reguły wspólne: podatki, kredyty, daty |
| `packages/core` | odczyt raportów XTB i symbole giełdowe |
| `prisma` | schemat bazy i jej kolejne wersje |
