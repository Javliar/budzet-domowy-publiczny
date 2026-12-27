import { describe, expect, it } from 'vitest';
import { parseCsv } from '../textTable';
import { bankParsers } from './banks';
import { findColumn } from './common';

function parser(institution: string) {
  const found = bankParsers.find((item) => item.institution === institution);
  if (!found) throw new Error(`Missing parser: ${institution}`);
  return found;
}

describe('bank CSV parser mappings', () => {
  it('maps Nest Bank CSV with metadata lines before the header', () => {
    const table = parseCsv([
      'Numer rachunku:',
      'Właściciel:',
      'Historia operacji za okres od 2025-01-01 do 2026-06-24',
      'Liczba operacji: 1',
      'Suma uznań:',
      'Suma obciążeń:',
      'Data księgowania,Data operacji,Rodzaj operacji,Kwota,Waluta,Dane kontrahenta,Numer rachunku kontrahenta,Tytuł operacji,Saldo po operacji',
      '01-06-2026,01-06-2026,Płatności Blik,99.99,PLN,Sklep Demo S.A.|Sklep Demo Warszawa,00000000000000000000000001,www.sklep-demo.pl,1000.00'
    ].join('\n'));
    const nest = parser('NEST_BANK');

    const mapping = nest.inferMapping(table.columns);
    const rows = nest.parse(table, mapping);

    expect(mapping).toMatchObject({
      operationDate: 'Data operacji',
      bookingDate: 'Data księgowania',
      counterpartyName: 'Dane kontrahenta',
      transactionTitle: 'Tytuł operacji',
      operationType: 'Rodzaj operacji',
      amount: 'Kwota',
      currency: 'Waluta'
    });
    expect(rows[0]).toMatchObject({
      amountMinor: 9999n,
      currency: 'PLN',
      counterpartyName: 'Sklep Demo S.A.|Sklep Demo Warszawa',
      transactionTitle: 'www.sklep-demo.pl',
      operationType: 'Płatności Blik'
    });
  });

  it('maps Bank Pekao CSV columns', () => {
    const table = parseCsv([
      'Data księgowania;Data waluty;Nadawca / Odbiorca;Adres nadawcy / odbiorcy;Rachunek źródłowy;Rachunek docelowy;Tytułem;Kwota operacji;Waluta;Numer referencyjny;Typ operacji;Kategoria',
      '15.06.2026;15.06.2026;Bank Demo;;00000000000000000000000002;00000000000000000000000003;Przelew środków;-410,76;PLN;DEMO0000000001;REALIZACJA PŁATNOŚCI PEOPAY;Bez kategorii'
    ].join('\n'));
    const pekao = parser('PEKAO');

    const mapping = pekao.inferMapping(table.columns);
    const rows = pekao.parse(table, mapping);

    expect(mapping).toMatchObject({
      operationDate: 'Data waluty',
      bookingDate: 'Data księgowania',
      counterpartyName: 'Nadawca / Odbiorca',
      transactionTitle: 'Tytułem',
      operationType: 'Typ operacji',
      amount: 'Kwota operacji',
      currency: 'Waluta',
      category: 'Kategoria'
    });
    expect(rows[0]).toMatchObject({
      amountMinor: -41076n,
      currency: 'PLN',
      counterpartyName: 'Bank Demo',
      transactionTitle: 'Przelew środków',
      operationType: 'REALIZACJA PŁATNOŚCI PEOPAY'
    });
  });

  it('maps ING CSV even when it has no dedicated operation type column', () => {
    const table = parseCsv([
      'Data transakcji;Data księgowania;Dane kontrahenta;Tytuł;Nr rachunku;Nazwa banku;Szczegóły;Nr transakcji;Kwota transakcji (waluta rachunku);Waluta;Kwota blokady/zwolnienie blokady;Waluta;Kwota płatności w walucie;Waluta;Saldo po transakcji;Waluta',
      '17.06.2026;; Parking Demo ?? Warszawa ?? POL ; Płatność kartą 17.06.2026 Nr karty 0000xx0000;;;;;-3,4;PLN;-3,4;PLN;;;1000,00;PLN'
    ].join('\n'));
    const ing = parser('ING');

    const mapping = ing.inferMapping(table.columns);
    const rows = ing.parse(table, mapping);

    expect(mapping).toMatchObject({
      operationDate: 'Data transakcji',
      bookingDate: 'Data księgowania',
      counterpartyName: 'Dane kontrahenta',
      transactionTitle: 'Tytuł',
      operationType: 'Tytuł',
      amount: 'Kwota transakcji (waluta rachunku)',
      currency: 'Waluta'
    });
    expect(rows[0]).toMatchObject({
      amountMinor: -340n,
      currency: 'PLN',
      counterpartyName: 'Parking Demo Warszawa POL',
      transactionTitle: 'Płatność kartą 17.06.2026 Nr karty 0000xx0000',
      operationType: 'Płatność kartą 17.06.2026 Nr karty 0000xx0000'
    });
  });

  it('Millennium: kwoty z kolumn Obciążenia/Uznania w groszach, bez mylenia z kolumną Waluta', () => {
    const table = parseCsv([
      'Numer rachunku/karty;Data transakcji;Data rozliczenia;Rodzaj transakcji;Na konto/Z konta;Odbiorca/Zleceniodawca;Opis;Obciążenia;Uznania;Saldo;Waluta',
      'PL00DEMO;2026-12-01;2026-12-02;PŁATNOŚĆ KARTĄ;;SKLEP DEMO;Zakupy;-123,45;;1000,00;PLN',
      'PL00DEMO;2026-12-03;2026-12-03;PRZELEW PRZYCHODZĄCY;;FIRMA DEMO;Wynagrodzenie;;5000,10;6000,10;PLN',
      'PL00DEMO;2026-12-04;2026-12-04;OPŁATA;;;Opłata za kartę;7,00;;5993,10;PLN'
    ].join('\n'));
    const millennium = parser('MILLENNIUM');
    const mapping = millennium.inferMapping(table.columns);
    expect(mapping).toMatchObject({ amount: null, debit: 'Obciążenia', credit: 'Uznania', currency: 'Waluta' });
    const rows = millennium.parse(table, mapping);
    expect(rows.map((r) => [r.amountMinor, r.type, r.errors])).toEqual([
      [-12345n, 'EXPENSE', []],
      [500010n, 'INCOME', []],
      [-700n, 'EXPENSE', []]
    ]);
  });

  it('dopasowanie kolumn częściowe tylko po całych słowach', () => {
    expect(findColumn(['Waluta', 'Kwota w PLN'], ['kwota transakcji waluta rachunku', 'kwota'])).toBe('Kwota w PLN');
    expect(findColumn(['Informacje dodatkowe'], ['ma'])).toBeNull();
    expect(findColumn(['Kwota Ma'], ['ma'])).toBe('Kwota Ma');
  });

  it('Revolut: opłata osobną transakcją, typ ze znaku kwoty, cofnięte i nierozliczone pominięte — także parserem PKO', () => {
    const table = parseCsv([
      'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      'CARD_PAYMENT,Current,2026-12-01 10:00:00,2026-12-02 09:00:00,Sklep demo,-20.00,0.00,PLN,COMPLETED,980.00',
      'EXCHANGE,Current,2026-12-03 10:00:00,2026-12-03 10:00:00,Wymiana na EUR,-100.00,1.50,PLN,COMPLETED,878.50',
      'TRANSFER,Current,2026-12-03 12:00:00,2026-12-03 12:00:00,Payment from Firma Demo,3000.00,0.00,PLN,COMPLETED,3878.50',
      'CARD_PAYMENT,Current,2026-12-04 10:00:00,,Kawiarnia demo,-12.00,0.00,PLN,PENDING,',
      'CARD_PAYMENT,Current,2026-12-05 10:00:00,2026-12-05 11:00:00,Zwrot demo,-30.00,0.00,PLN,REVERTED,'
    ].join('\n'));
    const best = [...bankParsers].sort((a, b) => b.detect(table) - a.detect(table))[0]!;
    expect(best.institution).toBe('REVOLUT');
    for (const used of [best, parser('PKO_BP')]) {
      const rows = used.parse(table);
      expect(rows.map((r) => [r.amountMinor, r.type, r.description])).toEqual([
        [-2000n, 'EXPENSE', 'Sklep demo'],
        [-10000n, 'EXPENSE', 'Wymiana na EUR'],
        [-150n, 'EXPENSE', 'Opłata: Wymiana na EUR'],
        [300000n, 'INCOME', 'Payment from Firma Demo'],
        [-1200n, 'EXPENSE', 'Kawiarnia demo'],
        [-3000n, 'EXPENSE', 'Zwrot demo']
      ]);
      expect(rows.slice(0, 4).every((r) => r.errors.length === 0)).toBe(true);
      expect(rows[4]!.errors.join()).toContain('nierozliczona');
      expect(rows[5]!.errors.join()).toContain('cofnięta');
    }
  });

  it('kolumna Status bez Fee nie zmienia parsera ani wierszy', () => {
    const table = parseCsv([
      'Data operacji;Opis operacji;Kwota operacji;Waluta;Status',
      '2026-12-01;Zakupy demo;-10,00;PLN;PENDING'
    ].join('\n'));
    expect(parser('REVOLUT').detect(table)).toBe(parser('PKO_BP').detect(table));
    expect(parser('PKO_BP').parse(table)[0]!.errors).toEqual([]);
  });

  it('obciążenia/uznania: pusty wiersz bez kwoty to błąd; „Tytułem” rozpoznany też poza Pekao', () => {
    const table = parseCsv([
      'Data transakcji;Opis;Tytułem;Obciążenia;Uznania;Waluta',
      '2026-12-01;Opis demo;Przelew demo;;;PLN'
    ].join('\n'));
    const rows = parser('MILLENNIUM').parse(table);
    expect(rows[0]!.errors).toContain('Brak albo nieprawidłowa kwota');
    expect(parser('PKO_BP').inferMapping(table.columns)).toMatchObject({ transactionTitle: 'Tytułem' });
  });
});
