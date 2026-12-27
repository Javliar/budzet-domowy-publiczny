import type { BankStatementParser } from '@main/application/importing/types';
import { GenericBankParser, type ParserConfig } from './common';

const commonAliases: ParserConfig['aliases'] = {
  operationDate: ['data operacji', 'data transakcji', 'data wykonania', 'data platnosci', 'data operacji / transakcji', 'transaction date', 'completed date', 'started date', 'date', 'data'],
  bookingDate: ['data ksiegowania', 'data waluty', 'data rozliczenia', 'data zakonczenia', 'booking date', 'settlement date', 'value date', 'completed date'],
  description: ['opis transakcji', 'opis operacji', 'opis', 'szczegoly transakcji', 'details', 'description', 'reference'],
  counterpartyName: ['odbiorca', 'nadawca', 'kontrahent', 'nazwa kontrahenta', 'nazwa odbiorcy', 'nadawca odbiorca', 'dane kontrahenta', 'merchant', 'recipient', 'sender'],
  transactionTitle: ['tytul', 'tytuł', 'tytulem', 'tytul operacji', 'tytuł operacji', 'tytul transakcji', 'tytuł transakcji', 'title', 'payment title'],
  operationType: ['typ operacji', 'rodzaj operacji', 'typ transakcji', 'transaction type', 'operation type'],
  amount: ['kwota', 'kwota operacji', 'kwota transakcji', 'kwota transakcji waluta rachunku', 'kwota w walucie rachunku', 'amount', 'paid out', 'paid in', 'wartosc'],
  debit: ['obciazenia', 'winien', 'debit', 'wyplata', 'kwota winien'],
  credit: ['uznania', 'ma', 'credit', 'wplata', 'kwota ma'],
  currency: ['waluta', 'currency', 'ccy'],
  type: ['typ operacji', 'rodzaj operacji', 'typ transakcji', 'transaction type', 'type'],
  category: ['kategoria', 'category']
};

const configs: ParserConfig[] = [
  {
    institution: 'PKO_BP',
    name: 'PKO BP CSV/XLSX',
    aliases: merge({
      operationDate: ['data operacji'],
      bookingDate: ['data waluty'],
      description: ['opis transakcji', 'opis operacji', 'tytul', 'nadawca odbiorca', 'szczegoly transakcji'],
      operationType: ['typ transakcji', 'typ operacji'],
      amount: ['kwota operacji', 'kwota'],
      currency: ['waluta']
    })
  },
  {
    institution: 'PEKAO',
    name: 'Bank Pekao CSV/XLSX',
    aliases: merge({
      operationDate: ['data operacji', 'data waluty'],
      bookingDate: ['data ksiegowania'],
      description: ['tytulem', 'tytul operacji', 'opis', 'opis operacji', 'nadawca odbiorca', 'kontrahent'],
      counterpartyName: ['nadawca odbiorca', 'nadawca / odbiorca'],
      transactionTitle: ['tytulem', 'tytul operacji'],
      operationType: ['typ operacji'],
      amount: ['kwota operacji', 'kwota'],
      currency: ['waluta'],
      category: ['kategoria']
    })
  },
  {
    institution: 'MBANK',
    name: 'mBank CSV/XLSX',
    aliases: merge({
      operationDate: ['data operacji'],
      bookingDate: ['data ksiegowania'],
      description: ['opis operacji', 'tytul operacji'],
      amount: ['kwota', 'kwota operacji']
    })
  },
  {
    institution: 'SANTANDER',
    name: 'Santander CSV/XLSX',
    aliases: merge({
      operationDate: ['data transakcji'],
      bookingDate: ['data ksiegowania'],
      description: ['opis transakcji', 'tytul'],
      amount: ['kwota transakcji', 'kwota']
    })
  },
  {
    institution: 'BNP_PARIBAS',
    name: 'BNP Paribas CSV/XLSX',
    aliases: merge({
      operationDate: ['data operacji'],
      bookingDate: ['data waluty'],
      description: ['opis operacji', 'szczegoly'],
      amount: ['kwota operacji']
    })
  },
  {
    institution: 'CITI_HANDLOWY',
    name: 'Citi Handlowy CSV/XLSX',
    aliases: merge({
      operationDate: ['date', 'transaction date', 'data'],
      description: ['description', 'opis'],
      amount: ['amount', 'kwota']
    })
  },
  {
    institution: 'REVOLUT',
    name: 'Revolut CSV/XLSX',
    aliases: merge({
      operationDate: ['completed date', 'started date', 'date'],
      bookingDate: ['completed date'],
      description: ['description', 'reference', 'merchant'],
      operationType: ['type'],
      amount: ['amount'],
      currency: ['currency']
    })
  },
  {
    institution: 'NEST_BANK',
    name: 'Nest Bank CSV/XLSX',
    aliases: merge({
      operationDate: ['data operacji'],
      bookingDate: ['data ksiegowania'],
      description: ['tytul operacji', 'opis operacji', 'tytul', 'dane kontrahenta'],
      counterpartyName: ['dane kontrahenta'],
      transactionTitle: ['tytul operacji'],
      operationType: ['rodzaj operacji'],
      amount: ['kwota operacji', 'kwota'],
      currency: ['waluta']
    })
  },

  {
    institution: 'VELO_BANK',
    name: 'VeloBank CSV/XLSX',
    aliases: merge({
      operationDate: ['data transakcji', 'data operacji', 'data wykonania'],
      bookingDate: ['data ksiegowania', 'data waluty'],
      description: ['opis transakcji', 'opis operacji', 'tytul', 'nadawca odbiorca', 'kontrahent', 'szczegoly transakcji'],
      amount: ['kwota transakcji', 'kwota operacji', 'kwota'],
      currency: ['waluta', 'waluta rachunku'],
      type: ['rodzaj operacji', 'typ operacji']
    })
  },
  {
    institution: 'ING',
    name: 'ING Bank Slaski CSV/XLSX',
    aliases: merge({
      operationDate: ['data transakcji', 'data operacji'],
      bookingDate: ['data ksiegowania', 'data rozliczenia'],
      description: ['tytul', 'dane kontrahenta', 'opis transakcji', 'opis operacji', 'szczegoly'],
      counterpartyName: ['dane kontrahenta'],
      transactionTitle: ['tytul'],
      operationType: ['tytul', 'szczegoly', 'typ transakcji', 'rodzaj operacji'],
      amount: ['kwota transakcji waluta rachunku', 'kwota transakcji', 'kwota operacji', 'kwota'],
      currency: ['waluta', 'waluta rachunku'],
      type: ['typ transakcji', 'rodzaj operacji']
    })
  },
  {
    institution: 'MILLENNIUM',
    name: 'Bank Millennium CSV/XLSX',
    aliases: merge({
      operationDate: ['data operacji', 'data transakcji'],
      bookingDate: ['data ksiegowania', 'data waluty'],
      description: ['opis operacji', 'opis transakcji', 'tytul', 'kontrahent', 'szczegoly'],
      amount: ['kwota operacji', 'kwota transakcji', 'kwota'],
      debit: ['obciazenia', 'kwota winien', 'winien'],
      credit: ['uznania', 'kwota ma', 'ma'],
      currency: ['waluta'],
      type: ['typ operacji', 'rodzaj operacji']
    })
  },
  {
    institution: 'CUSTOM',
    name: 'Kreator mapowania',
    aliases: commonAliases
  }
];

export const bankParsers: BankStatementParser[] = configs.map((config) => new GenericBankParser(config));

function merge(overrides: ParserConfig['aliases']): ParserConfig['aliases'] {
  const result: ParserConfig['aliases'] = { ...commonAliases };
  for (const [key, values] of Object.entries(overrides) as Array<[keyof ParserConfig['aliases'], string[]]>) {
    result[key] = [...values, ...(result[key] ?? [])];
  }
  return result;
}
