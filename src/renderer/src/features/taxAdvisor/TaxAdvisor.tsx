// Doradca podatkowy (makiety „Doradca podatkowy”): pulpit roku, 6 kroków z panelem „Twój podatek teraz”
// i podsumowanie roku jak gotowy PIT. Liczy istniejący silnik (PIT-37/36, PIT-38, IKE/IKZE/PPK).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { alpha, Alert, Box, Button, Card, CardContent, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, LinearProgress, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { trpc } from '../../trpc';
import { annualDefaults, type AnnualTaxInput } from '@shared/taxPlanning';
import { marginalRate } from '@shared/pitScale';
import { recentTaxYears } from '@shared/taxJourney';
import { annualReturnDeadlineLabel, isYearClosed } from '@shared/taxDeadlines';
import { warsawToday } from '@shared/warsawToday';
import { planningMoney, inputMoney, parsePlanningMoney } from '../taxFunding/TaxCalculatorPanel';
import { Basics } from '../taxFunding/TaxSetupWizard';
import { IncomeStep, InternetContinuation, internetReliefHint, YouthRelief, useAnnualSave } from '../taxFunding/PitPath';
import { TaxYearNotice } from '../taxFunding/TaxYearNotice';
import { accountTaxRules } from '@shared/accountTaxRules';
import { CHILD_RELIEF_ASSUMED } from '@shared/childRelief';
import { IkzeContributions, PensionContributions } from '../taxFunding/AccountTaxPanel';
import { OkiTaxCard } from '../taxFunding/OkiTaxCard';
import { CapitalBlockers } from '../taxFunding/ImportedTradesTools';
import { AdvancedTaxPanel, CapitalFixList } from '../taxFunding/AdvancedTaxPanel';
import { TaxDisclosure } from '../taxFunding/TaxDisclosure';
import { birthday26, pitStepStatus } from '../taxFunding/taxPathModel';
import { pit37Result, pit38Total, yearBalance } from './advisorModel';
import { AdvisorDecisions } from './AdvisorDecisions';
import { AdvisorSummary } from './AdvisorSummary';
import { TaxModeSwitch, TaxTimeline, YearOverview, type TaxMode } from './YearOverview';
import { fillHeightSx } from '../../ui/fillHeight';

export type AdvisorView = 'HOME' | 'SUMMARY' | 1 | 2 | 3 | 4 | 5 | 6;
const STEPS: Array<{ id: 1 | 2 | 3 | 4 | 5 | 6; title: string }> = [
  { id: 1, title: 'Ty i rodzina' }, { id: 2, title: 'Praca i wynagrodzenia' }, { id: 3, title: 'Ulgi i odliczenia' },
  { id: 4, title: 'IKE, IKZE, PPK' }, { id: 5, title: 'Inwestycje (PIT-38)' }, { id: 6, title: 'Decyzje: co jeśli' }
];
export const zl = (n: bigint | null | undefined) => (n === null || n === undefined ? '—' : planningMoney(String(n)));
export const signed = (n: bigint) => `${n > 0n ? '+' : n < 0n ? '−' : ''}${planningMoney(String(n < 0n ? -n : n))}`;
/** Mała pierwsza litera, ale skróty (IKE, PIT) bez zmian. */
const lowerFirst = (t: string) => (/^[A-ZĄĆĘŁŃÓŚŹŻ]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
const big = (v: string | null | undefined) => (v === null || v === undefined ? null : BigInt(v));

/** Wszystkie dane roku potrzebne doradcy — jedno miejsce, jedno odświeżenie. */
export function useAdvisorData(year: number) {
  const utils = trpc.useContext();
  const setup = trpc.taxFunding.setup.useQuery({ year }, { refetchOnWindowFocus: false });
  const overview = trpc.taxFunding.overview.useQuery({ year });
  const report = trpc.taxFunding.taxReport.useQuery({ year });
  const journey = trpc.taxFunding.journey.useQuery({ year });
  const adults = (overview.data?.people ?? []).filter((p) => p.role !== 'CHILD');
  const breakdowns = trpc.useQueries((t) => adults.map((p) => t.taxFunding.accountTaxBreakdown({ year, personId: p.id }, { refetchOnWindowFocus: false })));
  const refresh = async () => { await Promise.all([utils.taxFunding.setup.invalidate(), utils.taxFunding.overview.invalidate(), utils.taxFunding.taxReport.invalidate(), utils.taxFunding.journey.invalidate(), utils.taxFunding.accountTaxBreakdown.invalidate(), utils.taxFunding.salaryForecasts.invalidate(), utils.taxFunding.ikzeDeposits.invalidate(), utils.taxFunding.advancedContext.invalidate(), utils.taxFunding.yearSalesPreview.invalidate(), utils.taxFunding.capitalReport.invalidate()]); };
  const r = report.data;
  const pit37 = r ? pit37Result(r as any) : null;
  const byPerson = Object.fromEntries(adults.map((p, i) => [p.id, breakdowns[i]?.data]));
  const pit38 = pit38Total(adults.map((_, i) => breakdowns[i]?.data as any));
  const loading = !setup.data || !overview.data || !r || !journey.data;
  return { setup, overview, report, journey, adults, breakdowns, byPerson, pit37, pit38, refresh, loading, error: setup.error ?? overview.error ?? report.error ?? journey.error };
}
export type AdvisorData = ReturnType<typeof useAdvisorData>;

export function TaxAdvisor({ year, onYear, onOpenData }: { year: number; onYear: (y: number) => void; onOpenData: () => void }): JSX.Element {
  const d = useAdvisorData(year);
  const [view, setView] = useState<AdvisorView>('HOME');
  // Widok domyślny: przegląd roku (odświeżany cały rok); rozliczenie PIT krok po kroku po przełączeniu.
  const [mode, setMode] = useState<TaxMode>('OVERVIEW');
  // Bilans przy poprzednim otwarciu przeglądu — tylko w pamięci (bez zapisu poza zaszyfrowaną bazą, osobno dla roku).
  const seen = useRef(new Map<number, { balance: bigint; at: Date }>());
  const [visited, setVisited] = useState<Record<number, boolean>>({});
  const openSettlement = (v: AdvisorView) => { setView(v); setMode('SETTLEMENT'); };
  const switchMode = (m: TaxMode) => { if (m === 'SETTLEMENT') setView('HOME'); setMode(m); };
  useEffect(() => { if (typeof view === 'number') setVisited((v) => ({ ...v, [view]: true })); }, [view]);
  if (d.error) return <Alert severity="error" action={<Button onClick={() => void d.refresh()}>Ponów</Button>}>{d.error.message}</Alert>;
  if (d.loading) return <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Wczytuję rok podatkowy {year}…</Typography></Stack>;
  const status = stepStatus(d, visited);
  if (mode === 'OVERVIEW') return <YearOverview key={year} year={year} d={d} seen={seen.current} onYear={onYear} onMode={switchMode} onOpen={openSettlement} />;
  if (view === 'HOME') return <AdvisorHome year={year} d={d} status={status} onYear={onYear} onOpen={setView} onOpenData={onOpenData} onMode={switchMode} />;
  if (view === 'SUMMARY') return <Stack spacing={2} sx={fillHeightSx}><Box><TaxModeSwitch mode="SETTLEMENT" onMode={switchMode} /></Box><AdvisorSummary year={year} d={d} onBack={() => setView('HOME')} onOpen={setView} /></Stack>;
  return <Stack spacing={2} sx={fillHeightSx}><Box><TaxModeSwitch mode="SETTLEMENT" onMode={switchMode} /></Box><Box data-tax-advisor sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: '196px minmax(0,1fr) 248px' }, gap: 2.5, alignItems: 'start' }}>
    <StepNav current={view} status={status} onOpen={setView} />
    <Box sx={{ minWidth: 0, alignSelf: { lg: 'stretch' }, display: { lg: 'flex' }, flexDirection: { lg: 'column' } }}>
      <Typography variant="body2" color="text.secondary" fontWeight={600}>Krok {view} z 6</Typography>
      {view === 1 && <StepFamily year={year} d={d} />}
      {view === 2 && <StepWork year={year} d={d} />}
      {view === 3 && <StepReliefs year={year} d={d} onOpen={setView} />}
      {view === 4 && <StepPension year={year} d={d} />}
      {view === 5 && <StepInvest year={year} d={d} onGoStep={(n) => setView(n as AdvisorView)} />}
      {view === 6 && <AdvisorDecisions year={year} d={d} />}
      <Box sx={{ flexGrow: 1, minHeight: 24 }} />
      <Stack direction="row" justifyContent="space-between" sx={{ pt: 2, borderTop: 1, borderColor: 'divider' }}>
        <Button variant="outlined" onClick={() => setView(view === 1 ? 'HOME' : ((view - 1) as AdvisorView))}>{view === 1 ? 'Pulpit' : 'Wstecz'}</Button>
        {view < 6 ? <Button variant="contained" onClick={() => setView((view + 1) as AdvisorView)}>Dalej: {lowerFirst(STEPS[view]!.title)}</Button> : <Button variant="contained" onClick={() => setView('SUMMARY')}>Zobacz podsumowanie roku</Button>}
      </Stack>
    </Box>
    <LivePanel d={d} />
  </Box></Stack>;
}

function stepStatus(d: AdvisorData, visited: Record<number, boolean>): Record<number, boolean> {
  const r = d.report.data!, o = d.overview.data!;
  const s = pitStepStatus({ people: o.people as any, incomes: o.incomes as any, settings: r.settings as any, report: r.people as any });
  const ikzeUnconfirmed = r.settings.some((x) => BigInt(x.ikzeMinor) > 0n && !x.ikzeConfirmed);
  return { 1: s[1], 2: s[2], 3: s[3] && s[5], 4: !!visited[4] && !ikzeUnconfirmed, 5: d.pit38.totalMinor !== null, 6: !!visited[6] };
}

function StepNav({ current, status, onOpen }: { current: AdvisorView; status: Record<number, boolean>; onOpen: (v: AdvisorView) => void }): JSX.Element {
  return <Box component="nav" aria-label="Kroki doradcy" sx={{ display: 'flex', flexDirection: { xs: 'row', lg: 'column' }, flexWrap: 'wrap', gap: 0.5, position: { lg: 'sticky' }, top: { lg: 16 } }}>
    <Button size="small" onClick={() => onOpen('HOME')} sx={{ justifyContent: 'flex-start', mb: 1 }}>← Pulpit podatkowy</Button>
    {STEPS.map((s) => { const on = current === s.id, done = status[s.id]; return <Button key={s.id} aria-current={on ? 'step' : undefined} onClick={() => onOpen(s.id)} sx={(t) => ({ justifyContent: 'flex-start', textAlign: 'left', lineHeight: 1.3, gap: 1.25, px: 1.25, py: 1, color: 'text.primary', fontWeight: on ? 650 : 500, bgcolor: on ? alpha(t.palette.primary.main, 0.12) : 'transparent' })}>
      <Box component="span" sx={(t) => ({ width: 24, height: 24, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, bgcolor: done || on ? 'primary.main' : 'action.hover', color: done || on ? 'primary.contrastText' : t.palette.text.secondary })}>{done && !on ? '✓' : s.id}</Box>{s.title}
    </Button>; })}
    <Button variant="outlined" onClick={() => onOpen('SUMMARY')} sx={{ mt: 1, justifyContent: 'flex-start' }}>Podsumowanie roku</Button>
  </Box>;
}

/** Stały panel: PIT-37, PIT-38, bilans i to, co zmieniła ostatnia zmiana danych. */
function LivePanel({ d }: { d: AdvisorData }): JSX.Element {
  const refund = d.pit37?.refundMinor ?? null, pit38 = d.pit38.totalMinor, balance = yearBalance(refund, pit38);
  const prev = useRef<{ refund: bigint | null; pit38: bigint | null } | null>(null);
  const [change, setChange] = useState<{ refund: bigint; pit38: bigint } | null>(null);
  useEffect(() => {
    const p = prev.current;
    if (p && (p.refund !== refund || p.pit38 !== pit38) && p.refund !== null && refund !== null) setChange({ refund: refund - p.refund, pit38: (pit38 ?? 0n) - (p.pit38 ?? 0n) });
    prev.current = { refund, pit38 };
  }, [refund, pit38]);
  return <Stack spacing={1.5} sx={{ position: { lg: 'sticky' }, top: { lg: 16 } }} data-live-panel>
    <Card variant="outlined" sx={(t) => ({ borderColor: alpha(t.palette.primary.main, 0.4), bgcolor: alpha(t.palette.primary.main, t.palette.mode === 'dark' ? 0.1 : 0.05) })}><CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
      <Typography variant="body2" color="text.secondary" fontWeight={600}>Twój podatek teraz</Typography>
      <Row label={refund !== null && refund < 0n ? 'PIT-37 dopłata' : 'PIT-37 zwrot'} value={refund === null ? 'brak wyliczenia' : signed(refund)} color={refund === null ? undefined : refund < 0n ? 'error.main' : 'success.main'} />
      <Row label="PIT-38 do zapłaty" value={pit38 === null ? 'brak wyliczenia' : pit38 === 0n ? '0 zł' : signed(-pit38)} color={pit38 ? 'error.main' : undefined} />
      <Box sx={{ mt: 1.25, pt: 1.25, borderTop: 1, borderColor: 'divider' }}><Row label="Bilans" value={balance === null ? '—' : signed(balance)} strong /></Box>
      {d.pit37?.mode === 'JOINT' && <Typography variant="caption" color="text.secondary">PIT-37 wspólnie z małżonkiem</Typography>}
    </CardContent></Card>
    {change && (change.refund !== 0n || change.pit38 !== 0n) && <Card variant="outlined"><CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }} data-last-change>
      <Typography variant="body2" color="text.secondary" fontWeight={600}>Ostatnia zmiana</Typography>
      {change.refund !== 0n && <Row label="PIT-37" value={signed(change.refund)} color={change.refund > 0n ? 'success.main' : 'error.main'} />}
      {change.pit38 !== 0n && <Row label="PIT-38" value={signed(-change.pit38)} color={change.pit38 < 0n ? 'success.main' : 'error.main'} />}
    </CardContent></Card>}
    {!!d.journey.data?.forecastCount && <Alert severity="warning" icon={false} sx={{ py: 0.5 }}><Typography variant="body2">{d.journey.data.forecastCount} {d.journey.data.forecastCount === 1 ? 'prognoza' : 'prognozy'} — wynik wstępny do czasu PIT-11.</Typography></Alert>}
  </Stack>;
}

function Row({ label, value, color, strong }: { label: string; value: string; color?: string; strong?: boolean }): JSX.Element {
  return <Stack direction="row" justifyContent="space-between" gap={1} sx={{ mt: 0.75 }}><Typography variant="body2" fontWeight={strong ? 650 : 400}>{label}</Typography><Typography variant="body2" sx={{ fontWeight: 700, color, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{value}</Typography></Stack>;
}

export function Title({ title, lead }: { title: string; lead: string }): JSX.Element {
  return <Box sx={{ mb: 2 }}><Typography component="h2" sx={{ fontSize: { xs: 22, md: 26 }, fontWeight: 650, mt: 0.25 }}>{title}</Typography><Typography color="text.secondary" sx={{ mt: 0.5, maxWidth: '75ch' }}>{lead}</Typography></Box>;
}
export function Panel({ children, tone, sx }: { children: ReactNode; tone?: 'good' | 'info' | 'warn'; sx?: object }): JSX.Element {
  return <Box sx={(t) => ({ p: 2, borderRadius: 3, border: 1, borderColor: tone === 'good' ? alpha(t.palette.primary.main, 0.45) : 'divider', bgcolor: tone === 'good' ? alpha(t.palette.primary.main, 0.06) : tone === 'info' ? alpha(t.palette.info.main, 0.08) : tone === 'warn' ? alpha(t.palette.warning.main, 0.1) : 'background.paper', ...(sx ?? {}) })}>{children}</Box>;
}

// ——— Pulpit ———
function AdvisorHome({ year, d, status, onYear, onOpen, onOpenData, onMode }: { year: number; d: AdvisorData; status: Record<number, boolean>; onYear: (y: number) => void; onOpen: (v: AdvisorView) => void; onOpenData: () => void; onMode: (m: TaxMode) => void }): JSX.Element {
  const refund = d.pit37?.refundMinor ?? null, pit38 = d.pit38.totalMinor, balance = yearBalance(refund, pit38);
  const firstOpen = STEPS.find((s) => !status[s.id])?.id ?? 6;
  const forecasts = d.journey.data?.forecastCount ?? 0;
  const actions = d.adults.flatMap((p) => (d.byPerson[p.id]?.actions ?? []).map((a: any) => ({ ...a, person: p.name }))).filter((a: any) => a.savingMinor !== '0').sort((a: any, b: any) => Number(BigInt(b.savingMinor ?? '0') - BigInt(a.savingMinor ?? '0'))).slice(0, 4);
  const closed = isYearClosed(year, warsawToday());
  const effects: Record<number, string> = {
    1: d.pit37?.mode === 'JOINT' && d.pit37.benefitMinor ? `wspólnie +${zl(d.pit37.benefitMinor)}` : `${d.adults.length} ${d.adults.length === 1 ? 'osoba' : 'osoby'}`,
    2: `zaliczki ${zl((d.report.data!.people ?? []).reduce((n, p) => n + BigInt(p.advancesMinor), 0n))}`,
    3: `odliczenia ${zl((d.report.data!.people ?? []).reduce((n, p: any) => n + BigInt(p.ikzeDeductionMinor ?? '0') + BigInt(p.otherDeductionsMinor ?? '0'), 0n))}`,
    4: `IKZE ${zl(d.adults.reduce((n, p) => n + BigInt(d.byPerson[p.id]?.limits.ikzePaidMinor ?? '0'), 0n))}`,
    5: pit38 === null ? 'do uzupełnienia' : `PIT-38 ${zl(pit38)}`,
    6: 'sprzedaż, wypłaty, dopłaty'
  };
  return <Stack spacing={2.5} sx={fillHeightSx} data-tax-advisor-home>
    <Stack direction="row" justifyContent="space-between" alignItems="flex-end" gap={1.5} flexWrap="wrap">
      <Box><Typography variant="body2" color="text.secondary">Zeznanie składasz do {annualReturnDeadlineLabel(year)}</Typography><Typography component="h2" sx={{ fontSize: 26, fontWeight: 700 }}>Twój rok podatkowy {year}</Typography></Box>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        <TaxModeSwitch mode="SETTLEMENT" onMode={onMode} />
        <TextField select size="small" label="Rok" value={year} onChange={(e) => onYear(Number(e.target.value))} sx={{ minWidth: 110 }}>{recentTaxYears(new Date().getFullYear()).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}</TextField>
        <ResetYearButton year={year} d={d} />
        <Button onClick={onOpenData}>Dane szczegółowe</Button>
        <Button variant="outlined" onClick={() => onOpen('SUMMARY')}>Podsumowanie roku</Button>
        <Button variant="contained" onClick={() => onOpen(firstOpen)}>Kontynuuj: krok {firstOpen} z 6</Button>
      </Stack>
    </Stack>
    <TaxYearNotice year={year} />
    <Card variant="outlined"><CardContent sx={{ '&:last-child': { pb: 2 } }}><TaxTimeline year={year} /></CardContent></Card>
    <Panel tone="good"><Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(4,minmax(0,1fr))' }, gap: 2.5 }} data-year-result>
      <Big label={`PIT-37${d.pit37?.mode === 'JOINT' ? ' (wspólnie)' : ''}`} value={refund === null ? 'Brak wyliczenia' : signed(refund)} caption={refund === null ? 'uzupełnij kroki 1–3' : refund < 0n ? 'dopłata do urzędu' : 'zwrot z urzędu'} color={refund === null ? undefined : refund < 0n ? 'error.main' : 'success.main'} />
      <Big label="PIT-38 (inwestycje)" value={pit38 === null ? 'Brak wyliczenia' : pit38 === 0n ? '0 zł' : signed(-pit38)} caption={pit38 === null ? 'uzupełnij krok 5' : `do zapłaty do ${annualReturnDeadlineLabel(year)}`} color={pit38 ? 'error.main' : undefined} />
      <Big label="Bilans roku" value={balance === null ? '—' : signed(balance)} caption="po obu zeznaniach" />
      <Big label="Pewność wyniku" value={refund === null ? 'Niepełny' : forecasts ? 'Szacunek' : 'Z dokumentów'} caption={forecasts ? `${forecasts} ${forecasts === 1 ? 'prognoza' : 'prognozy'} · brak PIT-11` : 'kwoty z PIT-11'} small />
    </Box></Panel>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.25fr) minmax(0,1fr)' }, gap: 2.5 }}>
      <Card variant="outlined"><CardContent>
        <Typography sx={{ fontSize: 17, fontWeight: 650 }}>Kroki doradcy</Typography>
        <Typography variant="body2" color="text.secondary">Każdy krok pokazuje, co wnosi do Twojego podatku.</Typography>
        <Stack sx={{ mt: 1 }}>{STEPS.map((s) => <Button key={s.id} onClick={() => onOpen(s.id)} sx={{ justifyContent: 'space-between', gap: 2, py: 1.25, borderTop: 1, borderColor: 'divider', borderRadius: 0, color: 'text.primary', textAlign: 'left' }}>
          <Stack direction="row" gap={1.5} alignItems="center"><Box component="span" sx={{ width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700, bgcolor: status[s.id] ? 'primary.main' : 'action.hover', color: status[s.id] ? 'primary.contrastText' : 'text.secondary' }}>{status[s.id] ? '✓' : s.id}</Box><Box component="span" sx={{ fontWeight: 600 }}>{s.id}. {s.title}</Box></Stack>
          <Box component="span" sx={{ color: 'text.secondary', fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>{effects[s.id]}</Box>
        </Button>)}</Stack>
      </CardContent></Card>
      <Card variant="outlined"><CardContent>
        <Typography sx={{ fontSize: 17, fontWeight: 650 }}>{closed ? `Rok ${year} zamknięty` : 'Co możesz jeszcze zrobić do 31 grudnia'}</Typography>
        <Typography variant="body2" color="text.secondary">{closed ? `Wpłaty i sprzedaże za ${year} nie są już możliwe. Zostało rozliczenie zeznania.` : 'Od największej oszczędności. Szczegóły i symulacja w kroku 6.'}</Typography>
        <Stack spacing={1} sx={{ mt: 1.5 }}>
          {actions.map((a: any) => <Panel key={`${a.person}:${a.id}`} sx={{ p: 1.5 }}><Stack direction="row" justifyContent="space-between" gap={1}><Box><Typography fontWeight={600}>{a.title}</Typography><Typography variant="body2" color="text.secondary">{a.person}</Typography></Box><Typography sx={{ fontWeight: 700, whiteSpace: 'nowrap', color: a.savingMinor ? 'success.main' : 'text.secondary' }}>{a.savingMinor ? signed(-BigInt(a.savingMinor)) : 'później'}</Typography></Stack></Panel>)}
          {!closed && !actions.length && <Typography variant="body2">Na podstawie danych nie widzimy działań obniżających podatek w tym roku.</Typography>}
        </Stack>
        {forecasts > 0 && <Alert severity="warning" icon={false} sx={{ mt: 1.5 }}>Brakuje PIT-11 — do czasu ich otrzymania wynik opiera się na prognozach.</Alert>}
      </CardContent></Card>
    </Box>
  </Stack>;
}

function Big({ label, value, caption, color, small }: { label: string; value: string; caption: string; color?: string; small?: boolean }): JSX.Element {
  return <Box><Typography variant="body2" color="text.secondary">{label}</Typography><Typography sx={{ fontSize: small ? 18 : 28, fontWeight: 700, mt: small ? 0.75 : 0, color, fontVariantNumeric: 'tabular-nums' }}>{value}</Typography><Typography variant="body2" color="text.secondary">{caption}</Typography></Box>;
}

// ——— Krok 1: Ty i rodzina ———
/** Ulga na dzieci faktycznie użyta w wybranym sposobie rozliczenia (odjęta od podatku i zwrócona), nie kwota przysługująca. */
const usedChildRelief = (d: AdvisorData): bigint => {
  const r = d.report.data!;
  return d.pit37?.mode === 'JOINT' ? BigInt(r.joint.childCreditMinor) : r.people.reduce((n, p) => n + BigInt(p.childCreditMinor), 0n);
};

function StepFamily({ year, d }: { year: number; d: AdvisorData }): JSX.Element {
  const r = d.report.data!;
  const children = (r as any).children as { count: number; creditMinor: string; eligible: boolean; reason: string | null } | undefined;
  const pair = r.joint.personIds;
  const settingsOf = (id: string) => r.settings.find((s) => s.personId === id) ?? annualDefaults(id, year);
  const save = trpc.taxFunding.saveAnnual.useMutation({ onSuccess: d.refresh });
  const jointConfirmed = pair.length === 2 && pair.every((id) => settingsOf(id).jointConditionsConfirmed);
  const usedChild = usedChildRelief(d);
  return <>
    <Title title="Ty i rodzina" lead="Wiek, małżeństwo i dzieci decydują o ulgach i o tym, czy opłaca się rozliczyć wspólnie. Liczymy to sami." />
    <Stack spacing={2}>
      {!!d.adults.length && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' }, gap: 1.5 }}>{d.adults.map((p) => {
        const b = birthday26(p.birthDate); const age = p.birthDate ? Math.floor((Date.parse(`${year}-12-31`) - Date.parse(p.birthDate)) / 31557600000) : null;
        const youth = b && b >= `${year}-01-01`;
        return <Panel key={p.id} tone={youth ? 'info' : undefined}><Typography fontWeight={650}>{p.name}</Typography><Typography variant="body2" color="text.secondary">{age === null ? 'podaj datę urodzenia' : `${age} lat`} · {youth ? <b>ulga dla młodych do {new Date(`${b}T12:00:00Z`).toLocaleDateString('pl-PL')}</b> : 'ulga dla młodych nie dotyczy'}</Typography></Panel>;
      })}</Box>}
      {pair.length === 2 && <Panel>
        <Typography fontWeight={650}>Jak się rozliczacie?</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' }, gap: 1.5, mt: 1 }} data-mode-compare>
          <ModeCard title="Każde osobno" value={d.pit37?.separateMinor ?? null} best={!!d.pit37?.benefitMinor && d.pit37.benefitMinor < 0n} />
          <ModeCard title="Wspólnie z małżonkiem" value={d.pit37?.jointMinor ?? (big(r.joint.refundMinor))} best={!!d.pit37?.benefitMinor && d.pit37.benefitMinor > 0n} extra={d.pit37?.benefitMinor && d.pit37.benefitMinor > 0n ? `${zl(d.pit37.benefitMinor)} więcej` : undefined} />
        </Box>
        <FormControlLabel sx={{ mt: 1, alignItems: 'center' }} control={<Checkbox checked={jointConfirmed} disabled={save.isLoading} onChange={(e) => { for (const id of pair) save.mutate({ ...settingsOf(id), jointConditionsConfirmed: e.target.checked }); }} />} label={<Typography variant="body2">Na 31 grudnia {year} r. jesteśmy małżeństwem ze wspólnością majątkową (ślub mógł być w trakcie roku), oboje mamy rezydencję w Polsce i żadne z nas nie rozlicza się liniowo, ryczałtem ani kartą podatkową.</Typography>} />
        {!jointConfirmed && !!r.joint.errors.length && <Typography variant="caption" color="text.secondary" display="block">Wariant wspólny: {r.joint.errors[0]}</Typography>}
      </Panel>}
      {children && children.count > 0 && <Panel tone={children.eligible ? 'good' : undefined}><Stack direction="row" justifyContent="space-between" gap={2} alignItems="center" data-children-relief><Box><Typography fontWeight={650}>Dzieci: {children.count}</Typography><Typography variant="body2" color="text.secondary">{children.eligible ? `Ulga na dzieci zmniejsza podatek (nie dochód). Niewykorzystana część wraca do wysokości zapłaconych składek. ${CHILD_RELIEF_ASSUMED}` : children.reason}</Typography></Box><Box sx={{ textAlign: 'right' }}><Typography sx={{ fontWeight: 700, color: 'success.main', whiteSpace: 'nowrap' }}>{children.eligible ? signed(-usedChild) : '0 zł'}</Typography>{children.eligible && usedChild < BigInt(children.creditMinor) && <Typography variant="caption" color="text.secondary">z {zl(BigInt(children.creditMinor))} przysługujących</Typography>}</Box></Stack></Panel>}
      <Card variant="outlined"><CardContent><Basics context={d.setup.data!} year={year} submitLabel="Zapisz" onSaved={d.refresh} /></CardContent></Card>
    </Stack>
  </>;
}

function ModeCard({ title, value, best, extra }: { title: string; value: bigint | null; best: boolean; extra?: string }): JSX.Element {
  return <Box sx={(t) => ({ p: 1.75, borderRadius: 2.5, border: 2, borderColor: best ? 'primary.main' : 'divider', bgcolor: best ? alpha(t.palette.primary.main, 0.06) : 'transparent' })}>
    <Stack direction="row" gap={1} alignItems="center"><Typography fontWeight={650}>{title}</Typography>{best && <Chip size="small" color="primary" label="korzystniej" />}</Stack>
    <Typography variant="body2" color="text.secondary">{value === null ? 'brak wyliczenia' : `${value < 0n ? 'dopłata' : 'zwrot'} razem ${zl(value < 0n ? -value : value)}`}{extra ? <> — <b>{extra}</b></> : null}</Typography>
  </Box>;
}

// ——— Krok 2: Praca ———
function StepWork({ year, d }: { year: number; d: AdvisorData }): JSX.Element {
  return <>
    <Title title="Praca i wynagrodzenia" lead="Dla każdego miejsca pracy wybierz, skąd wziąć kwoty: PIT-11, pensje brutto z miesięcy albo wpływy na konto w aplikacji. Prognozę zamienisz na PIT-11, gdy przyjdzie." />
    <IncomeStep year={year} data={d.overview.data} settings={d.report.data!.settings} onSaved={d.refresh} hideTitle />
  </>;
}

// ——— Krok 3: Ulgi ———
function StepReliefs({ year, d, onOpen }: { year: number; d: AdvisorData; onOpen: (v: AdvisorView) => void }): JSX.Element {
  const r = d.report.data!;
  const children = (r as any).children as { count: number; creditMinor: string; eligible: boolean; reason: string | null } | undefined;
  return <>
    <Title title="Ulgi i odliczenia" lead="Wpisz kwoty z faktur i potwierdzeń. Limity stosujemy sami, a przy każdej pozycji widać, o ile spada podatek." />
    <Stack spacing={2}>
      {d.adults.map((p) => <ReliefTable key={p.id} year={year} person={p} d={d} onOpen={onOpen} />)}
      {children && children.count > 0 && <Panel tone={children.eligible ? 'good' : undefined}><Stack direction="row" justifyContent="space-between" gap={2}><Box><Typography fontWeight={650}>Ulga na dzieci ({children.count})</Typography><Typography variant="body2" color="text.secondary">{children.eligible ? 'z kroku 1 · odliczana od podatku' : children.reason}</Typography></Box><Typography sx={{ fontWeight: 700, color: children.eligible ? 'success.main' : 'text.secondary', whiteSpace: 'nowrap' }}>{children.eligible ? signed(-usedChildRelief(d)) : '0 zł'}</Typography></Stack></Panel>}
      <Panel><Typography variant="body2"><b>Tego nie liczymy:</b> rozliczenie samotnego rodzica, dochody dzieci, ulga mieszkaniowa (stare prawa), ulga na powrót, dla rodzin 4+, dla pracujących seniorów, działalność gospodarcza, dochody z zagranicy. Jeśli Cię dotyczą — dopiszesz je w e-PIT.</Typography></Panel>
    </Stack>
  </>;
}

function ReliefTable({ year, person, d, onOpen }: { year: number; person: any; d: AdvisorData; onOpen: (v: AdvisorView) => void }): JSX.Element {
  const r = d.report.data!;
  const stored: AnnualTaxInput = r.settings.find((s) => s.personId === person.id) ?? annualDefaults(person.id, year);
  const res: any = r.people.find((p) => p.personId === person.id);
  const { save, persist } = useAnnualSave(year, d.refresh);
  const [v, setV] = useState({ internet: inputMoney(stored.internetMinor ?? '0'), donations: inputMoney(stored.donationsMinor ?? '0'), other: inputMoney(stored.otherDeductionsMinor ?? '0') });
  const [error, setError] = useState('');
  const joint = d.pit37?.mode === 'JOINT' && r.joint.personIds.includes(person.id);
  const base = big(res?.baseMinor) ?? 0n;
  const pairBase = big((d.byPerson[person.id] as any)?.pitScale?.joint?.pairBaseMinor);
  // Stawka krańcowa: przy wspólnym rozliczeniu liczy się połowa dochodu pary.
  const rate = BigInt(marginalRate(joint && pairBase !== null ? pairBase / 2n : base));
  const effect = (minor: string | undefined) => (BigInt(minor ?? '0') * rate) / 100n;
  const apply = (patch: Partial<AnnualTaxInput>) => { setError(''); try { persist({ ...stored, ...patch }); } catch { setError('Sprawdź kwoty: nieujemne, najwyżej dwa miejsca po przecinku.'); } };
  const any = BigInt(stored.internetMinor ?? '0') + BigInt(stored.donationsMinor ?? '0') + BigInt(stored.otherDeductionsMinor ?? '0') > 0n;
  const hasMandate = (d.overview.data?.incomes ?? []).some((i) => i.personId === person.id && i.sourceType === 'MANDATE');
  const ikzeLimit = accountTaxRules(year)?.ikzeLimitMinor;
  const rows: Array<[string, string, ReactNode, string | undefined]> = [
    ['Wpłaty na IKZE', `z kroku 4${ikzeLimit ? ` · limit ${zl(ikzeLimit)}` : ''}`, <Button key="i" size="small" onClick={() => onOpen(4)}>{zl(big(stored.ikzeMinor))}</Button>, res?.ikzeDeductionMinor],
    ['Internet', internetReliefHint(year), <TextField key="n" size="small" value={v.internet} onChange={(e) => setV({ ...v, internet: e.target.value })} inputProps={{ inputMode: 'decimal', 'aria-label': `Internet — ${person.name}`, style: { textAlign: 'right' } }} sx={{ width: 130 }} />, res?.internetDeductionMinor],
    ['Darowizny', 'pożytek publiczny, kościelne, krwiodawstwo · do 6% dochodu', <TextField key="d" size="small" value={v.donations} onChange={(e) => setV({ ...v, donations: e.target.value })} inputProps={{ inputMode: 'decimal', 'aria-label': `Darowizny — ${person.name}`, style: { textAlign: 'right' } }} sx={{ width: 130 }} />, res?.donationsDeductionMinor],
    ['Inne odliczenia od dochodu', 'np. rehabilitacyjna, termomodernizacyjna — kwota po limitach', <TextField key="o" size="small" value={v.other} onChange={(e) => setV({ ...v, other: e.target.value })} inputProps={{ inputMode: 'decimal', 'aria-label': `Inne odliczenia — ${person.name}`, style: { textAlign: 'right' } }} sx={{ width: 130 }} />, res ? String(BigInt(res.otherDeductionsMinor ?? '0') - BigInt(res.internetDeductionMinor ?? '0') - BigInt(res.donationsDeductionMinor ?? '0')) : undefined]
  ];
  const total = rows.reduce((n, row) => n + effect(row[3]), 0n);
  return <Card variant="outlined" data-relief-table><CardContent>
    <Typography fontWeight={650}>{person.name}</Typography>
    <YouthRelief year={year} person={person} stored={stored} result={res} busy={save.isLoading} apply={apply} />
    <Box sx={{ mt: 1.5, borderTop: 1, borderColor: 'divider' }}>
      <Box sx={{ display: { xs: 'none', sm: 'grid' }, gridTemplateColumns: 'minmax(0,1fr) 140px 130px', gap: 1.5, py: 0.75, borderBottom: 1, borderColor: 'divider' }}><Typography variant="caption" color="text.secondary" fontWeight={600}>Ulga lub odliczenie</Typography><Typography variant="caption" color="text.secondary" fontWeight={600} align="right">Kwota</Typography><Typography variant="caption" color="text.secondary" fontWeight={600} align="right">Podatek mniejszy o</Typography></Box>
      {rows.map(([title, hint, input, applied]) => <Box key={title} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) auto', sm: 'minmax(0,1fr) 140px 130px' }, gap: 1.5, alignItems: 'center', py: 1, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ minWidth: 0, gridColumn: { xs: '1 / -1', sm: 'auto' } }}><Typography variant="body2" fontWeight={600}>{title}</Typography><Typography variant="caption" color="text.secondary">{hint}</Typography></Box>
        <Box sx={{ textAlign: 'right' }}>{input}</Box>
        <Typography variant="body2" align="right" sx={{ fontWeight: 700, color: 'success.main' }}>{BigInt(applied ?? '0') > 0n ? zl(effect(applied)) : '—'}</Typography>
      </Box>)}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', py: 1 }}><Typography variant="body2" fontWeight={650}>Razem</Typography><Typography variant="body2" sx={{ fontWeight: 700, color: 'success.main' }}>{zl(total)}</Typography></Box>
    </Box>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }} sx={{ mt: 1.5 }}>
      <Button variant="outlined" disabled={save.isLoading} onClick={() => { try { apply({ internetMinor: parsePlanningMoney(v.internet || '0'), donationsMinor: parsePlanningMoney(v.donations || '0'), otherDeductionsMinor: parsePlanningMoney(v.other || '0') }); } catch { setError('Sprawdź kwoty odliczeń.'); } }}>Zapisz kwoty</Button>
      <Typography variant="caption" color="text.secondary">{rate === 0n ? 'Dochód mieści się w kwocie wolnej — odliczenia nie zmienią podatku.' : `Oszczędność liczona po stawce ${String(rate)}%${joint ? ' (wspólne rozliczenie)' : ''}.`}</Typography>
    </Stack>
    <InternetContinuation year={year} stored={stored} busy={save.isLoading} apply={apply} />
    {any && <FormControlLabel sx={{ mt: 1, alignItems: 'center' }} control={<Checkbox checked={Boolean(stored.deductionsConfirmed)} disabled={save.isLoading} onChange={(e) => apply({ deductionsConfirmed: e.target.checked })} />} label={<Typography variant="body2">Mam dokumenty (faktury, potwierdzenia wpłat) i te wydatki nie zostały odliczone gdzie indziej.</Typography>} />}
    <FormControlLabel sx={{ mt: 0.5, alignItems: 'center' }} control={<Checkbox checked={stored.scopeConfirmed} disabled={save.isLoading} onChange={(e) => apply({ scopeConfirmed: e.target.checked })} />} label={<Typography variant="body2">Rozliczam się według skali, bez zarejestrowanej firmy, 50% kosztów autorskich i dochodów z zagranicy (działalność nierejestrowaną wpiszesz osobno) (to obsługuje kalkulator).</Typography>} />
    {(error || save.error) && <Alert severity="error" sx={{ mt: 1 }}>{error || save.error?.message}</Alert>}
    {hasMandate && !res?.errors?.some((e: string) => e.includes('zlecenia są rozliczane')) && <FormControlLabel sx={{ mt: 0.5, alignItems: 'center' }} control={<Checkbox checked={stored.qualifiedMandateConfirmed} disabled={save.isLoading} onChange={(e) => apply({ qualifiedMandateConfirmed: e.target.checked })} />} label={<Typography variant="body2">Moje umowy zlecenia są rozliczane według skali (to nie ryczałt od umów do 200 zł miesięcznie u jednego zleceniodawcy).</Typography>} />}
    {res?.errors?.length > 0 && <PitErrorFixes errors={res.errors} stored={stored} busy={save.isLoading} apply={apply} onOpen={onOpen} />}
  </CardContent></Card>;
}

// ——— Krok 4: IKE, IKZE, PPK ———
function StepPension({ year, d }: { year: number; d: AdvisorData }): JSX.Element {
  const forecasts = trpc.taxFunding.salaryForecasts.useQuery({ year });
  return <>
    <Title title="IKE, IKZE i PPK — wpłaty i limity" lead="Wpłaty liczymy z transakcji na kontach oznaczonych jako IKE, IKZE lub PPK. Możesz je też wpisać ręcznie z zaświadczenia instytucji." />
    <Stack spacing={2}>{d.adults.map((p) => {
      const b: any = d.byPerson[p.id];
      if (!b) return <Panel key={p.id}><CircularProgress size={18} /></Panel>;
      const lim = b.limits;
      const ikzeAction = b.actions.find((a: any) => a.id === 'ikze');
      const ikeRows = b.rows.filter((x: any) => x.treatment === 'IKE'), ikzeRows = b.rows.filter((x: any) => x.treatment === 'IKZE'), ppkRows = b.rows.filter((x: any) => x.treatment === 'PPK');
      const ppk = (forecasts.data ?? []).filter((f) => f.personId === p.id && f.ppkEmployerBps > 0);
      const gross = ppk.reduce((n, f) => n + f.monthlyGrossMinor.reduce((m, v) => m + BigInt(v ?? '0'), 0n) + f.bonusMinor.reduce((m, v) => m + BigInt(v ?? '0'), 0n), 0n);
      const own = ppk.reduce((n, f) => n + gross * BigInt(f.ppkEmployeeBps) / 10000n, 0n), employer = ppk.reduce((n, f) => n + gross * BigInt(f.ppkEmployerBps) / 10000n, 0n);
      const youthOnly = BigInt(b.pitScale.youth?.exemptMinor ?? '0') > 0n && BigInt(b.pitScale.baseMinor ?? '0') === 0n;
      return <Stack key={p.id} spacing={1.5}>
        <Typography fontWeight={650}>{p.name}</Typography>
        <LimitCard title="IKZE" names={[...ikzeRows.map((x: any) => x.name), ...(lim.ikzeClosedNames ?? []).map((n: string) => `${n} (zamknięte)`)].join(', ')} paid={BigInt(lim.ikzePaidMinor)} limit={big(lim.ikzeMinor)} color="primary">
          <IkzeContributions year={year} personId={p.id} limits={lim} onSaved={() => void d.refresh()} />
          {ikzeAction?.savingMinor === '0' && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>Dopłata do IKZE nie obniży teraz podatku — dochód mieści się w kwocie wolnej.</Typography>}
          {ikzeAction?.savingMinor && ikzeAction.savingMinor !== '0' && <Panel tone="good" sx={{ mt: 1.5, p: 1.5 }}><Stack direction="row" justifyContent="space-between"><Typography variant="body2">Dopłata {zl(BigInt(lim.ikzeMinor) - BigInt(lim.ikzePaidMinor))} do 31 grudnia obniży PIT o</Typography><Typography sx={{ fontWeight: 700, color: 'success.main' }}>{zl(big(d.pit37?.mode === 'JOINT' && ikzeAction.jointSavingMinor ? ikzeAction.jointSavingMinor : ikzeAction.savingMinor))}</Typography></Stack></Panel>}
        </LimitCard>
        <LimitCard title="IKE" names={[...ikeRows.map((x: any) => x.name), ...(lim.ikeClosedNames ?? []).map((n: string) => `${n} (zamknięte)`)].join(', ')} paid={BigInt(lim.ikePaidMinor)} limit={big(lim.ikeMinor)} color="info"><Typography variant="body2" color="text.secondary">IKE nie zmienia podatku w tym roku. Zyski i dywidendy w IKE są wolne od 19%, jeśli nie wypłacisz przed 60. rokiem życia.</Typography>{ikeRows.map((r: any) => <PensionContributions key={r.accountId} year={year} row={r} onSaved={() => void d.refresh()} />)}</LimitCard>
        {(ppk.length > 0 || ppkRows.length > 0) && <Panel><Typography fontWeight={650}>PPK</Typography><Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(3,minmax(0,1fr))' }, gap: 1.5, mt: 1 }}>
          <Big small label="Twoje wpłaty" value={ppk.length ? zl(own) : '—'} caption="potrącane z pensji" />
          <Big small label="Pracodawca" value={ppk.length ? zl(employer) : '—'} caption="doliczone do przychodu w PIT-11" />
          <Big small label="Wartość rachunku" value={ppkRows.length ? zl(big(ppkRows[0].valueMinor)) : '—'} caption="dopłaty państwa bez podatku" />
        </Box></Panel>}
        {b.oki && <OkiTaxCard oki={b.oki} />}
        {youthOnly && !ikzeRows.length && <Panel tone="info"><Typography variant="body2"><b>{p.name}</b>: dopóki zarobki są zwolnione (ulga dla młodych), wpłata na IKZE nie obniży podatku — lepszy będzie IKE.</Typography></Panel>}
      </Stack>;
    })}</Stack>
  </>;
}

function LimitCard({ title, names, paid, limit, color, children }: { title: string; names: string; paid: bigint; limit: bigint | null; color: 'primary' | 'info'; children: ReactNode }): JSX.Element {
  const pct = limit !== null && limit > 0n ? Math.min(100, Number(paid * 10000n / limit) / 100) : 0;
  return <Card variant="outlined" data-limit-card={title}><CardContent>
    <Stack direction="row" justifyContent="space-between" gap={1} flexWrap="wrap"><Typography fontWeight={650}>{title}{names ? <Typography component="span" variant="body2" color="text.secondary"> · {names}</Typography> : null}</Typography><Typography variant="body2">wpłacono <b>{zl(paid)}</b>{limit === null ? ' · brak limitu na ten rok w aplikacji' : <> z {zl(limit)} · zostało <b>{zl(limit > paid ? limit - paid : 0n)}</b></>}</Typography></Stack>
    <LinearProgress variant="determinate" value={pct} color={color} sx={{ height: 10, borderRadius: 5, mt: 1 }} />
    <Box sx={{ mt: 1 }}>{children}</Box>
  </CardContent></Card>;
}

// ——— Krok 5: Inwestycje ———
function StepInvest({ year, d, onGoStep }: { year: number; d: AdvisorData; onGoStep: (n: number) => void }): JSX.Element {
  const [details, setDetails] = useState(false);
  const openDetails = () => { setDetails(true); setTimeout(() => document.getElementById('pit38-details')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  return <>
    <Title title="Inwestycje — podatek od zysków" lead="Ile zapłacisz przy obecnym stanie i ile kosztowałoby wyjście z każdego konta teraz. Decyzje sprawdzisz w kroku 6." />
    <Stack spacing={2}>{d.adults.map((p) => {
      const b: any = d.byPerson[p.id];
      if (!b) return <Panel key={p.id}><CircularProgress size={18} /></Panel>;
      if (!b.rows.length) return <Panel key={p.id}><Typography variant="body2"><b>{p.name}</b>: brak rachunków inwestycyjnych, IKE, IKZE ani PPK.</Typography></Panel>;
      const complete = b.pit38.totalMinor !== null;
      const losing = b.rows.flatMap((x: any) => x.losingPositions ?? []);
      return <Stack key={p.id} spacing={1.5} data-invest-person>
        <Stack direction="row" gap={1} alignItems="center"><Typography fontWeight={650}>{p.name}</Typography><Chip size="small" color={complete ? 'success' : 'warning'} label={complete ? 'kompletne' : 'do uzupełnienia'} /></Stack>
        {!complete && <CapitalFixList year={year} personId={p.id} blockers={b.pit38.blockers} onGoStep={onGoStep} onOpenDetails={openDetails} />}
        {/* Nagłówki w jednej linii, nazwa konta z oznaczeniem rodzaju pod spodem — bez łamania tekstu w wąskiej kolumnie doradcy. */}
        <Card variant="outlined"><Box sx={{ overflowX: 'auto' }}><Table size="small" data-invest-table sx={{ minWidth: 640, tableLayout: 'auto', '& th': { whiteSpace: 'nowrap', overflowWrap: 'normal', minWidth: 0 }, '& td': { verticalAlign: 'top', py: 1.25, minWidth: 0, overflow: 'visible', textOverflow: 'clip', whiteSpace: 'nowrap' } }}>
          <TableHead><TableRow><TableCell>Konto</TableCell><TableCell align="right">Wartość</TableCell><TableCell align="right">W tym roku</TableCell><TableCell align="right">Przy wyjściu teraz</TableCell><TableCell>Gdzie podatek</TableCell></TableRow></TableHead>
          <TableBody>{b.rows.map((x: any) => <TableRow key={x.accountId}>
            <TableCell sx={{ whiteSpace: 'normal', minWidth: 150 }}><Typography variant="body2" fontWeight={600}>{x.name}</Typography><Chip size="small" variant="outlined" label={x.treatment === 'STANDARD' ? 'zwykły' : x.treatment === 'UNKNOWN' ? 'rodzaj do ustalenia' : x.treatment} sx={{ mt: 0.5, mb: 0.25 }} />{x.treatment === 'STANDARD' && x.unrealizedGainMinor && <Typography variant="caption" color="text.secondary" display="block">wynik niezrealizowany {signed(BigInt(x.unrealizedGainMinor))}</Typography>}</TableCell>
            <TableCell align="right">{zl(big(x.valueMinor))}</TableCell>
            <TableCell align="right">{x.treatment === 'STANDARD' ? <><Box component="span">zysk {zl(big(x.realizedGainMinor))}</Box><YearGainEdit year={year} personId={p.id} accountId={x.accountId} name={x.name} override={x.yearOverride} onSaved={d.refresh} />{x.yearOverride ? <Typography variant="caption" color="warning.main" display="block">wpisane ręcznie</Typography> : <PendingGainHint year={year} personId={p.id} accountId={x.accountId} />}</> : <Typography variant="body2" color="text.secondary">bez podatku</Typography>}</TableCell>
            <TableCell align="right" sx={{ whiteSpace: 'normal' }}><Typography variant="body2" fontWeight={700} color={x.exit.taxMinor ? 'error.main' : 'text.secondary'}>{x.exit.taxMinor === null ? 'wymaga danych' : zl(big(x.exit.taxMinor))}</Typography>{x.exit.jointTaxMinor && <Typography variant="caption" color="text.secondary" display="block">wspólnie {zl(big(x.exit.jointTaxMinor))}</Typography>}<Typography variant="caption" color="text.secondary">{x.exit.label}</Typography></TableCell>
            <TableCell sx={{ whiteSpace: 'normal', minWidth: 120 }}>{x.treatment === 'STANDARD' ? 'PIT-38, 19%' : x.treatment === 'IKZE' ? 'PIT-37, skala' : x.treatment === 'OKI' ? 'zeznanie OKI (wartość aktywów)' : 'pobiera instytucja'}</TableCell>
          </TableRow>)}</TableBody>
        </Table></Box></Card>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' }, gap: 1.5 }}>
          <Panel><Typography fontWeight={650}>PIT-38 przy obecnym stanie</Typography>
            <Row label="Dochód ze sprzedaży" value={zl(big(b.pit38.realizedGainMinor))} />
            <Row label="Straty z lat ubiegłych" value={b.pit38.deductionMinor ? signed(-BigInt(b.pit38.deductionMinor)) : '—'} />
            <Row label="Podatek 19% + dywidendy" value={`${zl(big(b.pit38.saleTaxMinor))} + ${zl(big(b.pit38.dividendTaxMinor))}`} />
            <Box sx={{ borderTop: 1, borderColor: 'divider', mt: 1 }}><Row label="Do zapłaty" value={zl(big(b.pit38.totalMinor))} color="error.main" strong /></Box>
          </Panel>
          <Panel><Typography fontWeight={650}>Pozycje ze stratą na zwykłym koncie</Typography>
            {losing.slice(0, 6).map((l: any) => <Row key={l.label} label={l.label} value={signed(-BigInt(l.lossMinor))} color="error.main" />)}
            {!losing.length && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Brak pozycji ze stratą.</Typography>}
            {!!losing.length && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Sprzedaż w tym roku obniżyłaby PIT-38 — sprawdź w kroku 6.</Typography>}
          </Panel>
        </Box>
      </Stack>;
    })}
      <Box id="pit38-details"><TaxDisclosure key={String(details)} defaultExpanded={details} title="Szczegóły PIT-38: daty i kursy transakcji, warunki rachunków, straty z lat ubiegłych"><AdvancedTaxPanel year={year} /></TaxDisclosure></Box>
    </Stack>
  </>;
}

/** Każdy komunikat „do wyliczenia brakuje” z polem lub przyciskiem, który go naprawia — bez szukania po aplikacji. */
export function PitErrorFixes({ errors, stored, busy, apply, onOpen }: { errors: string[]; stored: AnnualTaxInput; busy: boolean; apply: (patch: Partial<AnnualTaxInput>) => void; onOpen: (v: AdvisorView) => void }): JSX.Element {
  const box = (checked: boolean, label: string, patch: (v: boolean) => Partial<AnnualTaxInput>) => <FormControlLabel sx={{ alignItems: 'center', mt: 0.5 }} control={<Checkbox size="small" checked={checked} disabled={busy} onChange={(e) => apply(patch(e.target.checked))} />} label={<Typography variant="body2">{label}</Typography>} />;
  const fix = (e: string): ReactNode => {
    const m = e.toLowerCase();
    if (m.includes('zlecenia są rozliczane')) return box(stored.qualifiedMandateConfirmed, 'Moje umowy zlecenia są rozliczane według skali (to nie ryczałt od umów do 200 zł miesięcznie u jednego zleceniodawcy), a przy uldze dla młodych spełniają jej warunki.', (v) => ({ qualifiedMandateConfirmed: v }));
    if (m.includes('kompletność rocznych danych')) return <>{box(stored.incomeComplete, 'Wpisałem wszystkie miejsca pracy i zlecenia za ten rok (brakujące miesiące jako prognoza).', (v) => ({ incomeComplete: v }))}{box(stored.scopeConfirmed, 'Rozliczam się według skali, bez zarejestrowanej firmy, 50% kosztów autorskich i dochodów z zagranicy (działalność nierejestrowaną wpiszesz osobno).', (v) => ({ scopeConfirmed: v }))}</>;
    if (m.includes('wpłaty na ikze')) return box(stored.ikzeConfirmed, 'To moje udokumentowane wpłaty na IKZE z tego roku; nie prowadzę działalności.', (v) => ({ ikzeConfirmed: v }));
    if (m.includes('odliczenia od dochodu')) return box(Boolean(stored.deductionsConfirmed), 'Mam dokumenty (faktury, potwierdzenia wpłat) i te wydatki nie zostały odliczone gdzie indziej.', (v) => ({ deductionsConfirmed: v }));
    if (m.includes('kwalifikację dodatkowych dochodów')) return box(stored.domesticScaleConfirmed && stored.exclusionsConfirmed, 'Dodatkowe przychody krajowe rozliczam według skali i nie dotyczą mnie wyłączenia ani szczególne przypadki.', (v) => ({ domesticScaleConfirmed: v, exclusionsConfirmed: v }));
    if (m.includes('sprzeczne z deklaracją')) return box(stored.noIncome, 'Nie mam przychodów w tym roku (odznacz, jeśli masz wpisane zarobki).', (v) => ({ noIncome: v }));
    if (m.includes('brak wpisów')) return <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.5 }}><Button size="small" variant="outlined" onClick={() => onOpen(2)}>Dodaj zarobki w kroku 2</Button>{box(stored.noIncome, 'Nie mam przychodów w tym roku', (v) => ({ noIncome: v }))}</Stack>;
    if (m.includes('wymaga pit-36')) return <Button size="small" variant="outlined" sx={{ mt: 0.5 }} disabled={busy} onClick={() => apply({ returnForm: 'AUTO' })}>Wybieraj formularz automatycznie (PIT-36)</Button>;
    if (m.includes('urodzenia') || m.includes('rezydencj')) return <Button size="small" variant="outlined" sx={{ mt: 0.5 }} onClick={() => onOpen(1)}>Uzupełnij w kroku 1</Button>;
    if (m.includes('koszt') || m.includes('składki') || m.includes('ikze wpisz') || m.includes('działalność')) return <Button size="small" variant="outlined" sx={{ mt: 0.5 }} onClick={() => onOpen(2)}>Popraw zarobki w kroku 2</Button>;
    return null;
  };
  return <Alert severity="warning" icon={false} sx={{ mt: 1.5, '& .MuiAlert-message': { width: '100%' } }} data-pit-fixes>
    <Typography variant="body2" fontWeight={650}>Do wyliczenia brakuje ({errors.length}):</Typography>
    <Box component="ol" sx={{ m: 0, mt: 0.75, pl: 2.5 }}>{errors.map((e) => <li key={e} style={{ marginBottom: 8 }}><Typography variant="body2">{e}</Typography>{fix(e)}</li>)}</Box>
  </Alert>;
}

/** Zaczyna rok od nowa: usuwa zarobki, prognozy, ulgi, potwierdzenia i ewidencję PIT-38 roku (osoby i transakcje zostają). */
function ResetYearButton({ year, d }: { year: number; d: AdvisorData }): JSX.Element {
  const [open, setOpen] = useState(false), [ok, setOk] = useState(false);
  const reset = trpc.taxFunding.resetYear.useMutation({ onSuccess: async () => { setOpen(false); setOk(false); await d.refresh(); } });
  return <>
    <Button color="error" onClick={() => setOpen(true)}>Zacznij od nowa</Button>
    {open && <Dialog open fullWidth maxWidth="sm" onClose={() => !reset.isLoading && setOpen(false)}><DialogTitle>Zacząć rok {year} od nowa?</DialogTitle><DialogContent><Stack spacing={1.5} pt={0.5}>
      <Typography variant="body2"><b>Usuniemy dla {year} r.:</b> zarobki (PIT-11 i prognozy), ulgi i odliczenia, wpłaty IKZE wpisane w PIT, potwierdzenia, odpowiedzi z kroku 1 oraz ewidencję PIT-38 (daty i kursy transakcji, straty, wykluczenia, kwoty wpisane ręcznie).</Typography>
      <Typography variant="body2"><b>Zostaną:</b> osoby w gospodarstwie, rachunki i ich właściciele oraz wszystkie transakcje i salda w aplikacji.</Typography>
      <FormControlLabel control={<Checkbox checked={ok} onChange={(e) => setOk(e.target.checked)} />} label="Rozumiem — chcę wyczyścić dane podatkowe tego roku." />
      {reset.error && <Alert severity="error">{reset.error.message}</Alert>}
    </Stack></DialogContent><DialogActions><Button disabled={reset.isLoading} onClick={() => setOpen(false)}>Anuluj</Button><Button color="error" variant="contained" disabled={!ok || reset.isLoading} onClick={() => reset.mutate({ year, confirm: 'ZACZNIJ OD NOWA' })}>{reset.isLoading ? 'Czyszczę…' : 'Wyczyść i zacznij od nowa'}</Button></DialogActions></Dialog>}
  </>;
}

/** Ręczna korekta „W tym roku” dla zwykłego rachunku: przychód i koszty (np. z PIT-8C) zamiast wyliczenia z transakcji. */
function YearGainEdit({ year, personId, accountId, name, override, onSaved }: { year: number; personId: string; accountId: string; name: string; override: { revenueMinor: string; costsMinor: string; note: string } | null; onSaved: () => Promise<void> }): JSX.Element {
  const context = trpc.taxFunding.advancedContext.useQuery({ year }, { refetchOnWindowFocus: false });
  const save = trpc.taxFunding.saveAdvanced.useMutation({ onSuccess: async () => { setOpen(false); await onSaved(); } });
  const [open, setOpen] = useState(false);
  const report = trpc.taxFunding.yearSalesPreview.useQuery({ year, personId }, { enabled: open, refetchOnWindowFocus: false });
  const bn = (v: string): bigint => big(v) ?? 0n;
  const sales = ((report.data as any)?.sales ?? []).filter((x: any) => x.accountId === accountId && !String(x.id).startsWith('override:'));
  const problems = ((report.data as any)?.problems ?? []).filter((x: any) => x.accountId === accountId);
  const pending = Number((report.data as any)?.unconfirmed ?? 0);
  const utils = trpc.useContext();
  const prepare = trpc.taxFunding.prepareImportedTrades.useMutation({ onSuccess: async () => { await utils.taxFunding.yearSalesPreview.invalidate(); await utils.taxFunding.capitalReport.invalidate(); await onSaved(); } });
  const [v, setV] = useState({ revenue: override ? inputMoney(override.revenueMinor) : '', costs: override ? inputMoney(override.costsMinor) : '', note: override?.note ?? 'PIT-8C' });
  const [error, setError] = useState('');
  const state = context.data?.state;
  const persist = (next: { revenueMinor: string; costsMinor: string; note: string } | null) => { if (!state) return; save.mutate({ ...state, accountYearOverrides: [...(state.accountYearOverrides ?? []).filter((o) => !(o.accountId === accountId && o.year === year)), ...(next ? [{ accountId, year, ...next }] : [])] }); };
  const gain = (() => { try { return BigInt(parsePlanningMoney(v.revenue || '0')) - BigInt(parsePlanningMoney(v.costs || '0')); } catch { return null; } })();
  return <>
    <Tooltip title="Zobacz, jak wyliczono zysk tego roku, i popraw go w razie potrzeby (np. kwotami z PIT-8C)"><IconButton size="small" aria-label={`Jak wyliczono zysk — ${name}`} onClick={() => setOpen(true)}><EditOutlinedIcon fontSize="small" /></IconButton></Tooltip>
    {open && <Dialog open fullWidth maxWidth="md" onClose={() => !save.isLoading && setOpen(false)}><DialogTitle>Zysk w {year} — {name}</DialogTitle><DialogContent><Stack spacing={2} pt={0.5}>
      <Typography fontWeight={650}>Jak to wyliczyliśmy</Typography>
      <Typography variant="body2" color="text.secondary">Każda sprzedaż w {year} r.: przychód (kurs NBP z dnia poprzedzającego) minus koszt zakupu najstarszych akcji (FIFO) i prowizje.</Typography>
      {!override && pending > 0 && <Alert severity="warning" action={<Button color="inherit" size="small" disabled={prepare.isLoading} onClick={() => prepare.mutate({ year, personId })}>{prepare.isLoading ? 'Potwierdzam…' : 'Potwierdź transakcje z importu'}</Button>}>Wyliczenie wstępne: {pending} {pending === 1 ? 'transakcja z importu nie ma' : 'transakcji z importu nie ma'} jeszcze potwierdzonych dat i kursów NBP, więc nie wchodzi do PIT-38. Poniżej kwoty po potwierdzeniu (data z brokera, kurs NBP z dnia poprzedniego).</Alert>}
      {prepare.error && <Alert severity="error">{prepare.error.message}</Alert>}
      {report.error && <Alert severity="error">{report.error.message}</Alert>}
      {report.isLoading ? <CircularProgress size={18} /> : override ? <Alert severity="warning">Dla tego rachunku używasz kwot wpisanych ręcznie — wyliczenie z transakcji jest pominięte. Użyj „Wróć do wyliczenia”, aby je przywrócić.</Alert> : sales.length ? <Box sx={{ overflowX: 'auto' }}><Table size="small" data-gain-breakdown sx={{ minWidth: 560, tableLayout: 'auto' }}>
        <TableHead><TableRow><TableCell>Data</TableCell><TableCell>Sprzedaż</TableCell><TableCell align="right">Przychód</TableCell><TableCell align="right">Koszt</TableCell><TableCell align="right">Zysk / strata</TableCell></TableRow></TableHead>
        <TableBody>{sales.map((x: any) => <TableRow key={x.id}><TableCell sx={{ whiteSpace: 'nowrap' }}>{x.date}</TableCell><TableCell sx={{ whiteSpace: 'normal' }}>{x.label}</TableCell><TableCell align="right">{zl(bn(x.revenueMinor))}</TableCell><TableCell align="right">{zl(bn(x.costMinor))}</TableCell><TableCell align="right" sx={{ color: bn(x.gainMinor) < 0n ? 'error.main' : 'success.main', fontWeight: 600 }}>{signed(bn(x.gainMinor))}</TableCell></TableRow>)}
          <TableRow sx={{ '& td': { fontWeight: 700 } }}><TableCell colSpan={2}>Razem</TableCell><TableCell align="right">{zl(sales.reduce((a: bigint, x: any) => a + bn(x.revenueMinor), 0n))}</TableCell><TableCell align="right">{zl(sales.reduce((a: bigint, x: any) => a + bn(x.costMinor), 0n))}</TableCell><TableCell align="right">{signed(sales.reduce((a: bigint, x: any) => a + bn(x.gainMinor), 0n))}</TableCell></TableRow></TableBody>
      </Table></Box> : <Alert severity="info">Brak sprzedaży w {year} r. na tym rachunku w zaimportowanych transakcjach.</Alert>}
      {!override && problems.length > 0 && <Alert severity="error"><b>Nie liczą się ({problems.length}):</b><Box component="ul" sx={{ m: 0, pl: 2.5 }}>{problems.slice(0, 12).map((x: any) => <li key={x.tradeId}><Typography variant="body2"><b>{x.label}</b> — {x.reason}</Typography></li>)}</Box>{problems.length > 12 && <Typography variant="caption">…i {problems.length - 12} kolejnych.</Typography>}</Alert>}
      <Typography fontWeight={650} sx={{ pt: 1 }}>Popraw ręcznie (np. z PIT-8C)</Typography>
      <Typography variant="body2" color="text.secondary">Kwoty z PIT-8C od brokera zastąpią wyliczenie z transakcji tego rachunku w PIT-38 (także gdy historia jest niepełna).</Typography>
      <TextField label="Przychód ze sprzedaży (PLN)" value={v.revenue} onChange={(e) => setV({ ...v, revenue: e.target.value })} inputProps={{ inputMode: 'decimal' }} />
      <TextField label="Koszty uzyskania przychodu (PLN)" value={v.costs} onChange={(e) => setV({ ...v, costs: e.target.value })} inputProps={{ inputMode: 'decimal' }} />
      <TextField label="Źródło" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      <Typography variant="body2">Zysk (dochód): <b>{gain === null ? '—' : signed(gain)}</b></Typography>
      {(error || save.error) && <Alert severity="error">{error || save.error?.message}</Alert>}
    </Stack></DialogContent><DialogActions>
      {override && <Button color="warning" disabled={save.isLoading} onClick={() => persist(null)} sx={{ mr: 'auto' }}>Wróć do wyliczenia</Button>}
      <Button disabled={save.isLoading} onClick={() => setOpen(false)}>Anuluj</Button>
      <Button variant="contained" disabled={save.isLoading || !state} onClick={() => { try { setError(''); persist({ revenueMinor: parsePlanningMoney(v.revenue || '0'), costsMinor: parsePlanningMoney(v.costs || '0'), note: v.note.trim() }); } catch { setError('Sprawdź kwoty: nieujemne, najwyżej dwa miejsca po przecinku.'); } }}>Zapisz</Button>
    </DialogActions></Dialog>}
  </>;
}

/** Pod kwotą „W tym roku”: ile wyniesie zysk po potwierdzeniu transakcji z importu (gdy część nie jest jeszcze potwierdzona). */
function PendingGainHint({ year, personId, accountId }: { year: number; personId: string; accountId: string }): JSX.Element | null {
  const preview = trpc.taxFunding.yearSalesPreview.useQuery({ year, personId }, { refetchOnWindowFocus: false, staleTime: 60_000 });
  const data: any = preview.data;
  if (!data || !Number(data.unconfirmed)) return null;
  const gain = (data.sales ?? []).filter((x: any) => x.accountId === accountId).reduce((n: bigint, x: any) => n + BigInt(x.gainMinor), 0n);
  const count = (data.sales ?? []).filter((x: any) => x.accountId === accountId).length;
  if (!count) return null;
  return <Typography variant="caption" color="warning.main" display="block" data-pending-gain>wstępnie {signed(gain)} z {count} sprzedaży — potwierdź transakcje (ołówek)</Typography>;
}
