// Stan odświeżania danych w pasku bocznym i na Przeglądzie, razem z powodami, gdy coś się nie udało.
import { isPartialRefresh, type RefreshIssue, type RefreshReport } from '@shared/refresh/refreshIssues';

export type StartupRefreshState = {
  status: 'idle' | 'running' | 'success' | 'partial' | 'disabled';
  completedAt: string | null;
  progress: number;
  label: string;
  issues: RefreshIssue[];
};

/** Przed nowym odświeżeniem pokazujemy wynik poprzedniego; inaczej po restarcie programu znikałaby informacja o brakach. */
export function refreshWithStoredReport(state: StartupRefreshState, report: RefreshReport | null): StartupRefreshState {
  if (!report || (state.status !== 'idle' && state.status !== 'disabled') || !report.issues.length) return state;
  return { ...state, status: isPartialRefresh(report.issues) ? 'partial' : state.status, completedAt: report.completedAt, issues: report.issues };
}

export function refreshErrorText(error: unknown): string {
  return error instanceof Error ? error.message : '';
}
