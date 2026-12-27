import { describe, expect, it } from 'vitest';
import { explainRefreshFailure } from '@shared/refresh/refreshIssues';
import { refreshErrorText, refreshWithStoredReport, type StartupRefreshState } from './startupRefresh';

const state = (status: StartupRefreshState['status']): StartupRefreshState => ({ status, completedAt: '2026-12-20T08:00:00.000Z', progress: 0, label: '', issues: [] });
const report = (message: string) => ({ completedAt: '2026-12-23T08:00:00.000Z', issues: [explainRefreshFailure('PRICE', 'DEMA.WA', message)] });

describe('stan odświeżania po ponownym uruchomieniu', () => {
  it.each(['idle', 'disabled'] as const)('w stanie %s przypomina braki z poprzedniego odświeżenia', (status) => {
    expect(refreshWithStoredReport(state(status), report('fetch failed'))).toMatchObject({ status: 'partial', completedAt: '2026-12-23T08:00:00.000Z', issues: [{ subject: 'DEMA.WA' }] });
  });
  it('nie przykrywa trwającego ani zakończonego odświeżenia starym raportem', () => {
    for (const status of ['running', 'success', 'partial'] as const) expect(refreshWithStoredReport(state(status), report('fetch failed'))).toEqual(state(status));
  });
  it('sam oczekiwany brak nie zmienia stanu na częściowy, ale zostaje na liście', () => {
    expect(refreshWithStoredReport(state('idle'), { ...report(''), issues: [{ ...report('').issues[0]!, expected: true }] })).toMatchObject({ status: 'idle', issues: [{ expected: true }] });
  });
  it('bez raportu nic nie zmienia', () => { expect(refreshWithStoredReport(state('idle'), null)).toEqual(state('idle')); });
  it('odrzucenie bez treści daje pusty komunikat zamiast zgadywania', () => { expect(refreshErrorText({ kod: 1 })).toBe(''); });
});
