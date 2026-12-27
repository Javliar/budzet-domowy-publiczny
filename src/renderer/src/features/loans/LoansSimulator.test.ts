import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { summarize } from '../../../../main/application/loans/LoanService';
import type { LoanDto } from '@shared/loans';
import { SimulatorSection } from './LoansTab';

const dto: LoanDto = { id: 'l1', name: 'Hipoteka', lender: null, kind: 'MORTGAGE', principalMinor: '30000000', currency: 'PLN', startDate: null, firstPaymentDate: '2030-01-10', termMonths: 300, annualRateBps: 720, installmentType: 'ANNUITY', paymentAccountId: null, liabilityId: null, note: null, events: [] };
const loan = summarize(dto, '2026-12-06');
const html = (initial?: Parameters<typeof SimulatorSection>[0]['initial']) => renderToStaticMarkup(createElement(SimulatorSection, { loan, initial })).replace(/\u00a0|\u202f/g, ' ');

describe('ekran symulatora kredytu', () => {
  it('bez nadpłaty pokazuje tabelę raty przy innym oprocentowaniu, a nie wariantów', () => {
    const h = html();
    expect(h).toContain('data-loan-rate-stress');
    expect(h).toContain('2158,77 zł'); // pl-PL nie grupuje liczb 4-cyfrowych
    expect(h).toContain('+1 pp');
    expect(h).not.toContain('data-loan-variants');
  });
  it('z nadpłatą pokazuje oba warianty, opłaty i cel', () => {
    const h = html({ oneOff: '10000', oneOffDate: '2030-12-10', monthly: '500', fee: '1', feeFixed: '20', target: '2044-12' });
    expect(h).toContain('data-loan-variants');
    expect(h).toContain('Krótszy okres');
    expect(h).toContain('Niższa rata');
    expect(h).toContain('data-loan-goal');
  });
});
