// Podsumowanie roku: jak będą wyglądały zeznania (PIT-37/36 osobno lub wspólnie, PIT-38), ile zostaje netto,
// terminy, formalności i dokumenty do zebrania.
import { useState } from 'react';
import { alpha, Alert, Box, Button, Card, CardContent, Checkbox, Chip, FormControlLabel, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { advisorHints, documentsChecklist, yearBalance, type AdvisorHint } from './advisorModel';
import { PIT_FREE_AMOUNT_MINOR, PIT_SCALE_2026 } from '@shared/pitScale';
import { annualReturnDeadline, annualReturnDeadlineLabel } from '@shared/taxDeadlines';
import { warsawToday } from '@shared/warsawToday';
import { fillHeightSx } from '../../ui/fillHeight';
import { TaxYearNotice } from '../taxFunding/TaxYearNotice';
import { Panel, signed, zl, type AdvisorData, type AdvisorView } from './TaxAdvisor';

const big = (v: string | null | undefined) => (v === null || v === undefined ? null : BigInt(v));
const sum = (xs: Array<bigint | null>) => xs.reduce<bigint>((n, v) => n + (v ?? 0n), 0n);

export function AdvisorSummary({ year, d, onBack, onOpen }: { year: number; d: AdvisorData; onBack: () => void; onOpen: (v: AdvisorView) => void }): JSX.Element {
  const r: any = d.report.data!;
  const people: any[] = r.people;
  const ready = people.length > 0 && people.every((p) => p.taxMinor !== null);
  const joint = d.pit37?.mode === 'JOINT';
  const refund = d.pit37?.refundMinor ?? null, pit38 = d.pit38.totalMinor, balance = yearBalance(refund, pit38);
  const forecasts = d.journey.data?.forecastCount ?? 0;
  const investors = d.adults.filter((p) => (d.byPerson[p.id] as any)?.rows?.some((x: any) => x.treatment === 'STANDARD'));
  const forms = [`PIT-37${joint ? ' wspólnie' : ''} (${people.map((p) => p.name).join(' i ')})`, ...investors.map((p) => `PIT-38 (${p.name})`)];
  const docs = documentsChecklist({ incomes: d.overview.data!.incomes as any, people: d.adults, settings: r.settings, hasStandardAccounts: Object.fromEntries(investors.map((p) => [p.id, true])), childrenCount: r.children?.count ?? 0 });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const col = (key: string) => people.map((p) => big(p[key]));
  const line = (label: string, values: Array<bigint | null>, total: bigint | null, opts: { strong?: boolean; sub?: boolean; neg?: boolean; color?: string; final?: boolean } = {}) => !opts.strong && values.every((v) => !v) && !total ? null : <TableRow key={label} sx={(t) => ({ '& td': { fontWeight: opts.strong ? 700 : 400, color: opts.sub ? 'text.secondary' : undefined, fontSize: opts.final ? 16 : undefined }, bgcolor: opts.final ? alpha(t.palette.success.main, 0.1) : undefined })}>
    <TableCell sx={{ whiteSpace: 'normal', fontSize: opts.sub ? 13 : 14 }}>{label}</TableCell>
    {values.map((v, i) => <TableCell key={i} align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{v === null ? '—' : `${opts.neg && v > 0n ? '−' : ''}${zl(v)}`}</TableCell>)}
    {people.length > 1 && <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', color: opts.color }}>{total === null ? '—' : `${opts.neg && total > 0n ? '−' : ''}${zl(total)}`}</TableCell>}
  </TableRow>;
  const section = (label: string) => <TableRow key={`s:${label}`}><TableCell colSpan={people.length + 1 + (people.length > 1 ? 1 : 0)} sx={{ bgcolor: 'action.hover', fontWeight: 700, fontSize: 12, letterSpacing: 0.3, color: 'text.secondary', py: 0.75 }}>{label}</TableCell></TableRow>;
  const deductions = people.map((p) => (big(p.ikzeDeductionMinor) ?? 0n) + (big(p.otherDeductionsMinor) ?? 0n));
  const health = sum(col('healthEstimateMinor')), social = sum(col('paidSocialMinor')), gross = sum(col('revenueMinor'));
  const householdTax = joint ? big(r.joint.taxMinor)! + sum(people.filter((p) => !r.joint.personIds.includes(p.personId)).map((p) => big(p.taxMinor))) : sum(col('taxMinor'));
  const hints = advisorHints({
    people: people.map((p) => ({ id: p.personId, name: p.name, baseMinor: big(p.baseMinor), taxMinor: big(p.taxMinor) })),
    householdTaxMinor: householdTax, pit38Minor: pit38, today: warsawToday(), paymentDeadline: annualReturnDeadline(year),
    mode: joint ? 'JOINT' : 'INDIVIDUAL', separateMinor: d.pit37?.separateMinor ?? null, jointMinor: d.pit37?.jointMinor ?? null, refundMinor: refund,
    forecasts, investors: investors.length, lossDeductionMinor: sum(investors.map((p) => big((d.byPerson[p.id] as any)?.pit38?.deductionMinor))),
    ikzeDeductionMinor: sum(col('ikzeDeductionMinor')), year, thresholdMinor: PIT_SCALE_2026.thresholdMinor, freeAmountMinor: PIT_FREE_AMOUNT_MINOR, formatZl: (m) => zl(m)
  });
  return <Stack spacing={2.5} sx={fillHeightSx} data-year-summary>
    <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={1} flexWrap="wrap">
      <Box><Button size="small" onClick={onBack} sx={{ ml: -1 }}>← Pulpit podatkowy</Button><Typography component="h2" sx={{ fontSize: 26, fontWeight: 700 }}>Podsumowanie roku {year}</Typography><Typography color="text.secondary">Tak będą wyglądały Wasze zeznania przy obecnych danych.</Typography></Box>
      <Button variant="outlined" onClick={() => window.print()}>Drukuj / PDF</Button>
    </Stack>
    {!ready && <Alert severity="warning" action={<Button onClick={() => onOpen(3)}>Pokaż, czego brakuje</Button>}>Zeznanie nie jest jeszcze policzone dla wszystkich osób. W kroku 3 przy każdym braku jest pole lub przycisk, który go naprawia.</Alert>}
    <TaxYearNotice year={year} />
    <Panel tone="good"><Stack direction={{ xs: 'column', md: 'row' }} gap={3} alignItems={{ md: 'center' }}>
      <Box sx={{ flex: 1 }}><Typography sx={{ fontSize: 18, fontWeight: 650 }}>Składacie {forms.length} {forms.length === 1 ? 'zeznanie' : 'zeznania'}: {forms.join(', ')}.</Typography>
        <Typography color="text.secondary">{refund === null ? 'PIT-37 nie jest jeszcze policzony.' : refund >= 0n ? `Urząd odda ${zl(refund)}` : `Dopłacicie ${zl(-refund)}`}{pit38 ? `, od inwestycji zapłacicie ${zl(pit38)}` : ''}. Termin: {annualReturnDeadlineLabel(year)}.{forecasts ? ` Wynik wstępny — ${forecasts} ${forecasts === 1 ? 'prognoza' : 'prognozy'}.` : ''}</Typography></Box>
      <Box><Typography variant="body2" color="text.secondary">PIT-37</Typography><Typography sx={{ fontSize: 24, fontWeight: 700, color: refund !== null && refund < 0n ? 'error.main' : 'success.main' }}>{refund === null ? '—' : signed(refund)}</Typography></Box>
      <Box><Typography variant="body2" color="text.secondary">PIT-38</Typography><Typography sx={{ fontSize: 24, fontWeight: 700, color: pit38 ? 'error.main' : undefined }}>{pit38 === null ? '—' : pit38 === 0n ? '0 zł' : signed(-pit38)}</Typography></Box>
      <Box sx={{ pl: { md: 3 }, borderLeft: { md: 1 }, borderColor: 'divider' }}><Typography variant="body2" color="text.secondary">Bilans</Typography><Typography sx={{ fontSize: 24, fontWeight: 700 }}>{balance === null ? '—' : signed(balance)}</Typography></Box>
    </Stack></Panel>
    {hints.length > 0 && <HintList hints={hints} />}

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', xl: 'minmax(0,1.35fr) minmax(0,1fr)' }, gap: 2.5 }}>
      <Stack spacing={2.5} sx={fillHeightSx}>
        <Card variant="outlined"><CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1}><Typography sx={{ fontSize: 17, fontWeight: 650 }}>PIT-37 — praca i zlecenia{joint ? ' (wspólnie)' : ''}</Typography>{forecasts > 0 && <Chip size="small" color="warning" label="szacunek z prognoz" />}</Stack>
          <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ mt: 1, minWidth: 520, '& td': { py: 1, whiteSpace: 'normal' }, '& td:not(:first-of-type), & th:not(:first-of-type)': { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }} data-pit37-table>
            <TableHead><TableRow><TableCell>Pozycja</TableCell>{people.map((p) => <TableCell key={p.personId} align="right">{p.name}</TableCell>)}{people.length > 1 && <TableCell align="right">Razem</TableCell>}</TableRow></TableHead>
            <TableBody>
              {section('Przychody')}
              {line('Przychód brutto', col('revenueMinor'), gross, { strong: true })}
              {line('w tym zwolnione — ulga dla młodych', col('exemptionMinor'), sum(col('exemptionMinor')), { sub: true })}
              {line('Koszty uzyskania przychodu', col('costsMinor'), sum(col('costsMinor')))}
              {line('Składki ZUS do odliczenia', col('socialMinor'), sum(col('socialMinor')))}
              {line('Dochód', col('incomeMinor'), sum(col('incomeMinor')), { strong: true })}
              {section('Odliczenia od dochodu')}
              {line('IKZE, internet, darowizny, inne', deductions, sum(deductions))}
              {line('Podstawa opodatkowania', col('baseMinor'), sum(col('baseMinor')), { strong: true })}
              {section('Podatek')}
              {!joint && line('Podatek według skali', col('taxBeforeChildMinor'), sum(col('taxBeforeChildMinor')))}
              {!joint && sum(col('childCreditMinor')) > 0n && line('Ulga na dzieci', col('childCreditMinor'), sum(col('childCreditMinor')), { neg: true })}
              {joint && <TableRow><TableCell>Podatek wspólnie: 2 × podatek od połowy ({zl(big(r.joint.halfBaseMinor))})</TableCell>{people.map((p) => <TableCell key={p.personId} align="right">—</TableCell>)}<TableCell align="right">{zl(big(r.joint.taxBeforeChildMinor))}</TableCell></TableRow>}
              {joint && BigInt(r.joint.childCreditMinor ?? '0') > 0n && <TableRow><TableCell>Ulga na dzieci</TableCell>{people.map((p) => <TableCell key={p.personId} align="right">—</TableCell>)}<TableCell align="right">−{zl(big(r.joint.childCreditMinor))}</TableCell></TableRow>}
              {joint ? <TableRow sx={{ '& td': { fontWeight: 700 } }}><TableCell>Podatek należny</TableCell>{people.map((p) => <TableCell key={p.personId} align="right">—</TableCell>)}<TableCell align="right">{zl(big(r.joint.taxMinor))}</TableCell></TableRow> : line('Podatek należny', col('taxMinor'), sum(col('taxMinor')), { strong: true })}
              {section('Rozliczenie z urzędem')}
              {line('Zaliczki pobrane przez płatników', col('advancesMinor'), sum(col('advancesMinor')), { strong: true })}
              {joint ? <TableRow sx={(t) => ({ '& td': { fontWeight: 700, fontSize: 16 }, bgcolor: alpha(t.palette.success.main, 0.1) })}><TableCell sx={{ color: 'success.main' }}>{refund !== null && refund < 0n ? 'Do dopłaty' : 'Zwrot z urzędu'}</TableCell>{people.map((p) => <TableCell key={p.personId} align="right">—</TableCell>)}<TableCell align="right" sx={{ color: 'success.main' }}>{refund === null ? '—' : zl(refund < 0n ? -refund : refund)}</TableCell></TableRow>
                : line('Zwrot (+) / dopłata (−)', col('refundMinor'), sum(col('refundMinor')), { strong: true, color: 'success.main', final: true })}
            </TableBody>
          </Table></Box>
          {people.length > 1 && d.pit37?.separateMinor !== null && d.pit37?.jointMinor !== null && <Panel tone="info" sx={{ mt: 1.5, p: 1.5 }}><Typography variant="body2">Rozliczenie osobno: razem {d.pit37!.separateMinor! < 0n ? 'dopłata' : 'zwrot'} {zl(d.pit37!.separateMinor! < 0n ? -d.pit37!.separateMinor! : d.pit37!.separateMinor!)}. Wspólnie: {zl(d.pit37!.jointMinor! < 0n ? -d.pit37!.jointMinor! : d.pit37!.jointMinor!)}. {d.pit37!.benefitMinor && d.pit37!.benefitMinor > 0n ? <b>Wspólne rozliczenie daje {zl(d.pit37!.benefitMinor)} więcej.</b> : 'Wspólne rozliczenie nic nie zmienia.'}</Typography></Panel>}
        </CardContent></Card>
        <Card variant="outlined"><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Ile zostaje z pracy</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', md: 'repeat(5,minmax(0,1fr))' }, gap: 1.5, mt: 1 }}>
            {([['Brutto', gross], ['Składki ZUS', -social], ['Zdrowotna (9%)', -health], ['PIT za rok', -householdTax], ['Netto po rozliczeniu', gross - social - health - householdTax]] as Array<[string, bigint]>).map(([l, v], i) => <Box key={l}><Typography variant="caption" color="text.secondary">{l}</Typography><Typography sx={{ fontSize: 19, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: i === 4 ? 'success.main' : undefined }}>{v < 0n ? `−${zl(-v)}` : zl(v)}</Typography></Box>)}
          </Box>
          <Typography variant="caption" color="text.secondary">Składka zdrowotna to szacunek 9% od brutto po składkach ZUS.</Typography>
        </CardContent></Card>
      </Stack>
      <Stack spacing={2.5} sx={fillHeightSx}>
        {investors.map((p) => { const b: any = d.byPerson[p.id]; const x = b.pit38; return <Card key={p.id} variant="outlined" data-pit38-summary><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>PIT-38 — inwestycje ({p.name})</Typography>
          {x.totalMinor === null ? <Alert severity="warning" sx={{ mt: 1 }} action={<Button onClick={() => onOpen(5)}>Krok 5</Button>}>PIT-38 nie jest jeszcze policzony.</Alert> : <Table size="small" data-pit38-table sx={{ mt: 1, width: '100%', minWidth: 0, tableLayout: 'auto', '& td': { maxWidth: 'none !important', overflow: 'visible !important', textOverflow: 'clip !important' }, '& td:first-of-type': { whiteSpace: 'normal !important', width: '100%' }, '& td:last-of-type': { whiteSpace: 'nowrap !important', fontVariantNumeric: 'tabular-nums', pl: 3 } }}><TableBody>
            {([['Przychód ze sprzedaży akcji i ETF', x.revenueMinor], ['Koszty: zakup partii (FIFO) i prowizje', x.costsMinor], ['Dochód', x.realizedGainMinor, true], ['Straty z lat ubiegłych', x.deductionMinor && x.deductionMinor !== '0' ? `-${x.deductionMinor}` : null], ['Podstawa', x.baseMinor, true], ['Podatek 19%', x.saleTaxMinor], ['Dywidendy zagraniczne', x.dividendTaxMinor], ['Do zapłaty', x.totalMinor, true]] as Array<[string, string | null, boolean?]>).filter(([, v]) => v !== null && v !== undefined).map(([l, v, s]) => <TableRow key={l} sx={{ '& td': { fontWeight: s ? 700 : 400 } }}><TableCell>{l}</TableCell><TableCell align="right">{String(v).startsWith('-') ? `−${zl(BigInt(String(v).slice(1)))}` : zl(BigInt(v!))}</TableCell></TableRow>)}
          </TableBody></Table>}
          <Typography variant="caption" color="text.secondary">Sprzedaże i dywidendy w IKE i IKZE nie wchodzą do PIT-38. Porównaj z PIT-8C od brokera.</Typography>
        </CardContent></Card>; })}
        <Card variant="outlined"><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Terminy i formalności</Typography>
          <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5, '& li': { mb: 0.5 } }}>
            <li><Typography variant="body2">Zeznania od 15 lutego do <b>{annualReturnDeadlineLabel(year)}</b> (e-PIT).</Typography></li>
            <li><Typography variant="body2">Zwrot z e-PIT zwykle w ciągu <b>45 dni</b>.</Typography></li>
            {(deductions.some((v) => v > 0n) || (r.children?.count ?? 0) > 0) && <li><Typography variant="body2">Do PIT-37 dołącz <b>PIT/O</b> (ulgi i odliczenia).</Typography></li>}
            {!!investors.length && <li><Typography variant="body2">Podatek z PIT-38 zapłać do {annualReturnDeadlineLabel(year)} na mikrorachunek podatkowy.</Typography></li>}
          </Box>
        </CardContent></Card>
        <Card variant="outlined"><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Dokumenty do zebrania</Typography>
          <Stack sx={{ mt: 0.5 }}>{docs.map((x) => <FormControlLabel key={x.id} control={<Checkbox checked={checked[x.id] ?? x.ready} onChange={(e) => setChecked({ ...checked, [x.id]: e.target.checked })} />} label={<Typography variant="body2">{x.label}</Typography>} />)}</Stack>
          {!docs.length && <Typography variant="body2" color="text.secondary">Dodaj zarobki w kroku 2, a pokażemy listę dokumentów.</Typography>}
        </CardContent></Card>
      </Stack>
    </Box>
  </Stack>;
}

const HINT_STYLE: Record<AdvisorHint['kind'], { label: string; color: (t: any) => string }> = {
  INFO: { label: 'informacja', color: (t) => t.palette.text.disabled },
  WARN: { label: 'uwaga', color: (t) => t.palette.error.main },
  SAVING: { label: 'oszczędność', color: (t) => t.palette.primary.main }
};

/** Podpowiedzi w 3 kolorach: szara kreska — informacja, czerwona — uwaga, granatowa — oszczędność. */
export function HintList({ hints }: { hints: AdvisorHint[] }): JSX.Element {
  return <Card variant="outlined" data-advisor-hints><CardContent>
    <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap">
      <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Podpowiedzi</Typography>
      <Stack direction="row" gap={1.5}>{(['WARN', 'SAVING', 'INFO'] as const).map((k) => <Stack key={k} direction="row" gap={0.5} alignItems="center"><Box sx={(t) => ({ width: 3, height: 12, borderRadius: 1, bgcolor: HINT_STYLE[k].color(t) })} /><Typography variant="caption" color="text.secondary">{HINT_STYLE[k].label}</Typography></Stack>)}</Stack>
    </Stack>
    <Stack spacing={1} sx={{ mt: 1.25 }}>
      {hints.map((h) => <Box key={h.id} data-hint={h.kind} sx={(t) => ({ pl: 1.5, py: 0.5, borderLeft: 3, borderColor: HINT_STYLE[h.kind].color(t) })}>
        <Typography variant="body2">{h.text}</Typography>
      </Box>)}
    </Stack>
  </CardContent></Card>;
}
