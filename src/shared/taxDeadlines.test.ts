import { describe, expect, it } from 'vitest';
import { annualReturnDeadline, annualReturnDeadlineLabel, polishHolidays, shiftToWorkday, taxDeadlines } from './taxDeadlines';

describe('terminy podatkowe', () => {
  it('święta ruchome i przesunięcie terminu na dzień roboczy', () => {
    expect(polishHolidays(2027).has('2027-03-29')).toBe(true); // Poniedziałek Wielkanocny 2027
    expect(polishHolidays(2027).has('2027-05-27')).toBe(true); // Boże Ciało 2027
    expect(shiftToWorkday('2028-04-30')).toBe('2028-05-02'); // niedziela → 1.05 święto → wtorek 2.05
    expect(shiftToWorkday('2027-04-30')).toBe('2027-04-30'); // piątek
    expect(shiftToWorkday('2026-02-28')).toBe('2026-03-02'); // sobota → poniedziałek
  });

  it('w grudniu: wpłaty IKE/IKZE wkrótce, zeznanie PIT i PIT-8C później, OKI tylko z kontem OKI', () => {
    const list = taxDeadlines('2026-12-12', { ike: true, ikze: true, broker: true });
    expect(list.map((d) => d.id)).toEqual(['IKE_IKZE', 'PIT_8C', 'PIT_ANNUAL']);
    expect(list[0]).toMatchObject({ state: 'SOON', to: '2026-12-31', daysLeft: 19 });
    expect(list.find((d) => d.id === 'PIT_8C')).toMatchObject({ title: 'PIT-8C od brokera za 2026 r.', state: 'SOON', to: '2027-03-01' }); // 28.02.2027 to niedziela
    expect(list.find((d) => d.id === 'PIT_ANNUAL')).toMatchObject({ title: 'Zeznanie roczne PIT za 2026 r.', from: '2027-02-15', to: '2027-04-30' });
  });

  it('w trakcie okna zeznania i po jego końcu', () => {
    expect(taxDeadlines('2027-03-01', {})[0]).toMatchObject({ id: 'PIT_ANNUAL', state: 'OPEN', daysLeft: 60 });
    expect(taxDeadlines('2027-05-01', {})[0]).toMatchObject({ title: 'Zeznanie roczne PIT za 2027 r.', to: '2028-05-02', state: 'LATER' });
  });

  it('termin OKI przesunięty z Bożego Ciała i soboty', () => {
    expect(taxDeadlines('2029-06-01', { oki: true }).find((d) => d.id === 'OKI')).toMatchObject({ to: '2029-06-01', state: 'OPEN', daysLeft: 0 });
    expect(taxDeadlines('2031-04-01', { oki: true }).find((d) => d.id === 'OKI')!.to).toBe('2031-06-02');
  });

  it('konto zamknięte w roku, którego dotyczy termin, nadal daje PIT-8C i OKI', () => {
    const ids = (today: string, closed: string) => taxDeadlines(today, { brokerClosedOn: closed, okiClosedOn: closed }).map((d) => d.id).sort();
    expect(ids('2028-02-10', '2027-01-01')).toEqual(['OKI', 'PIT_8C', 'PIT_ANNUAL']);
    expect(ids('2028-02-10', '2026-12-31')).toEqual(['PIT_ANNUAL']);
    // Po terminie PIT-8C za 2027 r. konto zamknięte w 2027 r. już go nie pokazuje.
    expect(ids('2028-03-10', '2027-05-05')).toEqual(['OKI', 'PIT_ANNUAL']);
  });

  it('OKI z kontem OKI', () => {
    expect(taxDeadlines('2028-04-01', { oki: true }).map((d) => [d.id, d.state])).toEqual([['PIT_ANNUAL', 'OPEN'], ['OKI', 'OPEN']]);
  });
});

describe('termin zeznania rocznego', () => {
  it('30 kwietnia, a gdy wypada w dzień wolny, najbliższy dzień roboczy', () => {
    expect(annualReturnDeadline(2026)).toBe('2027-04-30');
    expect(annualReturnDeadline(2027)).toBe('2028-05-02');
    expect(annualReturnDeadlineLabel(2027)).toBe('2 maja 2028');
  });
});
