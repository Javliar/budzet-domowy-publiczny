import { describe, expect, it } from 'vitest';
import { isPensionReturnText } from './pensionReturn';

describe('isPensionReturnText', () => {
  it('rozpoznaje opisy zwrotu z IKE/IKZE u różnych brokerów', () => {
    for (const t of ['IKE return partial', 'IKZE return', 'Zwrot z IKE', 'Wypłata środków IKZE', 'IKE withdrawal', 'ike payout'])
      expect(isPensionReturnText(t), t).toBe(true);
  });
  it('nie myli z wpłatą, prowizją ani słowem zawierającym „ike”', () => {
    for (const t of ['IKE deposit', 'IKZE wpłata', 'Zwrot prowizji IKE', 'Zwrot podatku IKE', 'IKZE interest return', 'Zwrot odsetek IKE', 'return', 'Bike return', 'Strike return', '', null, undefined])
      expect(isPensionReturnText(t as string), String(t)).toBe(false);
  });
});
