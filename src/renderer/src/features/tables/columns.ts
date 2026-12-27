import type { ColumnDef } from '../../ui/tableTools';

export type TransactionFilterKey =
  | 'date'
  | 'account'
  | 'title'
  | 'counterparty'
  | 'operationType'
  | 'type'
  | 'category'
  | 'amount';
export type OpenPositionFilterKey =
  | 'status'
  | 'account'
  | 'ticker'
  | 'name'
  | 'openedAt'
  | 'quantity'
  | 'avgPrice'
  | 'currentPrice'
  | 'value'
  | 'pnl'
  | 'returnPct'
  | 'dailyChangePct';
export type ClosedPositionFilterKey =
  | 'account'
  | 'instrumentName'
  | 'category'
  | 'ticker'
  | 'type'
  | 'product'
  | 'openTime'
  | 'closeTime'
  | 'volume'
  | 'openPrice'
  | 'closePrice'
  | 'purchaseValue'
  | 'saleValue'
  | 'grossProfit'
  | 'profitLoss';
export type CashOperationFilterKey = 'date' | 'account' | 'type' | 'ticker' | 'description' | 'amount';
export type ClosedInvestmentFilterKey =
  | 'account'
  | 'ticker'
  | 'instrumentName'
  | 'openTime'
  | 'closeTime'
  | 'volume'
  | 'purchaseValue'
  | 'saleValue'
  | 'profitLoss'
  | 'returnPct';

export const TRANSACTION_COLUMNS: Array<ColumnDef<TransactionFilterKey>> = [
  { key: 'date', label: 'Data' },
  { key: 'account', label: 'Konto' },
  { key: 'counterparty', label: 'Odbiorca/Nadawca' },
  { key: 'title', label: 'Tytuł' },
  { key: 'operationType', label: 'Typ operacji' },
  { key: 'type', label: 'Typ' },
  { key: 'category', label: 'Kategoria' },
  { key: 'amount', label: 'Kwota' }
];

export const OPEN_POSITION_COLUMNS: Array<ColumnDef<OpenPositionFilterKey>> = [
  { key: 'account', label: 'Konto' },
  { key: 'ticker', label: 'Ticker' },
  { key: 'name', label: 'Nazwa' },
  { key: 'pnl', label: 'P/L' },
  { key: 'returnPct', label: 'Zwrot' },
  { key: 'dailyChangePct', label: 'Zmiana dzienna' },
  { key: 'openedAt', label: 'Pierwszy zakup' },
  { key: 'quantity', label: 'Ilość' },
  { key: 'avgPrice', label: 'Śr. cena zakupu' },
  { key: 'currentPrice', label: 'Cena aktualna' },
  { key: 'value', label: 'Wartość' }
];

export const CLOSED_POSITION_COLUMNS: Array<ColumnDef<ClosedPositionFilterKey>> = [
  { key: 'account', label: 'Konto' },
  { key: 'instrumentName', label: 'Instrument' },
  { key: 'category', label: 'Kategoria' },
  { key: 'ticker', label: 'Ticker' },
  { key: 'type', label: 'Typ' },
  { key: 'product', label: 'Produkt' },
  { key: 'openTime', label: 'Zakup' },
  { key: 'closeTime', label: 'Sprzedaż' },
  { key: 'volume', label: 'Wolumen' },
  { key: 'openPrice', label: 'Cena zakupu' },
  { key: 'closePrice', label: 'Cena sprzedaży' },
  { key: 'purchaseValue', label: 'Wartość zakupu' },
  { key: 'saleValue', label: 'Wartość sprzedaży' },
  { key: 'grossProfit', label: 'Zysk brutto' },
  { key: 'profitLoss', label: 'Zysk/strata' }
];

export const CLOSED_INVESTMENT_COLUMNS: Array<ColumnDef<ClosedInvestmentFilterKey>> = [
  { key: 'account', label: 'Konto' },
  { key: 'ticker', label: 'Ticker' },
  { key: 'instrumentName', label: 'Nazwa' },
  { key: 'openTime', label: 'Zakup' },
  { key: 'closeTime', label: 'Sprzedaż' },
  { key: 'volume', label: 'Ilość' },
  { key: 'purchaseValue', label: 'Koszt' },
  { key: 'saleValue', label: 'Sprzedaż' },
  { key: 'profitLoss', label: 'Wynik' },
  { key: 'returnPct', label: 'Stopa' }
];

export const CASH_OPERATION_COLUMNS: Array<ColumnDef<CashOperationFilterKey>> = [
  { key: 'date', label: 'Data' },
  { key: 'account', label: 'Konto' },
  { key: 'type', label: 'Typ' },
  { key: 'ticker', label: 'Ticker' },
  { key: 'description', label: 'Opis' },
  { key: 'amount', label: 'Kwota' }
];
