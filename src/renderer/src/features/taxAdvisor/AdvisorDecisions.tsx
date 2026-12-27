// Krok 6 doradcy: decyzje „co jeśli” z kwotami (także częściowymi) i ich wpływ na każdy podatek osobno.
import { useMemo, useState, type ReactNode } from 'react';
import { alpha, Alert, Box, Button, Card, CardContent, Checkbox, Chip, MenuItem, Slider, Stack, TextField, Typography, useTheme } from '@mui/material';
import { PIT_FREE_AMOUNT_MINOR, PIT_SCALE_2026 } from '@shared/pitScale';
import { isYearClosed } from '@shared/taxDeadlines';
import { warsawToday } from '@shared/warsawToday';
import { childReliefState, decisionEffects } from './advisorModel';
import { trpc } from '../../trpc';
import { Panel, Title, signed, zl, type AdvisorData } from './TaxAdvisor';

const big = (v: string | null | undefined) => (v === null || v === undefined ? null : BigInt(v));
const zlNum = (minor: bigint) => Number(minor / 100n);
const POS_GRID = '32px minmax(0,1.6fr) repeat(3, minmax(104px,1fr))';

export function AdvisorDecisions({ year, d }: { year: number; d: AdvisorData }): JSX.Element {
  const candidates = d.adults.filter((p) => (d.byPerson[p.id]?.rows ?? []).length > 0);
  const [personId, setPersonId] = useState(candidates[0]?.id ?? d.adults[0]?.id ?? '');
  const p = d.adults.find((x) => x.id === personId);
  const b: any = p ? d.byPerson[p.id] : undefined;
  return <>
    <Title title="Decyzje: co jeśli…" lead="Zaznacz, co rozważasz, i ustaw kwotę. Pokażemy, jak zmieni się każdy podatek osobno i ile pieniędzy będziesz mieć do dyspozycji. To symulacja, nie rekomendacja inwestycyjna." />
    {candidates.length > 1 && <TextField select size="small" label="Czyje rachunki" value={personId} onChange={(e) => setPersonId(e.target.value)} sx={{ mb: 2, minWidth: 220 }}>{candidates.map((x) => <MenuItem key={x.id} value={x.id}>{x.name}</MenuItem>)}</TextField>}
    {!b ? <Alert severity="info">Brak rachunków inwestycyjnych, IKE ani IKZE do symulacji — oznacz je w Ustawieniach → Konta.</Alert> : <Decisions key={personId} year={year} d={d} person={p} b={b} />}
  </>;
}

function Decisions({ year, d, person, b }: { year: number; d: AdvisorData; person: any; b: any }): JSX.Element {
  const theme = useTheme();
  const rows: any[] = b.rows;
  const standard = rows.filter((r) => r.treatment === 'STANDARD' && r.valueMinor);
  const portfolio = trpc.finance.portfolioSummary.useQuery(undefined, { refetchOnWindowFocus: false });
  const rate = (c: string) => (c === 'PLN' ? 1 : portfolio.data?.fxRatesPln?.find((x) => x.currency === c)?.rate ?? null);
  const toPln = (m: { amountMinor: string; currency: string } | null | undefined) => { if (!m) return null; const r = rate(m.currency); return r === null ? null : BigInt(Math.round(Number(m.amountMinor) * r)); };
  const positions = useMemo(() => (portfolio.data?.positions ?? []).filter((p: any) => p.status === 'OPEN' && standard.some((r) => r.accountId === p.accountId)).flatMap((p: any) => {
    const value = toPln(p.value), pnl = toPln(p.pnl);
    if (value === null || pnl === null || value <= 0n) return [];
    return [{ id: p.id as string, label: `${p.name ?? p.ticker} (${p.ticker})`, account: standard.find((r) => r.accountId === p.accountId)?.name ?? '', value, pnl }];
    // Najpierw strata (obniża PIT-38), potem najmniejszy zysk: porządek faktów, nie porada.
  }).sort((a, b) => a.pnl < b.pnl ? -1 : a.pnl > b.pnl ? 1 : 0), [portfolio.data, standard]);
  const losses = positions.filter((p) => p.pnl < 0n);
  const lossTotal = 0n;
  const ike = rows.filter((r) => r.treatment === 'IKE' && r.valueMinor && BigInt(r.valueMinor) > 0n);
  const ikzeValue = rows.filter((r) => r.treatment === 'IKZE' && r.valueMinor).reduce((n, r) => n + BigInt(r.valueMinor), 0n);
  const closed = isYearClosed(year, warsawToday());
  const ikzeLeft = closed || b.limits.ikzeMinor === null ? 0n : BigInt(b.limits.ikzeMinor) - BigInt(b.limits.ikzePaidMinor);
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [amount, setAmount] = useState<Record<string, number>>({ ikzeTop: zlNum(ikzeLeft > 0n ? ikzeLeft : 0n), ikzeOut: zlNum(ikzeValue), ...Object.fromEntries(ike.map((r) => [`ike:${r.accountId}`, zlNum(BigInt(r.valueMinor) / 4n)])) });
  const amountOf = (id: string, max: bigint) => amount[id] ?? zlNum(max);
  const joint = d.pit37?.mode === 'JOINT' && d.report.data!.joint.personIds.includes(person.id);
  const baseMinor = big(b.pitScale.baseMinor), pairBase = big(b.pitScale.joint?.pairBaseMinor);
  const refund = d.pit37?.refundMinor ?? null;
  const children = childReliefState(d.report.data!, person.id, joint);
  const ready = baseMinor !== null && refund !== null;
  const minor = (id: string) => (on[id] ? BigInt(Math.round(amount[id] ?? 0)) * 100n : 0n);
  const fx = useMemo(() => ready ? decisionEffects({
    joint, baseMinor: baseMinor!, pairBaseMinor: pairBase, age: b.age, refundMinor: refund!, pit38Minor: d.pit38.totalMinor ?? 0n,
    realizedGainMinor: BigInt(b.pit38.realizedGainMinor ?? '0'), deductionMinor: BigInt(b.pit38.deductionMinor ?? '0'), saleTaxMinor: BigInt(b.pit38.saleTaxMinor ?? '0'),
    ikzeTopUpMinor: minor('ikzeTop'), ikzeOutMinor: minor('ikzeOut'),
    ike: ike.map((r) => ({ valueMinor: BigInt(r.valueMinor), contributionsMinor: big(r.contributionsMinor), amountMinor: minor(`ike:${r.accountId}`) })),
    sales: positions.filter((p) => on[`pos:${p.id}`]).map((p) => ({ valueMinor: p.value, unrealizedMinor: p.pnl, amountMinor: BigInt(Math.round(amountOf(`pos:${p.id}`, p.value))) * 100n })),
    harvestLossMinor: 0n, harvestValueMinor: 0n, children
  }) : null, [ready, on, amount, joint, baseMinor, pairBase, refund, positions, d.report.data]);

  const toggle = (id: string) => setOn({ ...on, [id]: !on[id] });
  const setA = (id: string, v: number) => setAmount({ ...amount, [id]: Math.max(0, Math.round(v)) });
  const effectOf = (id: string): bigint | null => {
    if (!ready) return null;
    const single = decisionEffects({ joint, baseMinor: baseMinor!, pairBaseMinor: pairBase, age: b.age, refundMinor: refund!, pit38Minor: d.pit38.totalMinor ?? 0n, realizedGainMinor: BigInt(b.pit38.realizedGainMinor ?? '0'), deductionMinor: BigInt(b.pit38.deductionMinor ?? '0'), saleTaxMinor: 0n,
      ikzeTopUpMinor: id === 'ikzeTop' ? BigInt(amount.ikzeTop ?? 0) * 100n : 0n, ikzeOutMinor: id === 'ikzeOut' ? BigInt(amount.ikzeOut ?? 0) * 100n : 0n,
      ike: ike.map((r) => ({ valueMinor: BigInt(r.valueMinor), contributionsMinor: big(r.contributionsMinor), amountMinor: id === `ike:${r.accountId}` ? BigInt(amount[id] ?? 0) * 100n : 0n })),
      sales: positions.filter((p) => id === `pos:${p.id}`).map((p) => ({ valueMinor: p.value, unrealizedMinor: p.pnl, amountMinor: BigInt(Math.round(amountOf(id, p.value))) * 100n })),
      harvestLossMinor: 0n, harvestValueMinor: 0n, children });
    return single.d37 + single.d38 + single.inst;
  };

  if (!ready) return <Alert severity="warning">Najpierw uzupełnij kroki 1–3 (dane, zarobki, potwierdzenia) — bez wyniku PIT-37 nie pokażemy wpływu decyzji.</Alert>;
  const decisions: Array<{ id: string; title: string; text: string; max: bigint; warn?: string; note?: string; show: boolean }> = [
    { id: 'ikzeTop', title: `Dopłać do IKZE`, text: 'do 31 grudnia · obniża PIT-37', max: ikzeLeft > 0n ? ikzeLeft : 0n, show: ikzeLeft > 0n },
    ...ike.map((r) => ({ id: `ike:${r.accountId}`, title: `Wypłać z ${r.name}`, text: '19% od części zysku · pobiera instytucja', max: BigInt(r.valueMinor), note: r.contributionsWarnings?.length ? 'Suma wpłat może być za niska (przeniesienie z innej instytucji lub wcześniejsza wypłata) — podatek może być zawyżony. Wpisz sumę wpłat z zestawienia w kroku 4.' : undefined, show: true })),
    { id: 'ikzeOut', title: 'Wypłać z IKZE', text: b.age !== null && b.age >= 65 ? 'po 65 r.ż.: 10% ryczałtu' : 'kwota doliczana do PIT-37 według skali', max: ikzeValue, warn: b.age !== null && b.age >= 65 ? undefined : 'Przed 65. r.ż. zwrot obejmuje cały rachunek — część to wariant poglądowy (ile mieści się w progu).', show: ikzeValue > 0n }
  ].filter((x) => x.show);
  const fxv = fx!;
  const T = PIT_SCALE_2026.thresholdMinor * (joint ? 2n : 1n), FREE = PIT_FREE_AMOUNT_MINOR * (joint ? 2n : 1n), scaleMax = T * 125n / 100n;
  const pct = (n: bigint) => Math.min(100, Number(n * 10000n / scaleMax) / 100);
  const tip = on.ikzeOut ? 'Wypłata z IKZE przed 65. rokiem życia dolicza kwotę do PIT-37. Jeśli potrzebujesz gotówki, zwykle tańsze jest IKE albo sprzedaż na zwykłym koncie — najpierw pozycji ze stratą.'
    : on.sale ? 'Przy sprzedaży części pozycji podatek liczymy proporcjonalnie do zysku w sprzedawanej kwocie. Pozycje ze stratą obniżają podatek od zysków.'
    : 'Ustaw kwoty suwakami — wszystkie podatki przeliczą się od razu.';
  return <Stack spacing={2} data-decisions>
    {closed && <Alert severity="info">Rok {year} jest zamknięty. Wpłaty i sprzedaże zrobione teraz trafią do rozliczenia za {warsawToday().slice(0, 4)}, więc wybierz ten rok, żeby zobaczyć ich wpływ.</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', xl: 'repeat(2,minmax(0,1fr))' }, gap: 1.25 }}>{decisions.map((x) => {
      const sel = !!on[x.id], eff = effectOf(x.id) ?? 0n;
      return <Box key={x.id} data-decision={x.id} sx={(t) => ({ p: 1.5, borderRadius: 2.5, border: 2, borderColor: sel ? 'primary.main' : 'divider', bgcolor: sel ? alpha(t.palette.primary.main, 0.04) : 'background.paper' })}>
        <Stack direction="row" gap={1} alignItems="flex-start">
          <Checkbox checked={sel} onChange={() => toggle(x.id)} sx={{ p: 0.25 }} inputProps={{ 'aria-label': x.title }} />
          <Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={650} variant="body2">{x.title}</Typography><Typography variant="caption" color="text.secondary">{x.text}</Typography></Box>
          <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'nowrap', color: eff < 0n ? 'success.main' : eff > 0n ? 'error.main' : 'text.secondary' }}>{eff === 0n ? '—' : signed(eff)}</Typography>
        </Stack>
        {x.note && <Typography variant="caption" color="warning.main" display="block" sx={{ pl: 4.5, mt: 0.5 }} data-decision-note>{x.note}</Typography>}
        {sel && x.max > 0n && <Box sx={{ pl: 4.5, mt: 0.5 }}>
          <Stack direction="row" justifyContent="space-between"><Typography variant="body2">Kwota: <b>{zl(BigInt(amount[x.id] ?? 0) * 100n)}</b></Typography><Typography variant="caption" color="text.secondary">z {zl(x.max)}</Typography></Stack>
          <Slider size="small" value={amount[x.id] ?? 0} min={0} max={zlNum(x.max)} step={zlNum(x.max) > 20000 ? 500 : 100} onChange={(_, v) => setA(x.id, v as number)} aria-label={`${x.title} — kwota`} />
          <Stack direction="row" gap={1}><Button size="small" onClick={() => setA(x.id, Math.round(zlNum(x.max) / 2 / 100) * 100)}>połowa</Button><Button size="small" onClick={() => setA(x.id, zlNum(x.max))}>całość</Button><TextField size="small" value={String(amount[x.id] ?? 0)} onChange={(e) => setA(x.id, Math.min(zlNum(x.max), Number(e.target.value.replace(/\s/g, '').replace(',', '.')) || 0))} inputProps={{ inputMode: 'decimal', 'aria-label': `${x.title} — kwota w złotych` }} sx={{ width: 120, ml: 'auto' }} /></Stack>
          {x.warn && BigInt(amount[x.id] ?? 0) * 100n < x.max && <Typography variant="caption" color="warning.main" display="block">{x.warn}</Typography>}
        </Box>}
      </Box>;
    })}</Box>
    {!decisions.length && !positions.length && <Alert severity="info">Brak decyzji do symulacji dla tej osoby.</Alert>}
    {!!positions.length && <Card variant="outlined" data-sale-positions><CardContent>
      <Typography fontWeight={650}>Sprzedaż pozycji na zwykłym koncie</Typography>
      <Typography variant="body2" color="text.secondary">Zaznacz spółki i ustaw kwotę. Kolejność: od największej straty (obniża PIT-38) do największego zysku. To uporządkowanie faktów, nie porada inwestycyjna.</Typography>
      <Box sx={{ overflowX: 'auto', mt: 1.25 }}><Box sx={{ minWidth: 560 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: POS_GRID, gap: 1, px: 1.25, pb: 0.75, fontSize: 12, fontWeight: 600, color: 'text.secondary', borderBottom: 1, borderColor: 'divider' }}><span /><span>Spółka i rachunek</span><Box sx={{ textAlign: 'right' }}>Wartość</Box><Box sx={{ textAlign: 'right' }}>Wynik</Box><Box sx={{ textAlign: 'right' }}>Wpływ na podatek</Box></Box>
      <Stack spacing={0.75} sx={{ mt: 0.75 }}>{positions.map((p) => { const id = `pos:${p.id}`, sel = !!on[id], eff = effectOf(id) ?? 0n; return <Box key={p.id} data-sale-position sx={(t) => ({ px: 1.25, py: 0.75, borderRadius: 2, border: 1, borderColor: sel ? 'primary.main' : 'divider', bgcolor: sel ? alpha(t.palette.primary.main, 0.04) : 'transparent' })}>
        <Box sx={{ display: 'grid', gridTemplateColumns: POS_GRID, gap: 1, alignItems: 'center', fontVariantNumeric: 'tabular-nums' }}>
          <Checkbox size="small" checked={sel} onChange={() => toggle(id)} sx={{ p: 0.25 }} inputProps={{ 'aria-label': `Sprzedaj ${p.label}` }} />
          <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={650} sx={{ overflowWrap: 'anywhere' }}>{p.label}</Typography><Typography variant="caption" color="text.secondary" noWrap display="block">{p.account}{p.pnl < 0n ? ' · strata obniży PIT-38' : ''}</Typography></Box>
          <Typography variant="body2" align="right">{zl(p.value)}</Typography>
          <Typography variant="body2" align="right" sx={{ color: p.pnl < 0n ? 'error.main' : 'success.main', fontWeight: 600 }}>{signed(p.pnl)}</Typography>
          <Typography variant="body2" align="right" sx={{ fontWeight: 700, color: eff < 0n ? 'success.main' : eff > 0n ? 'error.main' : 'text.secondary' }}>{eff === 0n ? '—' : signed(eff)}</Typography>
        </Box>
        {sel && <Stack direction="row" gap={1.5} alignItems="center" sx={{ pl: 4.5 }}><Slider size="small" value={amountOf(id, p.value)} min={0} max={zlNum(p.value)} step={zlNum(p.value) > 20000 ? 500 : 50} onChange={(_, v) => setA(id, v as number)} aria-label={`${p.label} — kwota sprzedaży`} sx={{ flex: 1 }} /><Typography variant="body2" sx={{ minWidth: 150, textAlign: 'right' }}>{zl(BigInt(Math.round(amountOf(id, p.value))) * 100n)} z {zl(p.value)}</Typography></Stack>}
      </Box>; })}</Stack></Box></Box>
      {losses.length > 0 && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Sprzedaż i natychmiastowe odkupienie tylko dla korzyści podatkowej może zostać zakwestionowane (art. 119a Ordynacji podatkowej).</Typography>}
    </CardContent></Card>}

    {fxv.childLimitCrossed && fxv.childLossMinor > 0n && <Alert severity="warning" data-decision-child-limit>Ta wypłata z IKZE podnosi dochód ponad limit przy jednym dziecku, więc przepada ulga na dziecko: {zl(fxv.childLossMinor)}. Wynik poniżej już to uwzględnia.</Alert>}
    <BalanceCards fx={fxv} anyOn={Object.values(on).some(Boolean)} />

    <Card variant="outlined"><CardContent data-decision-bracket>
      <Stack direction="row" justifyContent="space-between" gap={1} flexWrap="wrap"><Typography fontWeight={650}>Próg podatkowy — {joint ? 'wspólnie (łączny dochód pary)' : person.name}</Typography><Typography variant="body2" color="text.secondary">kwota wolna {zl(FREE)} · 32% od {zl(T)}</Typography></Stack>
      <Box sx={{ position: 'relative', mt: 3.5 }}>
        <Box sx={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden' }}><Box sx={{ width: `${pct(FREE)}%`, bgcolor: alpha(theme.palette.text.disabled, 0.25) }} /><Box sx={{ width: `${pct(T) - pct(FREE)}%`, bgcolor: alpha(theme.palette.success.main, 0.22) }} /><Box sx={{ flex: 1, bgcolor: alpha(theme.palette.warning.main, 0.22) }} /></Box>
        <Box sx={{ position: 'absolute', top: 0, left: 0, height: 14, width: `${pct(fxv.baseAfterMinor)}%`, bgcolor: 'primary.main', borderRadius: 7, transition: 'width .25s' }} />
        <Typography variant="caption" fontWeight={700} sx={{ position: 'absolute', top: -22, left: `${pct(fxv.baseAfterMinor)}%`, transform: pct(fxv.baseAfterMinor) < 8 ? 'none' : pct(fxv.baseAfterMinor) > 92 ? 'translateX(-100%)' : 'translateX(-50%)', whiteSpace: 'nowrap' }}>{zl(fxv.baseAfterMinor)}</Typography>
      </Box>
      <Typography variant="body2" sx={{ mt: 1.5 }}>{fxv.baseAfterMinor > T ? `Próg przekroczony o ${zl(fxv.baseAfterMinor - T)} — nadwyżka po 32%.` : `Do progu 32% brakuje ${zl(T - fxv.baseAfterMinor)}${joint ? ' łącznego dochodu pary' : ''}.`}</Typography>
    </CardContent></Card>
    <Panel tone="info"><Typography variant="body2"><b>Wskazówka:</b> {tip}</Typography></Panel>
    <Typography variant="caption" color="text.secondary">Sprzedaż: wynik liczony proporcjonalnie ze średniej ceny zakupu; w PIT-38 obowiązuje FIFO po kursach NBP. Wypłata IKE: 19% od zysku od założenia rachunku. To symulacja na danych z aplikacji, nie porada podatkowa ani rekomendacja transakcji.</Typography>
  </Stack>;
}

type Fx = ReturnType<typeof decisionEffects>;
const refundText = (v: bigint) => v >= 0n ? <>zwrot z urzędu <b>{zl(v)}</b></> : <>dopłata do urzędu <b>{zl(-v)}</b></>;

/** Bilans w trzech zdaniach: bez decyzji, po decyzjach, ile pieniędzy trafi do Ciebie. */
function BalanceCards({ fx, anyOn }: { fx: Fx; anyOn: boolean }): JSX.Element {
  const card = (title: string, tone: 'neutral' | 'primary' | 'success', children: ReactNode, attr: string) => <Box {...{ [attr]: true }} sx={(t) => ({ p: 2, borderRadius: 3, border: 1, borderColor: tone === 'neutral' ? 'divider' : tone === 'primary' ? alpha(t.palette.primary.main, 0.4) : alpha(t.palette.success.main, 0.45), bgcolor: tone === 'neutral' ? 'background.paper' : tone === 'primary' ? alpha(t.palette.primary.main, 0.04) : alpha(t.palette.success.main, 0.06) })}>
    <Typography variant="caption" sx={{ fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: 'text.secondary' }}>{title}</Typography>
    <Box sx={{ mt: 0.75 }}>{children}</Box>
  </Box>;
  const line = (label: ReactNode, value: ReactNode, strong = false) => <Stack direction="row" justifyContent="space-between" gap={1} sx={{ py: 0.35, fontWeight: strong ? 700 : 400, fontVariantNumeric: 'tabular-nums' }}><Typography variant="body2" fontWeight="inherit">{label}</Typography><Typography variant="body2" fontWeight="inherit" sx={{ whiteSpace: 'nowrap' }}>{value}</Typography></Stack>;
  const diff = fx.after.balance - fx.before.balance;
  return <Box data-balance sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'repeat(3,minmax(0,1fr))' }, gap: 1.25 }}>
    {card('Jeśli nic nie zrobisz', 'neutral', <>
      <Typography variant="body2" sx={{ mb: 0.75 }}>PIT-37: {refundText(fx.before.refund)}{fx.before.pit38 > 0n ? <>, PIT-38: zapłacisz <b>{zl(fx.before.pit38)}</b></> : null}.</Typography>
      {line('Bilans z urzędem', signed(fx.before.balance), true)}
    </>, 'data-balance-before')}
    {card('Po Twoich decyzjach', 'primary', anyOn ? <>
      <Typography variant="body2" sx={{ mb: 0.75 }}>PIT-37: {refundText(fx.after.refund)}{fx.after.pit38 > 0n ? <>, PIT-38: zapłacisz <b>{zl(fx.after.pit38)}</b></> : null}{fx.after.inst > 0n ? <>, instytucja pobierze <b>{zl(fx.after.inst)}</b> przy wypłacie</> : null}.</Typography>
      {line('Bilans podatków', signed(fx.after.balance), true)}
      {line('Zmiana względem „nic nie robię”', <Box component="span" sx={{ color: diff === 0n ? 'text.secondary' : diff > 0n ? 'success.main' : 'error.main' }}>{diff === 0n ? 'bez zmian' : signed(diff)}</Box>)}
    </> : <Typography variant="body2" color="text.secondary">Zaznacz decyzję powyżej — tu zobaczysz nowy zwrot, PIT-38 i podatek pobrany przez instytucję.</Typography>, 'data-balance-after')}
    {card('Pieniądze do Twojej dyspozycji', 'success', anyOn ? <>
      {fx.withdrawnMinor > 0n && line('Wypłacasz i sprzedajesz', zl(fx.withdrawnMinor))}
      {fx.paidInMinor > 0n && line('Wpłacasz na IKZE', '−' + zl(fx.paidInMinor))}
      {line(fx.taxChangeMinor >= 0n ? 'Podatki od tych decyzji' : 'Oszczędzasz na podatku', fx.taxChangeMinor >= 0n ? '−' + zl(fx.taxChangeMinor) : '+' + zl(-fx.taxChangeMinor))}
      <Box sx={{ borderTop: 1, borderColor: 'divider', mt: 0.5, pt: 0.5 }}>{line(fx.netCashMinor >= 0n ? 'Trafi do Ciebie na rękę' : 'Realny koszt dla Ciebie', zl(fx.netCashMinor >= 0n ? fx.netCashMinor : -fx.netCashMinor), true)}</Box>
      {fx.paidInMinor > 0n && fx.withdrawnMinor === 0n && <Typography variant="caption" color="text.secondary">Wpłata zostaje Twoja na IKZE — koszt po uldze to tylko różnica.</Typography>}
    </> : <Typography variant="body2" color="text.secondary">Ustaw kwotę wypłaty lub sprzedaży — policzymy, ile zostanie po wszystkich podatkach.</Typography>, 'data-balance-cash')}
  </Box>;
}
