// Puste wartości startowe filtrów tabel i mapowania kolumn importu bankowego.
import type { ImportPreviewDto } from '@shared/contracts';
import type { CashOperationFilterKey, ClosedInvestmentFilterKey, ClosedPositionFilterKey, OpenPositionFilterKey, TransactionFilterKey } from '../features/tables/columns';

export function emptyImportMapping(): NonNullable<ImportPreviewDto['mapping']> {
  return {
    operationDate: '',
    bookingDate: null,
    description: '',
    counterpartyName: null,
    transactionTitle: null,
    operationType: null,
    amount: null,
    debit: null,
    credit: null,
    currency: null,
    type: null,
    category: null
  };
}

export function isImportMappingReady(mapping: ImportPreviewDto['mapping']): boolean {
  return Boolean(mapping?.operationDate && mapping.description && (mapping.amount || mapping.debit || mapping.credit));
}

export function emptyTransactionFilters(): Record<TransactionFilterKey, string> {
  return { date: '', account: '', title: '', counterparty: '', operationType: '', type: '', category: '', amount: '' };
}

export function emptyOpenPositionFilters(): Record<OpenPositionFilterKey, string> {
  return { status: '', account: '', ticker: '', name: '', openedAt: '', quantity: '', avgPrice: '', currentPrice: '', value: '', pnl: '', returnPct: '', dailyChangePct: '' };
}

export function emptyClosedPositionFilters(): Record<ClosedPositionFilterKey, string> {
  return { account: '', instrumentName: '', category: '', ticker: '', type: '', product: '', openTime: '', closeTime: '', volume: '', openPrice: '', closePrice: '', purchaseValue: '', saleValue: '', grossProfit: '', profitLoss: '' };
}

export function emptyCashOperationFilters(): Record<CashOperationFilterKey, string> {
  return { date: '', account: '', type: '', ticker: '', description: '', amount: '' };
}

export function emptyClosedInvestmentFilters(): Record<ClosedInvestmentFilterKey, string> {
  return { account: '', ticker: '', instrumentName: '', openTime: '', closeTime: '', volume: '', purchaseValue: '', saleValue: '', profitLoss: '', returnPct: '' };
}

