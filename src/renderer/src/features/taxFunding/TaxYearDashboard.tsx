// Pulpit roku (makieta „Podatki — wariant B”): karta dla każdego rozliczenia, wspólna lista „co zostało”,
// podstawa szacunku i osobna sekcja finansowania celów. Kroki otwierają ścieżki (wariant C).
import { useState } from 'react';
import { alpha, Alert, Box, Button, Card, CardContent, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { annualReturnDeadlineLabel } from '@shared/taxDeadlines';
import { recentTaxYears, type JourneyForm } from '@shared/taxJourney';
import { planningMoney } from './TaxCalculatorPanel';
import { TaxYearNotice } from './TaxYearNotice';
import { buildTodo, pitStepStatus, type PitStep, type TodoItem } from './taxPathModel';

export type TaxView = { kind: 'DASHBOARD' } | { kind: 'PIT'; step: PitStep } | { kind: 'INVEST'; step: 1 | 2 | 3 } | { kind: 'FUNDING' } | { kind: 'DATA' };
type Tone = 'ok' | 'warn' | 'info';
const toneChip: Record<Tone, 'success' | 'warning' | 'default'> = { ok: 'success', warn: 'warning', info: 'default' };
const abs = (v: bigint) => (v < 0n ? -v : v);

function FormCard({ title, status, tone, value, caption, progress, progressLabel, cta, onCta, secondary, testId }: { title: string; status: string; tone: Tone; value: string; caption: string; progress: number; progressLabel: string; cta: string; onCta: () => void; secondary?: { label: string; onClick: () => void }; testId: string }): JSX.Element {
  return <Card variant="outlined" data-tax-card={testId} sx={{ height: '100%' }}><CardContent sx={{ p: 2.5, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 1.25, '&:last-child': { pb: 2.5 } }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}><Typography component="h3" sx={{ fontSize: 15, fontWeight: 650 }}>{title}</Typography><Chip size="small" color={toneChip[tone]} variant={tone === 'info' ? 'outlined' : 'filled'} label={status} /></Stack>
    <Typography sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums' }}>{value}</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>{caption}</Typography>
    <LinearProgress variant="determinate" value={progress} aria-label={`${title}: ${progressLabel}`} color={tone === 'ok' ? 'primary' : tone === 'warn' ? 'warning' : 'inherit'} sx={{ height: 8, borderRadius: 4, bgcolor: 'action.hover', color: 'text.disabled' }} />
    <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap" sx={{ mt: 'auto', pt: 0.5 }}>
      <Typography variant="caption" color="text.secondary">{progressLabel}</Typography>
      <Stack direction="row" gap={1} alignItems="center">{secondary && <Button size="small" onClick={secondary.onClick}>{secondary.label}</Button>}<Button variant={tone === 'ok' ? 'outlined' : 'contained'} onClick={onCta}>{cta}</Button></Stack>
    </Stack>
  </CardContent></Card>;
}

export function TaxYearDashboard({ year, onYear, onOpen }: { year: number; onYear: (year: number) => void; onOpen: (view: TaxView) => void }): JSX.Element {
  const overview = trpc.taxFunding.overview.useQuery({ year });
  const report = trpc.taxFunding.taxReport.useQuery({ year });
  const journey = trpc.taxFunding.journey.useQuery({ year });
  const scenarios = trpc.taxFunding.scenarios.useQuery({ page: 0, size: 3 });
  const [formsOpen, setFormsOpen] = useState(false);
  const data = overview.data, r = report.data, j = journey.data;
  const error = overview.error ?? report.error ?? journey.error;
  if (error) return <Alert severity="error" action={<Button onClick={() => { void overview.refetch(); void report.refetch(); void journey.refetch(); }}>Ponów</Button>}>{error.message}</Alert>;
  if (!data || !r || !j) return <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Wczytuję rozliczenie {year}…</Typography></Stack>;

  const forms = j.state.forms;
  const showPit = !forms.length || forms.some((f) => f !== 'PIT38');
  const showPit38 = !forms.length || forms.includes('PIT38');
  const steps = pitStepStatus({ people: data.people, incomes: data.incomes, settings: r.settings, report: r.people });
  const doneSteps = Object.values(steps).filter(Boolean).length;
  const firstOpen = ([1, 2, 3, 4, 5] as PitStep[]).find((s) => !steps[s]) ?? 5;
  const computed = r.people.filter((p) => p.refundMinor !== null);
  const total = computed.reduce((n, p) => n + BigInt(p.refundMinor!), 0n);
  const pitForms = [...new Set(r.people.map((p) => p.form))].join(' / ') || 'PIT-37';
  const pitTone: Tone = !data.people.length ? 'info' : computed.length === r.people.length && r.people.length ? (j.forecastCount ? 'warn' : 'ok') : 'warn';
  const pitStatus = !data.people.length ? 'Nie rozpoczęto' : computed.length === r.people.length && r.people.length ? (j.forecastCount ? 'Wstępny' : 'Szacunek gotowy') : 'Do uzupełnienia';
  const pitValue = computed.length && computed.length === r.people.length ? `≈ ${planningMoney(String(abs(total)))} ${total < 0n ? 'do dopłaty' : 'zwrotu'}` : '—';
  const pitCaption = !data.people.length ? 'Zacznij od osób, które się rozliczają, i kwot z PIT-11.' : r.people.map((p) => p.refundMinor === null ? `${p.name}: brak wyliczenia` : `${p.name}: ${BigInt(p.refundMinor) < 0n ? 'dopłata' : 'zwrot'} ${planningMoney(String(abs(BigInt(p.refundMinor))))}`).join(' · ') + (j.forecastCount ? ` · ${j.forecastCount} ${j.forecastCount === 1 ? 'prognoza' : 'prognozy'}` : '');
  const advancedStatus = j.statuses.ADVANCED ?? 'Nie rozpoczęto';
  const investTone: Tone = advancedStatus === 'Uzupełniono' ? 'ok' : advancedStatus === 'Nie rozpoczęto' ? 'info' : 'warn';
  const investAccounts = data.accounts.filter((a) => a.isActive && ['INVESTMENT', 'BOND'].includes(a.type));
  const ikzeTotal = r.settings.reduce((n, s) => n + BigInt(s.ikzeMinor), 0n);
  const ikzeUnconfirmed = r.settings.some((s) => BigInt(s.ikzeMinor) > 0n && !s.ikzeConfirmed);
  const pensionAccounts = data.accounts.filter((a) => ['IKE', 'IKZE'].includes(a.taxTreatment));
  const ppkAccounts = data.accounts.filter((a) => a.taxTreatment === 'PPK');
  const todo = buildTodo({ report: r.people, issues: data.issues, forecastCount: j.forecastCount });
  const evidenceTotal = j.documentCount + j.forecastCount + j.manualCount;
  const openTodo = (item: TodoItem) => onOpen(item.area === 'PIT' ? { kind: 'PIT', step: item.step ?? 4 } : item.area === 'INVEST' ? { kind: 'INVEST', step: 1 } : { kind: 'FUNDING' });

  return <Stack spacing={3} data-tax-dashboard>
    <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1.5} flexWrap="wrap">
      <Typography variant="body2" color="text.secondary">Rok {year} · zeznanie składasz do {annualReturnDeadlineLabel(year)}</Typography>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
        <TextField select size="small" label="Rok podatkowy" value={year} onChange={(e) => onYear(Number(e.target.value))} sx={{ minWidth: 150 }}>{recentTaxYears(new Date().getFullYear()).map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}</TextField>
        <Button variant="outlined" onClick={() => setFormsOpen(true)}>Zmień formularze</Button>
        <Button onClick={() => onOpen({ kind: 'DATA' })}>Wszystkie dane roku</Button>
      </Stack>
    </Stack>
    <TaxYearNotice year={year} />

    <Box component="section" aria-labelledby="tax-forms-title">
      <Typography id="tax-forms-title" component="h2" sx={{ fontSize: 16, fontWeight: 650, mb: 1.25 }}>Twoje rozliczenia</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2, minmax(0,1fr))', xl: 'repeat(3, minmax(0,1fr))' }, gap: 2 }}>
        {showPit && <FormCard testId="pit" title={`${pitForms} · praca i zlecenia`} status={pitStatus} tone={pitTone} value={pitValue} caption={pitCaption} progress={doneSteps * 20} progressLabel={`${doneSteps} z 5 kroków`} cta={doneSteps === 5 ? 'Zobacz wynik' : 'Kontynuuj'} onCta={() => onOpen({ kind: 'PIT', step: doneSteps === 5 ? 5 : firstOpen })} />}
        {showPit38 && <FormCard testId="pit38" title="PIT-38 · inwestycje" status={advancedStatus} tone={investTone} value={investAccounts.length ? `${investAccounts.length} ${investAccounts.length === 1 ? 'rachunek' : 'rachunki'}` : 'Brak rachunków'} caption="Sprzedaż akcji i ETF ze zwykłych rachunków — liczona osobno od PIT według skali. Porównasz wynik z PIT-8C od brokera." progress={advancedStatus === 'Uzupełniono' ? 100 : advancedStatus === 'Nie rozpoczęto' ? 0 : 50} progressLabel={advancedStatus === 'Uzupełniono' ? 'sprawdzone' : 'rachunki → sprzedaże i wynik'} cta={advancedStatus === 'Nie rozpoczęto' ? 'Zacznij' : 'Otwórz'} onCta={() => onOpen({ kind: 'INVEST', step: advancedStatus === 'Nie rozpoczęto' ? 1 : 2 })} secondary={{ label: 'Według kont', onClick: () => onOpen({ kind: 'INVEST', step: 3 }) }} />}
        <FormCard testId="pension" title={ppkAccounts.length ? 'IKE, IKZE i PPK' : 'IKE i IKZE'} status={ikzeUnconfirmed ? 'Do potwierdzenia' : ikzeTotal > 0n ? 'Wpłaty wpisane' : 'Opcjonalne'} tone={ikzeUnconfirmed ? 'warn' : ikzeTotal > 0n ? 'ok' : 'info'} value={ikzeTotal > 0n ? `${planningMoney(String(ikzeTotal))} na IKZE` : 'Brak wpłat IKZE'} caption={`Wpłaty IKZE obniżają PIT według skali. ${pensionAccounts.length ? `Rachunki IKE/IKZE: ${pensionAccounts.length}.` : 'Nie oznaczono rachunków IKE/IKZE.'}${ppkAccounts.length ? ` PPK: ${ppkAccounts.length} — wpłata pracodawcy jest już w przychodzie z PIT-11.` : ''} Wypłaty i zwroty sprawdzisz osobno.`} progress={ikzeUnconfirmed ? 50 : ikzeTotal > 0n ? 100 : 0} progressLabel={ikzeUnconfirmed ? 'potwierdź wpłaty' : 'odliczenie w kroku „Ulgi”'} cta="Wpłaty IKZE" onCta={() => onOpen({ kind: 'PIT', step: 3 })} secondary={{ label: 'Symuluj wypłatę', onClick: () => onOpen({ kind: 'INVEST', step: 3 }) }} />
      </Box>
    </Box>

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) 320px' }, gap: 2, alignItems: 'start' }}>
      <Card variant="outlined" component="section" aria-labelledby="tax-todo-title"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap"><Typography id="tax-todo-title" component="h2" sx={{ fontSize: 16, fontWeight: 650 }}>Co zostało do zrobienia</Typography><Typography variant="caption" color="text.secondary">od kroków, które blokują wynik</Typography></Stack>
        {!todo.length ? <Typography variant="body2" sx={{ mt: 1.5 }}>Nie widzimy braków w danych. Sprawdź wynik i porównaj go z dokumentami przed złożeniem zeznania.</Typography>
          : <Stack component="ol" sx={{ listStyle: 'none', m: 0, mt: 1, p: 0 }}>{todo.slice(0, 8).map((item) => <Box component="li" key={item.key} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: '72px minmax(0,1fr) auto' }, gap: 1.5, alignItems: 'center', py: 1.25, borderTop: 1, borderColor: 'divider' }}>
            <Chip size="small" label={item.form} sx={{ display: { xs: 'none', sm: 'inline-flex' }, fontWeight: 650 }} />
            <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={650}>{item.what}</Typography><Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>{item.why}</Typography></Box>
            <Button size="small" variant="outlined" onClick={() => openTodo(item)}>{item.step ? `Krok ${item.step}` : 'Otwórz'}</Button>
          </Box>)}</Stack>}
        {todo.length > 8 && <Typography variant="caption" color="text.secondary">i {todo.length - 8} więcej — pojawią się po uzupełnieniu powyższych.</Typography>}
      </CardContent></Card>
      <Card variant="outlined" sx={{ bgcolor: 'action.hover' }}><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <Typography component="h2" sx={{ fontSize: 15, fontWeight: 650 }}>Na czym opiera się szacunek</Typography>
        {evidenceTotal ? <>
          <Box aria-hidden sx={{ display: 'flex', height: 12, borderRadius: 2, overflow: 'hidden', mt: 1.5 }}>{([[j.documentCount, 'primary.main'], [j.forecastCount, 'warning.main'], [j.manualCount, 'text.disabled']] as Array<[number, string]>).filter(([n]) => n > 0).map(([n, color]) => <Box key={color} sx={{ width: `${n / evidenceTotal * 100}%`, bgcolor: color }} />)}</Box>
          <Box component="dl" sx={{ m: 0, mt: 1.25, display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', '& dd': { m: 0, fontWeight: 650 } }}>
            {([['z dokumentów', j.documentCount, 'primary.main'], ['prognozy', j.forecastCount, 'warning.main'], ['wpisy ręczne', j.manualCount, 'text.disabled']] as Array<[string, number, string]>).map(([label, n, color]) => <Box key={label} sx={{ display: 'contents' }}><Typography component="dt" variant="body2"><Box component="span" aria-hidden sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '3px', bgcolor: color, mr: 0.75 }} />{label}</Typography><Typography component="dd" variant="body2">{n}</Typography></Box>)}
          </Box>
        </> : <Typography variant="body2" sx={{ mt: 1 }}>Nie ma jeszcze wpisów przychodów.</Typography>}
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>To szacunek, nie gotowe zeznanie. Zawiera ulgę na dzieci. Nie liczymy rozliczenia samotnego rodzica, dochodów dzieci, działalności ani dochodów zagranicznych.</Typography>
      </CardContent></Card>
    </Box>

    <Card variant="outlined" component="section" aria-labelledby="tax-funding-title"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} gap={1.5}>
        <Box><Typography variant="body2" color="text.secondary">Finansowanie celów</Typography><Typography id="tax-funding-title" component="h2" sx={{ fontSize: 18, fontWeight: 650, mt: 0.25 }}>Skąd wziąć pieniądze na większy wydatek</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: '72ch' }}>Porównaj źródła — konto, obligacje, inwestycje, IKE — z ich opłatami i podatkiem. Symulacja nie sprzedaje aktywów ani nie wykonuje przelewów.</Typography></Box>
        <Button variant="contained" sx={{ flexShrink: 0 }} onClick={() => onOpen({ kind: 'FUNDING' })}>{scenarios.data?.total ? 'Otwórz plany' : 'Zaplanuj cel'}</Button>
      </Stack>
      {!!scenarios.data?.items.length && <Stack spacing={1} sx={{ mt: 2 }}>{scenarios.data.items.map((item: any) => { const min = BigInt(item.snapshot.result.minAvailableMinor); return <Stack key={item.id} direction="row" justifyContent="space-between" gap={1.5} flexWrap="wrap" sx={(t) => ({ p: 1.5, borderRadius: 2, border: 1, borderColor: min < 0n ? alpha(t.palette.warning.main, 0.5) : 'divider' })}><Box><Typography variant="body2" fontWeight={650}>{item.name}</Typography><Typography variant="caption" color="text.secondary">Zapisano {new Date(item.createdAt).toLocaleDateString('pl-PL')} · wydatki {planningMoney(item.snapshot.result.expensesMinor)}</Typography></Box><Typography variant="body2" sx={{ fontWeight: 650, color: min < 0n ? 'warning.main' : 'success.main', alignSelf: 'center' }}>{min < 0n ? `Brakuje ≈ ${planningMoney(String(-min))}` : 'Plan się bilansuje'}</Typography></Stack>; })}</Stack>}
    </CardContent></Card>

    {formsOpen && <FormsDialog year={year} forms={forms} onClose={() => setFormsOpen(false)} />}
  </Stack>;
}

function FormsDialog({ year, forms: initial, onClose }: { year: number; forms: JourneyForm[]; onClose: () => void }): JSX.Element {
  const [forms, setForms] = useState<JourneyForm[]>(initial);
  const utils = trpc.useContext();
  const save = trpc.taxFunding.updateJourney.useMutation({ onSuccess: async () => { await utils.taxFunding.journey.invalidate(); onClose(); } });
  const options: Array<[JourneyForm, string, string]> = [['PIT37', 'PIT-37', 'praca, zlecenia — podatek pobierał płatnik'], ['PIT36', 'PIT-36', 'przychody według skali bez płatnika'], ['PIT38', 'PIT-38', 'sprzedaż akcji i ETF']];
  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="sm"><DialogTitle>Które formularze składasz za {year}?</DialogTitle><DialogContent><Stack spacing={1} pt={0.5}>
    {options.map(([id, label, text]) => <FormControlLabel key={id} sx={{ m: 0, p: 1, border: 1, borderColor: forms.includes(id) ? 'primary.main' : 'divider', borderRadius: 2, alignItems: 'flex-start' }} control={<Checkbox checked={forms.includes(id)} onChange={(e) => setForms(e.target.checked ? [...forms, id] : forms.filter((f) => f !== id))} />} label={<Box sx={{ pt: 1 }}><Typography variant="body2" fontWeight={650}>{label}</Typography><Typography variant="caption" color="text.secondary">{text}</Typography></Box>} />)}
    <Typography variant="caption" color="text.secondary">Wybór pokazuje lub ukrywa karty na pulpicie. Wpisane dane zostają.</Typography>
    {save.error && <Alert severity="error">{save.error.message}</Alert>}
  </Stack></DialogContent><DialogActions><Button onClick={onClose} disabled={save.isLoading}>Anuluj</Button><Button variant="contained" disabled={!forms.length || save.isLoading} onClick={() => save.mutate({ year, forms })}>Zapisz</Button></DialogActions></Dialog>;
}
