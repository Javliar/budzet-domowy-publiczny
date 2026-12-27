import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AccountDto } from '@shared/contracts';
import { TaxDeadlinesCard } from './PlanningPanels';

const account = (type: AccountDto['type'], taxTreatment: AccountDto['taxTreatment']) => ({ id: `${type}-${taxTreatment}`, name: 'Konto demo', type, isActive: true, taxTreatment }) as AccountDto;
const html = (accounts: AccountDto[], today: string) => renderToStaticMarkup(createElement(TaxDeadlinesCard, { accounts, today }));

describe('terminy podatkowe w Planerze', () => {
  it('bez kont inwestycyjnych tylko zeznanie roczne', () => {
    const h = html([account('CHECKING', 'STANDARD')], '2027-03-01');
    expect(h).toContain('data-deadline="PIT_ANNUAL"');
    expect(h).toContain('zostało 60 dni');
    expect(h).not.toContain('data-deadline="OKI"');
  });
  it('zamknięte konto OKI i maklerskie nadal pokazuje swoje terminy', () => {
    const closed = (t: AccountDto['taxTreatment'], closedOn: string) => ({ ...account('INVESTMENT', t), isActive: false, closedOn });
    const h = html([closed('OKI', '2027-01-01'), closed('STANDARD', '2027-01-01')], '2028-02-10');
    for (const id of ['PIT_8C', 'OKI']) expect(h).toContain(`data-deadline="${id}"`);
  });
  it('rachunek inwestycyjny OKI, IKE i zwykły maklerski dodają swoje terminy', () => {
    const h = html([account('INVESTMENT', 'OKI'), account('INVESTMENT', 'IKE'), account('INVESTMENT', 'STANDARD')], '2028-04-01');
    for (const id of ['PIT_ANNUAL', 'PIT_8C', 'IKE_IKZE', 'OKI']) expect(h).toContain(`data-deadline="${id}"`);
    expect(h).toContain('data-state="OPEN"');
  });
});
