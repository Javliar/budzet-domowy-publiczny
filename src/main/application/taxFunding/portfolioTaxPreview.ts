import { decimalUnits, max0, quantityScale, roundPln } from './capitalEngine';

export type TaxSaleOption = { id: string; label: string; quantityUnits: string; valueMinor: string | null; lots: Array<{ quantity: string; cost: string }>; reason: string | null };
/** Hypothetical sale only. Uses validated tax lots, never portfolio average purchase prices. */
export function simulateTaxSales(options: TaxSaleOption[], selections: Array<{ id: string; quantity: string; feesMinor: string }>, gainMinor: string, requestedLossMinor: string, baselineTaxMinor: string | null) {
  if (baselineTaxMinor === null) throw new Error('Najpierw uzupełnij roczną ewidencję PIT-38. Bez niej nie oszacujemy zmiany podatku.');
  if (!selections.length || new Set(selections.map(s => s.id)).size !== selections.length) throw new Error('Wybierz co najmniej jedną pozycję, każdą tylko raz.');
  const rows = selections.map(s => {
    const option = options.find(o => o.id === s.id);
    if (!option || option.reason || option.valueMinor === null) throw new Error(option?.reason ?? 'Brak pełnej, aktualnej wyceny pozycji.');
    const quantity = decimalUnits(s.quantity), total = BigInt(option.quantityUnits);
    if (quantity <= 0n || quantity > total) throw new Error('Ilość do sprzedaży musi być dodatnia i nie może przekraczać posiadanych akcji.');
    if (!/^\d{1,16}$/.test(s.feesMinor)) throw new Error('Podaj nieujemną prowizję w PLN.');
    let left = quantity, cost = 0n;
    for (const lot of option.lots) {
      const q = BigInt(lot.quantity), take = left < q ? left : q;
      if (take > 0n) cost += take === q ? BigInt(lot.cost) : BigInt(lot.cost) * take / q;
      left -= take;
      if (!left) break;
    }
    if (left) throw new Error('Brakuje udokumentowanych partii zakupu.');
    const revenue = (BigInt(option.valueMinor) * quantity + total / 2n) / total;
    const fees = BigInt(s.feesMinor);
    if (fees > revenue) throw new Error('Prowizja przekracza wartość sprzedaży.');
    return { id: s.id, label: option.label, quantity: s.quantity, revenueMinor: String(revenue), costMinor: String(cost + fees), gainMinor: String(revenue - cost - fees) };
  });
  const extraGain = rows.reduce((sum, r) => sum + BigInt(r.gainMinor), 0n);
  const gainAfter = BigInt(gainMinor) + extraGain;
  const taxAfter = roundPln(roundPln(max0(gainAfter - BigInt(requestedLossMinor))) * 19n / 100n);
  return { rows, extraGainMinor: String(extraGain), gainAfterMinor: String(gainAfter), taxBeforeMinor: baselineTaxMinor, taxAfterMinor: String(taxAfter), taxChangeMinor: String(taxAfter - BigInt(baselineTaxMinor)), solidarityReview: max0(gainAfter) > 100000000n };
}

export const displayTaxQuantity = (units: string) => {
  const q = BigInt(units);
  return `${q / quantityScale}${q % quantityScale ? `.${String(q % quantityScale).padStart(8, '0').replace(/0+$/, '')}` : ''}`;
};
