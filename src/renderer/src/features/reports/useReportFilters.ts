import { useMemo, useState } from 'react';

export type ReportSection = 'TRANSACTIONS' | 'INVESTMENTS';

export type ReportFilterValues = {
  accountId: string;
  /** Właściciel kont: '' = wszyscy, ACCOUNT_OWNER_NONE = konta bez właściciela, inaczej id osoby. */
  ownerId?: string;
  year: number | 'ALL';
  month: number | 'ALL';
  dateFrom: string;
  dateTo: string;
};

/** Parametry `finance.report` — „wszystkie” lata/miesiące jako brak pola. */
export function reportQueryInput(filters: ReportFilterValues) {
  return {
    accountId: filters.accountId || null,
    ownerId: filters.ownerId || null,
    year: filters.year === 'ALL' ? undefined : filters.year,
    month: filters.month === 'ALL' ? undefined : filters.month,
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null
  };
}

/** Parametry `finance.budgetReport` — „wszystkie” lata/miesiące jako null. */
export function budgetReportQueryInput(filters: ReportFilterValues) {
  return {
    accountId: filters.accountId || null,
    ownerId: filters.ownerId || null,
    year: filters.year === 'ALL' ? null : filters.year,
    month: filters.month === 'ALL' ? null : filters.month,
    dateFrom: filters.dateFrom || null,
    dateTo: filters.dateTo || null
  };
}

/** Stan filtrów zakładki Raporty (sekcja, właściciel, konto, rok, miesiąc, zakres dat). Domyślnie bieżący rok. */
export function useReportFilters(now: Date) {
  const [reportYear, setReportYear] = useState<number | 'ALL'>(now.getFullYear());
  const [reportMonth, setReportMonth] = useState<number | 'ALL'>('ALL');
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');
  const [reportAccountId, setReportAccountId] = useState<string>('');
  const [reportOwnerId, setReportOwnerId] = useState<string>('');
  const [reportSection, setReportSection] = useState<ReportSection>('TRANSACTIONS');
  const reportFilterValues = useMemo<ReportFilterValues>(
    () => ({ accountId: reportAccountId, ownerId: reportOwnerId, year: reportYear, month: reportMonth, dateFrom: reportDateFrom, dateTo: reportDateTo }),
    [reportAccountId, reportOwnerId, reportYear, reportMonth, reportDateFrom, reportDateTo]
  );
  return {
    reportYear, setReportYear,
    reportMonth, setReportMonth,
    reportDateFrom, setReportDateFrom,
    reportDateTo, setReportDateTo,
    reportAccountId, setReportAccountId,
    reportOwnerId, setReportOwnerId,
    reportSection, setReportSection,
    reportFilterValues
  };
}
