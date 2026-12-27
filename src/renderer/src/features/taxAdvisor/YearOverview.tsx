// Przegląd roku (makieta Podatków v2): widok domyślny przez cały rok. Liczy się z tych samych danych co rozliczenie
// i odświeża po każdym imporcie lub zmianie (zapytania taxFunding są unieważniane przy zmianie danych finansowych).
import { useEffect, useMemo, useState } from 'react';
import { hasTaxRules, taxRuleYearsText } from '@shared/taxYears';
import { TaxYearNotice } from '../taxFunding/TaxYearNotice';
import { alpha, Box, Button, Card, CardContent, Chip, LinearProgress, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { recentTaxYears } from '@shared/taxJourney';
import { buildTodo } from '../taxFunding/taxPathModel';
import { yearBalance } from './advisorModel';
import { Panel, signed, zl, type AdvisorData, type AdvisorView } from './TaxAdvisor';
import { advisorStepFor, isSettlementSeason, taxYearTimeline } from './yearOverviewModel';
import { isYearClosed } from '@shared/taxDeadlines';
import { fillHeightSx } from '../../ui/fillHeight';

export type TaxMode = 'OVERVIEW' | 'SETTLEMENT';
const warsawToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const plDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Przełącznik „Przegląd roku | Rozliczenie PIT” — ten sam w obu widokach. */
export function TaxModeSwitch({ mode, onMode }: { mode: TaxMode; onMode: (m: TaxMode) => void }): JSX.Element {
  return <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, v) => v && onMode(v as TaxMode)} aria-label="Widok podatków" data-tax-mode>
    <ToggleButton value="OVERVIEW" sx={{ px: 2, fontWeight: 650 }}>Przegląd roku</ToggleButton>
    <ToggleButton value="SETTLEMENT" sx={{ px: 2, fontWeight: 650 }}>Rozliczenie PIT</ToggleButton>
  </ToggleButtonGroup>;
}

/** Oś terminów rozliczenia za dany rok z kropką „dziś”. */
export function TaxTimeline({ year }: { year: number }): JSX.Element {
  const today = warsawToday();
  const points = taxYearTimeline(year, today);
  const nowIndex = points.filter((p) => p.past).length;
  const items: Array<{ key: string; date: string; label: string; detail: string; state: 'past' | 'now' | 'next' }> = points.map((p) => ({ key: p.date, date: plDate(p.date), label: p.label, detail: p.detail, state: p.past ? 'past' : 'next' }));
  items.splice(nowIndex, 0, { key: 'today', date: plDate(today), label: 'Dziś', detail: '', state: 'now' });
  return <Box component="ol" aria-label={`Terminy rozliczenia za ${year}`} data-tax-timeline sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: `repeat(${items.length}, minmax(0,1fr))` }, gap: { xs: 1, md: 0 }, position: 'relative', '&::before': { content: '""', display: { xs: 'none', md: 'block' }, position: 'absolute', left: '6%', right: '6%', top: 9, height: 2, bgcolor: 'divider' } }}>
    {items.map((i) => <Box component="li" key={i.key} sx={{ position: 'relative', textAlign: { md: 'center' }, display: { xs: 'flex', md: 'block' }, gap: 1, alignItems: 'baseline', px: 0.5 }}>
      <Box aria-hidden sx={(t) => ({ width: 18, height: 18, flex: 'none', borderRadius: '50%', mx: { md: 'auto' }, mb: { md: 0.75 }, border: 2, borderColor: i.state === 'now' ? 'warning.main' : i.state === 'past' ? 'primary.main' : 'divider', bgcolor: i.state === 'now' ? 'warning.main' : i.state === 'past' ? 'primary.main' : 'background.paper', boxShadow: i.state === 'now' ? `0 0 0 4px ${alpha(t.palette.warning.main, 0.2)}` : 'none' })} />
      <Box><Typography variant="body2" fontWeight={650}>{i.state === 'now' ? `Dziś · ${i.date}` : i.date}</Typography>
        {i.state !== 'now' && <Typography variant="caption" color={i.state === 'past' ? 'text.disabled' : 'text.secondary'} sx={{ display: 'block', lineHeight: 1.35 }}><b>{i.label}</b> — {i.detail}</Typography>}</Box>
    </Box>)}
  </Box>;
}

function Kpi({ label, value, caption, color }: { label: string; value: string; caption: string; color?: string }): JSX.Element {
  return <Card variant="outlined" sx={{ height: '100%' }}><CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
    <Typography variant="body2" color="text.secondary" fontWeight={600}>{label}</Typography>
    <Typography sx={{ fontSize: 22, fontWeight: 700, color, fontVariantNumeric: 'tabular-nums', mt: 0.25 }}>{value}</Typography>
    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4 }}>{caption}</Typography>
  </CardContent></Card>;
}

function LimitRow({ title, paid, limit, closed }: { title: string; paid: bigint; limit: bigint; closed: boolean }): JSX.Element {
  const pct = limit > 0n ? Math.min(100, Number(paid * 10000n / limit) / 100) : 0;
  const left = limit > paid ? limit - paid : 0n;
  return <Box sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
    <Stack direction="row" justifyContent="space-between" gap={1} flexWrap="wrap"><Typography variant="body2" fontWeight={650}>{title}</Typography><Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{zl(paid)} z {zl(limit)}</Typography></Stack>
    <LinearProgress variant="determinate" value={pct} color={paid > limit ? 'error' : pct >= 100 ? 'primary' : 'warning'} sx={{ height: 8, borderRadius: 4, mt: 0.75 }} aria-label={`${title}: wpłacono ${pct.toFixed(0)}% limitu`} />
    {paid > limit && limit > 0n
      ? <Typography variant="caption" color="error.main" data-limit-exceeded>wpłaty przekraczają limit o {zl(paid - limit)} — sprawdź je z zaświadczeniem instytucji (nadwyżkę trzeba wycofać, nie odliczysz jej)</Typography>
      : <Typography variant="caption" color="text.secondary">{left === 0n ? 'limit wykorzystany' : closed ? `rok zamknięty · niewykorzystane ${zl(left)}` : `zostało ${zl(left)} do 31 grudnia`}</Typography>}
  </Box>;
}

export function YearOverview({ year, d, seen, onYear, onMode, onOpen }: { year: number; d: AdvisorData; seen: Map<number, { balance: bigint; at: Date }>; onYear: (y: number) => void; onMode: (m: TaxMode) => void; onOpen: (v: AdvisorView) => void }): JSX.Element {
  const today = warsawToday();
  const r = d.report.data!, o = d.overview.data!, j = d.journey.data!;
  const refund = d.pit37?.refundMinor ?? null, pit38 = d.pit38.totalMinor, balance = yearBalance(refund, pit38);
  const deductions = r.people.reduce((n, p: any) => n + BigInt(p.ikzeDeductionMinor ?? '0') + BigInt(p.otherDeductionsMinor ?? '0'), 0n);
  const advances = r.people.reduce((n, p) => n + BigInt(p.advancesMinor), 0n);
  const forecasts = j.forecastCount ?? 0;
  const todo = useMemo(() => buildTodo({ report: r.people as any, issues: o.issues as any, forecastCount: forecasts }), [r.people, o.issues, forecasts]);
  const accountWarnings = d.adults.flatMap((p) => (d.byPerson[p.id]?.rows ?? []).flatMap((row: any) => (row.contributionsWarnings ?? []).map((w: string) => ({ key: `${row.accountId}:${w}`, what: `${row.name} (${p.name})`, why: w }))));
  const actions = d.adults.flatMap((p) => (d.byPerson[p.id]?.actions ?? []).map((a: any) => ({ ...a, person: p.name }))).filter((a: any) => a.savingMinor && a.savingMinor !== '0').sort((a: any, b: any) => Number(BigInt(b.savingMinor) - BigInt(a.savingMinor))).slice(0, 3);
  const season = isSettlementSeason(year, today);
  const updatedAt = Math.max(d.report.dataUpdatedAt, d.overview.dataUpdatedAt);

  const closed = isYearClosed(year, today);
  const hasLimits = hasTaxRules(year);
  // „Od poprzedniego otwarcia”: bilans zapamiętany w pamięci aplikacji (nie na dysku) przy poprzednim otwarciu tego roku.
  const [previous] = useState(() => seen.get(year) ?? null);
  const change = previous && balance !== null && balance !== previous.balance ? balance - previous.balance : null;
  useEffect(() => { if (balance !== null) seen.set(year, { balance, at: new Date() }); }, [balance, year, seen]);

  return <Stack spacing={2.5} sx={fillHeightSx} data-year-overview>
    <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={1.5} flexWrap="wrap">
      <Box>
        <Typography variant="body2" color="text.secondary">Stan na {new Date(updatedAt || Date.now()).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · odświeża się po każdym imporcie i zmianie danych</Typography>
        <Typography component="h2" sx={{ fontSize: 26, fontWeight: 700 }}>Przegląd roku {year}</Typography>
      </Box>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        <TaxModeSwitch mode="OVERVIEW" onMode={onMode} />
        <TextField select size="small" label="Rok" value={year} onChange={(e) => onYear(Number(e.target.value))} sx={{ minWidth: 110 }}>{recentTaxYears(new Date().getFullYear()).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}</TextField>
      </Stack>
    </Stack>
    <TaxYearNotice year={year} />

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(4,minmax(0,1fr))' }, gap: 2 }} data-overview-kpis>
      <Kpi label={`Podatek od pracy (PIT-37${d.pit37?.mode === 'JOINT' ? ', wspólnie' : ''})`} value={refund === null ? 'Brak wyliczenia' : refund === 0n ? '0 zł' : `${refund < 0n ? 'dopłata' : 'zwrot'} ${zl(refund < 0n ? -refund : refund)}`} caption={refund === null ? 'uzupełnij osoby i zarobki w rozliczeniu' : `zaliczki pobrane: ${zl(advances)}${forecasts ? ` · ${forecasts} ${forecasts === 1 ? 'prognoza' : 'prognozy'}` : ''}`} color={refund === null || refund === 0n ? undefined : refund < 0n ? 'error.main' : 'success.main'} />
      <Kpi label="Inwestycje (PIT-38)" value={pit38 === null ? 'Brak wyliczenia' : pit38 === 0n ? '0 zł' : zl(pit38)} caption={pit38 === null ? 'uzupełnij rachunki i sprzedaże' : 'podatek od zysków ze zwykłych rachunków'} color={pit38 ? 'error.main' : undefined} />
      <Kpi label="Bilans roku" value={balance === null ? '—' : signed(balance)} caption={change !== null && previous ? `od ${previous.at.toLocaleTimeString('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' })}: ${signed(change)}` : 'po obu zeznaniach'} color={balance === null ? undefined : balance < 0n ? 'error.main' : 'success.main'} />
      <Kpi label="Ulgi i odliczenia" value={zl(deductions)} caption="IKZE, internet, darowizny i inne odliczenia od dochodu" />
    </Box>

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.3fr) minmax(0,1fr)' }, gap: 2.5, alignItems: { xs: 'start', lg: 'stretch' } }}>
      <Stack spacing={2.5} sx={fillHeightSx}>
        <Card variant="outlined"><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Terminy rozliczenia za {year}</Typography>
          <Box sx={{ mt: 1.5 }}><TaxTimeline year={year} /></Box>
        </CardContent></Card>
        <Card variant="outlined" data-overview-limits><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Limity IKE i IKZE w {year}</Typography>
          <Typography variant="body2" color="text.secondary">Wpłaty z transakcji na kontach IKE/IKZE i raportów brokera albo wpisane z zaświadczenia.</Typography>
          {!hasLimits && <Typography variant="body2" sx={{ mt: 1 }}>Limitów IKE/IKZE za {year} nie ma jeszcze w aplikacji (są za {taxRuleYearsText}).</Typography>}
          {hasLimits && <Box sx={{ mt: 1 }}>{d.adults.map((p) => { const lim: any = d.byPerson[p.id]?.limits; if (!lim) return null; const rows: any[] = d.byPerson[p.id]?.rows ?? []; const has = (t: string) => rows.some((x) => x.treatment === t);
            return <Box key={p.id}>
              {(has('IKZE') || BigInt(lim.ikzePaidMinor) > 0n) && <LimitRow title={`IKZE — ${p.name}`} paid={BigInt(lim.ikzePaidMinor)} limit={BigInt(lim.ikzeMinor)} closed={closed} />}
              {(has('IKE') || BigInt(lim.ikePaidMinor) > 0n) && <LimitRow title={`IKE — ${p.name}`} paid={BigInt(lim.ikePaidMinor)} limit={BigInt(lim.ikeMinor)} closed={closed} />}
            </Box>; })}
            {!d.adults.some((p) => (d.byPerson[p.id]?.rows ?? []).some((x: any) => x.treatment === 'IKE' || x.treatment === 'IKZE')) && <Typography variant="body2" sx={{ mt: 1 }}>Nie ma kont oznaczonych jako IKE lub IKZE. Rodzaj konta ustawisz w Ustawieniach → Konta.</Typography>}
          </Box>}
        </CardContent></Card>
      </Stack>
      <Stack spacing={2.5} sx={fillHeightSx}>
        <Card variant="outlined" data-overview-attention><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Na co uważać</Typography>
          {!todo.length && !accountWarnings.length && <Typography variant="body2" sx={{ mt: 1 }}>Nie widzimy braków w danych tego roku.</Typography>}
          <Stack sx={{ mt: 0.5 }}>
            {todo.slice(0, 5).map((item) => <Stack key={item.key} direction="row" justifyContent="space-between" alignItems="center" gap={1.5} sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
              <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={650}>{item.what}</Typography><Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'break-word' }}>{item.why}</Typography></Box>
              <Button size="small" variant="outlined" sx={{ flexShrink: 0 }} onClick={() => onOpen(advisorStepFor(item))} aria-label={`Popraw: ${item.what}`}>Popraw</Button>
            </Stack>)}
            {accountWarnings.slice(0, 3).map((w) => <Stack key={w.key} direction="row" justifyContent="space-between" alignItems="center" gap={1.5} sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
              <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={650}>{w.what}</Typography><Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'break-word' }}>{w.why}</Typography></Box>
              <Button size="small" variant="outlined" sx={{ flexShrink: 0 }} onClick={() => onOpen(4)} aria-label={`Sprawdź: ${w.what}`}>Sprawdź</Button>
            </Stack>)}
            {todo.length > 5 && <Typography variant="caption" color="text.secondary" sx={{ pt: 1 }}>i {todo.length - 5} więcej w rozliczeniu.</Typography>}
          </Stack>
        </CardContent></Card>
        <Card variant="outlined"><CardContent>
          <Typography sx={{ fontSize: 17, fontWeight: 650 }}>{closed ? `Rok ${year} zamknięty` : `Do 31 grudnia ${year}`}</Typography>
          <Typography variant="body2" color="text.secondary">{closed ? `Wpłaty i sprzedaże za ${year} nie są już możliwe. Zostało rozliczenie zeznania.` : 'Działania, które jeszcze mogą obniżyć podatek za ten rok — fakty i symulacje, nie rekomendacje.'}</Typography>
          {!closed && <Stack spacing={1} sx={{ mt: 1.25 }}>
            {actions.map((a: any) => <Stack key={`${a.person}:${a.id}`} direction="row" justifyContent="space-between" gap={1}><Box><Typography variant="body2" fontWeight={600}>{a.title}</Typography><Typography variant="caption" color="text.secondary">{a.person}</Typography></Box><Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'nowrap', color: 'success.main' }}>{signed(-BigInt(a.savingMinor))}</Typography></Stack>)}
            {!actions.length && <Typography variant="body2">Na podstawie danych nie widzimy takich działań.</Typography>}
          </Stack>}
        </CardContent></Card>
        <Card variant="outlined" sx={(t) => ({ borderColor: season ? alpha(t.palette.primary.main, 0.5) : 'divider' })}><CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}><Typography sx={{ fontSize: 17, fontWeight: 650 }}>Rozliczenie PIT za {year}</Typography>{season && <Chip size="small" color="warning" label="trwa sezon" />}</Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Przejdź krok po kroku przez osoby, zarobki, ulgi, IKE/IKZE i inwestycje aż do podsumowania jak gotowy PIT.</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1.5 }}>
            <Button variant={season ? 'contained' : 'outlined'} onClick={() => onMode('SETTLEMENT')} data-open-settlement>Przejdź do rozliczenia →</Button>
            <Button onClick={() => onOpen('SUMMARY')}>Podsumowanie roku</Button>
          </Stack>
        </CardContent></Card>
      </Stack>
    </Box>
  </Stack>;
}
