// Prosta ścieżka PIT-36/37: 5 krótkich kroków, jedno zadanie na ekran, szacunek na bieżąco po prawej.
// Kroki: osoby → zarobki → ulgi i IKZE → potwierdzenia → wynik (brutto/netto na osobę i razem).
import { useState } from 'react';
import { alpha, Alert, Box, Button, Card, CardContent, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { trpc } from '../../trpc';
import { annualDefaults, annualTaxInput, type AnnualTaxInput } from '@shared/taxPlanning';
import { incomeInput, type TaxIncomeInput } from '@shared/taxFunding';
import type { StoredSalaryForecast } from '@shared/salaryForecast';
import { internetReliefNeedsContinuation, unregisteredQuarterLimitMinor } from '@shared/taxYears';
import { warsawToday } from '@shared/warsawToday';
import { inputMoney, parsePlanningMoney, planningMoney, TaxCalculatorPanel } from './TaxCalculatorPanel';
import { Basics } from './TaxSetupWizard';
import { IncomeForm } from './TaxFundingTab';
import { TaxDisclosure } from './TaxDisclosure';
import { SALARY_FORECAST_NOTE_PREFIX, SalaryForecastDialog } from './SalaryForecastDialog';
import { NetIncomeDialog } from './NetIncomeDialog';
import { birthday26, isPit11Entry, salaryForecastEmployer, pit11Entries, PIT11_NOTE_PREFIX, pit11Payer, pit11Plan, PIT_STEPS, pitStepStatus, stepForMessage, type PitStep } from './taxPathModel';

export const UNREGISTERED_NOTE_PREFIX = 'Działalność nierejestrowana';
const isUnregistered = (row: any) => row.sourceType === 'DOMESTIC_SCALE' && String(row.note ?? '').startsWith(UNREGISTERED_NOTE_PREFIX);
const sourceNames: Record<string, string> = { EMPLOYMENT: 'Umowa o pracę', MANDATE: 'Umowa zlecenia', DOMESTIC_SCALE: 'Krajowe bez płatnika', IKZE_RETURN: 'Zwrot IKZE' };
const evidenceNames: Record<string, string> = { DOCUMENT: 'z dokumentu', MANUAL: 'wpis ręczny', ESTIMATE: 'prognoza' };
const dateLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pl-PL');
const LAST: PitStep = 5;
const big = (v: string | null | undefined) => (v === null || v === undefined ? null : BigInt(v));
const abs = (n: bigint) => (n < 0n ? -n : n);

export function PitPath({ year, initialStep, onExit, onOpenData }: { year: number; initialStep: PitStep; onExit: () => void; onOpenData: () => void }): JSX.Element {
  const [step, setStep] = useState<PitStep>(initialStep);
  const setup = trpc.taxFunding.setup.useQuery({ year }, { refetchOnWindowFocus: false });
  const overview = trpc.taxFunding.overview.useQuery({ year });
  const report = trpc.taxFunding.taxReport.useQuery({ year });
  const utils = trpc.useContext();
  const refresh = async () => { await Promise.all([utils.taxFunding.setup.invalidate(), utils.taxFunding.overview.invalidate(), utils.taxFunding.taxReport.invalidate(), utils.taxFunding.journey.invalidate(), utils.taxFunding.salaryForecasts.invalidate()]); };
  const data = overview.data, r = report.data;
  const status = data && r ? pitStepStatus({ people: data.people, incomes: data.incomes, settings: r.settings, report: r.people }) : null;
  const error = setup.error ?? overview.error ?? report.error;
  const loading = !setup.data || !data || !r;
  return <Stack spacing={2.5} data-tax-path>
    <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
      <Button startIcon={<ArrowBackRoundedIcon />} onClick={onExit}>Pulpit podatków</Button>
      <Typography variant="body2" color="text.secondary">PIT-36 / PIT-37 za {year}</Typography>
      <Box sx={{ flex: 1 }} />
      <Button size="small" onClick={onOpenData}>Wszystkie dane roku</Button>
    </Stack>
    <Box component="ol" aria-label="Kroki rozliczenia PIT" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: `repeat(${PIT_STEPS.length}, minmax(0, 1fr))`, gap: 1 }}>
      {PIT_STEPS.map(({ step: id, title, short }) => {
        const current = id === step, done = !!status?.[id];
        return <Box component="li" key={id}><Button fullWidth aria-current={current ? 'step' : undefined} onClick={() => setStep(id)} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 1, p: 0.75, textAlign: 'left', color: current || done ? 'text.primary' : 'text.secondary' }}>
          <Box component="span" aria-hidden sx={{ height: 6, borderRadius: 3, bgcolor: current || done ? 'primary.main' : 'action.hover' }} />
          <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: current ? 650 : 500, fontSize: 14 }}>
            <Box component="span" sx={(t) => ({ width: 24, height: 24, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, bgcolor: done ? 'primary.main' : current ? alpha(t.palette.primary.main, 0.14) : 'action.hover', color: done ? 'primary.contrastText' : current ? 'primary.main' : 'text.secondary' })}>{done ? '✓' : id}</Box>
            <Box component="span" sx={{ minWidth: 0, display: { xs: 'none', md: 'inline' } }}>{title}</Box><Box component="span" sx={{ display: { xs: 'inline', md: 'none' } }}>{short}</Box>
          </Box>
        </Button></Box>;
      })}
    </Box>
    {error && <Alert severity="error" action={<Button onClick={() => void refresh()}>Ponów</Button>}>{error.message}</Alert>}
    {loading && !error && <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Wczytuję dane rozliczenia…</Typography></Stack>}
    {!loading && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) 320px' }, gap: 2.5, alignItems: 'start' }}>
      <Card variant="outlined" sx={{ minWidth: 0 }}><CardContent sx={{ p: { xs: 2.5, md: 3.5 }, '&:last-child': { pb: { xs: 2.5, md: 3.5 } } }}>
        <Typography variant="body2" color="text.secondary" fontWeight={600}>Krok {step} z {LAST}</Typography>
        {step === 1 && <><StepTitle title="Kto się rozlicza?" lead="Podaj osoby, które składają PIT, i sposób rozliczenia (osobno albo wspólnie z małżonkiem). Z liczby dzieci wyliczymy ulgę na dzieci." /><Basics context={setup.data!} year={year} submitLabel="Zapisz i przejdź do zarobków" onSaved={async () => { await refresh(); setStep(2); }} /></>}
        {step === 2 && <IncomeStep year={year} data={data!} settings={r!.settings} onSaved={refresh} />}
        {step === 3 && <ReliefStep year={year} data={data!} report={r!} onSaved={refresh} />}
        {step === 4 && <ConfirmStep year={year} data={data!} report={r!} onSaved={refresh} />}
        {step === 5 && <ResultStep year={year} data={data!} report={r!} onGo={setStep} />}
        <Stack direction="row" justifyContent="space-between" gap={1} flexWrap="wrap" sx={{ mt: 3.5, pt: 2.5, borderTop: 1, borderColor: 'divider' }}>
          <Button variant="outlined" disabled={step === 1} onClick={() => setStep((step - 1) as PitStep)}>Wstecz</Button>
          {step < LAST ? <Button variant="contained" onClick={() => setStep((step + 1) as PitStep)}>Dalej: {PIT_STEPS[step]!.title.charAt(0).toLowerCase() + PIT_STEPS[step]!.title.slice(1)}</Button> : <Button variant="contained" onClick={onExit}>Wróć do pulpitu</Button>}
        </Stack>
      </CardContent></Card>
      <LiveEstimate report={r!} onGo={setStep} />
    </Box>}
  </Stack>;
}

function StepTitle({ title, lead }: { title: string; lead: string }): JSX.Element {
  return <Box sx={{ mb: 2.5 }}><Typography component="h2" sx={{ fontSize: { xs: 22, md: 26 }, fontWeight: 650, mt: 0.5 }}>{title}</Typography><Typography color="text.secondary" sx={{ mt: 0.75, maxWidth: '68ch', lineHeight: 1.55 }}>{lead}</Typography></Box>;
}

function LiveEstimate({ report, onGo }: { report: any; onGo: (step: PitStep) => void }): JSX.Element {
  const computed = report.people.filter((p: any) => p.refundMinor !== null);
  const total = computed.reduce((n: bigint, p: any) => n + BigInt(p.refundMinor), 0n);
  return <Stack spacing={2} sx={{ position: { lg: 'sticky' }, top: { lg: 16 } }}>
    <Card variant="outlined" sx={(t) => ({ bgcolor: alpha(t.palette.primary.main, t.palette.mode === 'dark' ? 0.1 : 0.05), borderColor: alpha(t.palette.primary.main, 0.3) })}><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
      <Typography variant="body2" color="text.secondary">Na bieżąco</Typography>
      {!report.people.length && <Typography variant="body2" sx={{ mt: 1 }}>Dodaj osobę w kroku 1, aby zobaczyć szacunek.</Typography>}
      <Stack spacing={2} sx={{ mt: 1 }}>{report.people.map((p: any) => {
        const refund = big(p.refundMinor);
        return <Box key={p.personId}>
          <Typography variant="body2" color="text.secondary">{p.name} · {p.form}</Typography>
          {refund === null ? <><Typography sx={{ fontSize: 20, fontWeight: 650, mt: 0.25 }}>Brak wyliczenia</Typography>{p.errors[0] && <Button size="small" sx={{ mt: 0.5, ml: -1, textAlign: 'left', justifyContent: 'flex-start' }} onClick={() => onGo(stepForMessage(p.errors[0]))}>{p.errors[0]}</Button>}</>
            : <><Typography sx={{ fontSize: 24, fontWeight: 700, mt: 0.25, fontVariantNumeric: 'tabular-nums' }}>≈ {planningMoney(String(abs(refund)))}</Typography><Typography variant="body2" sx={{ fontWeight: 600, color: refund < 0n ? 'error.main' : 'success.main' }}>{refund < 0n ? 'do dopłaty' : 'zwrotu z urzędu'}</Typography></>}
        </Box>;
      })}</Stack>
      {computed.length > 1 && computed.length === report.people.length && <Box sx={{ mt: 2, pt: 1.5, borderTop: 1, borderColor: 'divider' }}><Typography variant="body2" color="text.secondary">Razem</Typography><Typography sx={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>≈ {planningMoney(String(abs(total)))}</Typography><Typography variant="body2" sx={{ fontWeight: 600, color: total < 0n ? 'error.main' : 'success.main' }}>{total < 0n ? 'do dopłaty' : 'zwrotu'}</Typography></Box>}
      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>Zmienia się po każdym zapisie. To szacunek — porównasz go z Twoim e-PIT.</Typography>
    </CardContent></Card>
    <Card variant="outlined"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}><Typography sx={{ fontSize: 14, fontWeight: 650 }}>Tego aplikacja nie liczy</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Rozliczenie samotnego rodzica, dochody dzieci, ulgi odliczane od podatku inne niż ulga na dzieci, działalność, dochody z zagranicy. Jeśli Cię dotyczą — dopiszesz je w e-PIT. Odliczenia od dochodu (internet, darowizny) wpiszesz w kroku 3.</Typography></CardContent></Card>
  </Stack>;
}

export function IncomeStep({ year, data, settings, onSaved, hideTitle }: { year: number; data: any; settings: AnnualTaxInput[]; onSaved: () => Promise<void>; hideTitle?: boolean }): JSX.Element {
  const adults = data.people.filter((p: any) => p.role !== 'CHILD');
  const forecasts = trpc.taxFunding.salaryForecasts.useQuery({ year });
  const [adding, setAdding] = useState<{ personId: string; estimate: boolean } | null>(null);
  const [salary, setSalary] = useState<{ personId: string; existing: StoredSalaryForecast | null; replace?: string[]; employer?: string } | null>(null);
  const [editing, setEditing] = useState<TaxIncomeInput | null>(null);
  const [netFor, setNetFor] = useState<string | null>(null);
  const [unreg, setUnreg] = useState<{ personId: string; existing: any | null } | null>(null);
  const saveAnnual = trpc.taxFunding.saveAnnual.useMutation({ onSuccess: onSaved });
  const settingsOf = (id: string) => settings.find((s) => s.personId === id) ?? annualDefaults(id, year);
  const isForecast = (row: any) => (row.note ?? '').startsWith(SALARY_FORECAST_NOTE_PREFIX);
  const correct = (row: any) => {
    if (isUnregistered(row)) { setUnreg({ personId: row.personId, existing: row }); return; }
    if (!isForecast(row)) { setEditing({ ...row, sourceType: row.sourceType, evidence: row.evidence }); return; }
    const existing = forecasts.data?.find((f) => f.incomeIds.includes(row.id)) ?? null;
    const employer = salaryForecastEmployer(row.note);
    const replace = existing ? undefined : data.incomes.filter((i: any) => i.personId === row.personId && isForecast(i) && salaryForecastEmployer(i.note) === employer).map((i: any) => i.id);
    setSalary({ personId: row.personId, existing, replace, employer });
  };
  return <>
    {!hideTitle && <StepTitle title="Ile zarobiłeś?" lead="Masz PIT-11 od pracodawcy — przepisz z niego kwoty. Rok jeszcze trwa albo PIT-11 nie dotarł — wpisz pensje miesiąc po miesiącu, a policzymy resztę. Każdą prognozę możesz potem poprawić." />}
    {!adults.length && <Alert severity="info">Najpierw dodaj osobę w kroku 1.</Alert>}
    <Stack spacing={2.5}>{adults.map((person: any) => {
      const rows = data.incomes.filter((i: any) => i.personId === person.id);
      const mixed = rows.some(isPit11Entry) && rows.some((i: any) => !isPit11Entry(i));
      const s = settingsOf(person.id);
      return <Box key={person.id} sx={{ p: 2, borderRadius: 3, border: 1, borderColor: 'divider' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap"><Typography sx={{ fontSize: 16, fontWeight: 650 }}>{person.name}</Typography><Typography variant="body2" color="text.secondary">{rows.length ? `${rows.length} ${rows.length === 1 ? 'wpis' : 'wpisów'}` : s.noIncome ? 'brak przychodów potwierdzony' : 'brak wpisów'}</Typography></Stack>
        {!!rows.length && <Stack spacing={1} sx={{ mt: 1.5 }}>{rows.map((row: any) => <Stack key={row.id} direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} justifyContent="space-between" sx={{ py: 1, borderTop: 1, borderColor: 'divider' }}>
          <Box sx={{ minWidth: 0 }}><Typography variant="body2" fontWeight={600}>{isUnregistered(row) ? `Działalność nierejestrowana · ${String(row.note).slice(UNREGISTERED_NOTE_PREFIX.length).replace(/^[:\s]+/, '') || 'bez opisu'}` : isPit11Entry(row) ? `PIT-11 · ${pit11Payer(row)}` : isForecast(row) ? `Prognoza z pensji · ${salaryForecastEmployer(row.note)}` : `${sourceNames[row.sourceType] ?? row.sourceType} · ${dateLabel(row.receivedOn)}`}</Typography><Typography variant="caption" color="text.secondary">{sourceNames[row.sourceType] ?? row.sourceType} · brutto {planningMoney(row.revenueMinor)} · zaliczka {planningMoney(row.advancesMinor)}{row.note && / urodzin/.test(row.note) ? ` · ${row.note.split('·').pop()?.trim()}` : ''}</Typography></Box>
          <Stack direction="row" gap={1} alignItems="center"><Chip size="small" label={evidenceNames[row.evidence] ?? row.evidence} color={row.evidence === 'ESTIMATE' ? 'warning' : 'default'} variant={row.evidence === 'ESTIMATE' ? 'filled' : 'outlined'} /><Button size="small" onClick={() => correct(row)}>{isForecast(row) ? 'Popraw miesiące' : 'Popraw'}</Button></Stack>
        </Stack>)}</Stack>}
        {mixed && <Alert severity="warning" sx={{ mt: 1.5 }}>Masz wpisy z PIT-11 i prognozy. Jeśli dotyczą tego samego pracodawcy, przychód liczy się podwójnie — zostaw tylko jedno z nich.</Alert>}
        {s.noIncome && rows.length > 0 && <Alert severity="warning" sx={{ mt: 1.5 }}>Zaznaczono brak przychodów, a są wpisy. Odznacz brak przychodów albo usuń wpisy.</Alert>}
        <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1.5 }}>
          <Button variant="contained" onClick={() => setAdding({ personId: person.id, estimate: false })}>Dodaj PIT-11</Button>
          <Button variant="outlined" onClick={() => setSalary({ personId: person.id, existing: null })}>Pensje brutto z miesięcy</Button>
          <Button variant="outlined" onClick={() => setNetFor(person.id)}>Z wpływów na konto</Button>
          <Button variant="outlined" onClick={() => setUnreg({ personId: person.id, existing: null })}>Działalność nierejestrowana</Button>
          {!rows.length && <FormControlLabel sx={{ ml: 0.5 }} control={<Checkbox checked={s.noIncome} disabled={saveAnnual.isLoading} onChange={(e) => saveAnnual.mutate({ ...s, noIncome: e.target.checked })} />} label="Nie mam przychodów w tym roku" />}
        </Stack>
        {rows.length > 0 && <FormControlLabel sx={{ mt: 1, alignItems: 'center' }} control={<Checkbox checked={s.incomeComplete} disabled={saveAnnual.isLoading} onChange={(e) => saveAnnual.mutate({ ...s, incomeComplete: e.target.checked })} />} label={<Typography variant="body2">To wszystkie miejsca pracy, zlecenia i inne przychody {person.name} w {year} (brakujące miesiące jako prognoza).</Typography>} />}
      </Box>;
    })}</Stack>
    {saveAnnual.error && <Alert severity="error" sx={{ mt: 2 }}>{saveAnnual.error.message}</Alert>}
    <TaxDisclosure title="Inne przychody niż PIT-11"><Typography variant="body2" color="text.secondary">Działalność nierejestrowana ma własny przycisk przy osobie. Inne przychody bez płatnika (PIT-36) lub pojedyncze wypłaty z datami wpiszesz w „Wszystkie dane roku → Przychody”. Sprzedaż akcji i ETF rozliczasz osobno w PIT-38. Sumy z pasków wypłat możesz też wpisać jako <Button size="small" onClick={() => adults[0] && setAdding({ personId: adults[0].id, estimate: true })}>prognozę w formacie PIT-11</Button>.</Typography></TaxDisclosure>
    {adding && <Pit11Dialog year={year} person={adults.find((p: any) => p.id === adding.personId)} estimate={adding.estimate} youthMode={settingsOf(adding.personId).youthMode} onClose={() => setAdding(null)} onSaved={onSaved} />}
    {salary && <SalaryForecastDialog year={year} person={adults.find((p: any) => p.id === salary.personId)} stored={settingsOf(salary.personId)} existing={salary.existing} replaceIncomeIds={salary.replace} defaultEmployer={salary.employer} onClose={() => setSalary(null)} onSaved={onSaved} />}
    {netFor && <NetIncomeDialog year={year} person={adults.find((p: any) => p.id === netFor)} stored={settingsOf(netFor)} accounts={data.accounts} onClose={() => setNetFor(null)} onSaved={onSaved} />}
    {unreg && <UnregisteredDialog year={year} person={adults.find((p: any) => p.id === unreg.personId)} existing={unreg.existing} stored={settingsOf(unreg.personId)} onClose={() => setUnreg(null)} onSaved={onSaved} />}
    {editing && <IncomeForm draft={editing} people={data.people} onClose={() => setEditing(null)} onSaved={onSaved} />}
  </>;
}

type Amounts = { revenue: string; costs: string; social: string; advances: string };
const emptyAmounts: Amounts = { revenue: '', costs: '', social: '', advances: '' };
const AMOUNT_FIELDS: Array<[keyof Amounts, string, string]> = [
  ['revenue', 'Przychód', 'kwota brutto; przy uldze dla młodych — cały przychód, zwolnienie policzymy sami'],
  ['costs', 'Koszty uzyskania przychodu', 'podane obok przychodu (przy zleceniu zwykle 20% przychodu po składkach)'],
  ['social', 'Składki na ubezpieczenia społeczne', 'bez składki zdrowotnej'],
  ['advances', 'Pobrana zaliczka na podatek', 'ile płatnik już wpłacił do urzędu']
];

export function Pit11Dialog({ year, person, estimate, youthMode, onClose, onSaved }: { year: number; person: any; estimate: boolean; youthMode: string; onClose: () => void; onSaved: () => Promise<void> }): JSX.Element {
  const plan = pit11Plan(person?.birthDate ?? null, year, youthMode);
  const entries = pit11Entries(person?.birthDate ?? null, year, youthMode);
  const futureParts = !estimate && entries.some((e) => e.future);
  const [payer, setPayer] = useState('');
  const [sourceType, setSourceType] = useState<'EMPLOYMENT' | 'MANDATE'>('EMPLOYMENT');
  const [parts, setParts] = useState<Amounts[]>(plan.split ? [{ ...emptyAmounts }, { ...emptyAmounts }] : [{ ...emptyAmounts }]);
  const [error, setError] = useState('');
  const save = trpc.taxFunding.saveIncome.useMutation();
  const submit = async () => {
    setError('');
    if (!payer.trim()) { setError('Podaj nazwę płatnika z PIT-11, np. nazwę pracodawcy.'); return; }
    try {
      const drafts = parts.map((part, index) => {
        const toMinor = (value: string) => value.trim() ? parsePlanningMoney(value) : '0';
        if (!part.revenue.trim()) throw new Error('Wpisz przychód. Jeśli w tej części roku nie było przychodu, wpisz 0.');
        const suffix = plan.split ? (index === 0 ? ' · do dnia 26. urodzin' : ' · po 26. urodzinach') : '';
        const entry = entries[index]!;
        const draft = { personId: person.id, taxYear: year, sourceType, receivedOn: entry.date, revenueMinor: toMinor(part.revenue), costsMinor: toMinor(part.costs), socialMinor: toMinor(part.social), advancesMinor: toMinor(part.advances), evidence: estimate || entry.future ? 'ESTIMATE' as const : 'DOCUMENT' as const, note: `${PIT11_NOTE_PREFIX}: ${payer.trim()}${suffix}`.slice(0, 500) };
        const parsed = incomeInput.safeParse(draft);
        if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Sprawdź dane PIT-11.');
        return parsed.data;
      }).filter((d, index) => !plan.split || index === 0 || d.revenueMinor !== '0' || d.advancesMinor !== '0');
      for (const draft of drafts) await save.mutateAsync(draft);
      await onSaved(); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Sprawdź kwoty.'); }
  };
  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="md"><DialogTitle>{estimate ? 'Prognoza przychodu' : 'PIT-11'} — {person?.name} · {year}</DialogTitle><DialogContent><Stack spacing={2.5} pt={1}>
    {estimate && <Alert severity="info">Wpisz sumy z pasków wypłat i przewidywane kwoty do końca roku. Wynik będzie oznaczony jako wstępny — po otrzymaniu PIT-11 popraw kwoty.</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))' }, gap: 2 }}>
      <TextField autoFocus label="Płatnik (pracodawca, zleceniodawca)" value={payer} onChange={(e) => setPayer(e.target.value)} inputProps={{ maxLength: 120 }} />
      <TextField select label="Rodzaj umowy" value={sourceType} onChange={(e) => setSourceType(e.target.value as 'EMPLOYMENT' | 'MANDATE')}><MenuItem value="EMPLOYMENT">Umowa o pracę</MenuItem><MenuItem value="MANDATE">Umowa zlecenia</MenuItem></TextField>
    </Box>
    {futureParts && <Alert severity="info">Rok {year} jeszcze trwa — kwoty przypadające na dni po dzisiejszej dacie zapiszemy jako prognozę. Po otrzymaniu PIT-11 popraw je na kwoty z dokumentu.</Alert>}
    {plan.split && <Alert severity="info">W {year} kończysz 26 lat ({dateLabel(plan.beforeDate)}). Ulga dla młodych obejmuje przychód do tego dnia, więc wpisz kwoty w dwóch częściach — np. z pasków wypłat albo informacji od pracodawcy.</Alert>}
    {parts.map((part, index) => <Box key={index}>
      {plan.split && <Typography variant="subtitle2" sx={{ mb: 1 }}>{index === 0 ? `Do dnia 26. urodzin (${dateLabel(plan.beforeDate)})` : 'Po 26. urodzinach'}</Typography>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))' }, gap: 2 }}>
        {AMOUNT_FIELDS.map(([key, label, hint]) => <TextField key={key} label={`${label} (PLN)`} helperText={hint} value={part[key]} inputProps={{ inputMode: 'decimal' }} onChange={(e) => setParts(parts.map((p, i) => i === index ? { ...p, [key]: e.target.value } : p))} />)}
      </Box>
    </Box>)}
    <Typography variant="caption" color="text.secondary">Puste pole kosztów, składek lub zaliczki zapisujemy jako 0 zł. Nie zapisuj numeru PESEL ani skanów.</Typography>
    {error && <Alert severity="error">{error}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={save.isLoading} onClick={() => void submit()}>{save.isLoading ? 'Zapisuję…' : 'Zapisz PIT-11'}</Button></DialogActions></Dialog>;
}

/** Działalność nierejestrowana (art. 5aa ustawy o PIT): przychód minus faktyczne koszty, skala podatkowa, PIT-36; bez zaliczek w trakcie roku, bez ZUS i ulgi dla młodych. */
export function UnregisteredDialog({ year, person, existing, stored, onClose, onSaved }: { year: number; person: any; existing: any | null; stored: AnnualTaxInput; onClose: () => void; onSaved: () => Promise<void> }): JSX.Element {
  const thisYear = new Date().getFullYear();
  const [label, setLabel] = useState(existing ? String(existing.note ?? '').slice(UNREGISTERED_NOTE_PREFIX.length).replace(/^[:\s]+/, '') : '');
  const [revenue, setRevenue] = useState(existing ? inputMoney(existing.revenueMinor) : '');
  const [costs, setCosts] = useState(existing ? inputMoney(existing.costsMinor) : '');
  const [advances, setAdvances] = useState(existing ? inputMoney(existing.advancesMinor) : '');
  const [estimate, setEstimate] = useState(existing ? existing.evidence === 'ESTIMATE' : year >= thisYear);
  const [confirmed, setConfirmed] = useState(Boolean(stored.domesticScaleConfirmed && stored.exclusionsConfirmed));
  const [error, setError] = useState('');
  const save = trpc.taxFunding.saveIncome.useMutation();
  const remove = trpc.taxFunding.deleteIncome.useMutation();
  const annual = trpc.taxFunding.saveAnnual.useMutation();
  const busy = save.isLoading || annual.isLoading || remove.isLoading;
  const toMinor = (v: string) => v.trim() ? parsePlanningMoney(v) : '0';
  const income = (() => { try { return BigInt(toMinor(revenue)) - BigInt(toMinor(costs)); } catch { return null; } })();
  const quarterLimit = unregisteredQuarterLimitMinor(year), yearlyLimit = quarterLimit === null ? null : quarterLimit * 4n;
  const over = (() => { try { return yearlyLimit !== null && BigInt(toMinor(revenue)) > yearlyLimit; } catch { return false; } })();
  const submit = async () => {
    setError('');
    if (!confirmed) { setError('Potwierdź warunki działalności nierejestrowanej.'); return; }
    try {
      const today = warsawToday();
      const receivedOn = estimate || year < thisYear ? `${year}-12-31` : today;
      const draft = { ...(existing?.id ? { id: existing.id } : {}), personId: person.id, taxYear: year, sourceType: 'DOMESTIC_SCALE' as const, receivedOn, revenueMinor: toMinor(revenue), costsMinor: toMinor(costs), socialMinor: '0', advancesMinor: toMinor(advances), evidence: estimate ? 'ESTIMATE' as const : 'DOCUMENT' as const, note: `${UNREGISTERED_NOTE_PREFIX}: ${label.trim() || 'bez opisu'}`.slice(0, 500) };
      const parsed = incomeInput.safeParse(draft);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Sprawdź kwoty.');
      await save.mutateAsync(parsed.data);
      await annual.mutateAsync(annualTaxInput.parse({ ...stored, domesticScaleConfirmed: true, exclusionsConfirmed: true, returnForm: stored.returnForm === 'PIT37' ? 'AUTO' : stored.returnForm }));
      await onSaved(); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Sprawdź kwoty: nieujemne, najwyżej dwa miejsca po przecinku.'); }
  };
  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="sm"><DialogTitle>Działalność nierejestrowana — {person?.name} · {year}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <Typography variant="body2" color="text.secondary">Drobna sprzedaż lub usługi bez rejestracji firmy (np. korepetycje, rękodzieło). Dochód = przychód minus faktycznie poniesione koszty; podatek według skali, w zeznaniu PIT-36. W trakcie roku nie płacisz zaliczek ani ZUS.</Typography>
    <TextField label="Czym się zajmujesz (opis)" value={label} onChange={(e) => setLabel(e.target.value)} inputProps={{ maxLength: 120 }} placeholder="np. korepetycje" />
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))' }, gap: 2 }}>
      <TextField label="Przychód w roku (PLN)" helperText="suma wpływów z ewidencji sprzedaży" value={revenue} onChange={(e) => setRevenue(e.target.value)} inputProps={{ inputMode: 'decimal' }} />
      <TextField label="Koszty (PLN)" helperText="udokumentowane wydatki na tę działalność" value={costs} onChange={(e) => setCosts(e.target.value)} inputProps={{ inputMode: 'decimal' }} />
      <TextField label="Wpłacone zaliczki (PLN)" helperText="zwykle 0 zł — wpisz, jeśli coś wpłaciłeś" value={advances} onChange={(e) => setAdvances(e.target.value)} inputProps={{ inputMode: 'decimal' }} />
      <Box sx={{ alignSelf: 'center' }}><Typography variant="body2">Dochód: <b>{income === null ? '—' : planningMoney(String(income < 0n ? 0n : income))}</b></Typography>{income !== null && income < 0n && <Typography variant="caption" color="warning.main">Koszty wyższe od przychodu — strata nie obniży innych dochodów.</Typography>}</Box>
    </Box>
    {over && quarterLimit !== null && yearlyLimit !== null && <Alert severity="warning">Przychód przekracza 4 × kwartalny limit ({planningMoney(String(yearlyLimit))} w roku). Jeśli w którymś kwartale przekroczyłeś {planningMoney(String(quarterLimit))}, od tego momentu to działalność wymagająca rejestracji — ten kalkulator jej nie obejmuje.</Alert>}
    <FormControlLabel sx={{ alignItems: 'center' }} control={<Checkbox checked={estimate} onChange={(e) => setEstimate(e.target.checked)} />} label={<Typography variant="body2">Kwoty to prognoza (rok trwa albo nie mam jeszcze pełnej ewidencji)</Typography>} />
    <FormControlLabel sx={{ alignItems: 'center' }} control={<Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />} label={<Typography variant="body2">Przychód w żadnym kwartale nie przekroczył 225% płacy minimalnej, w ostatnich 60 miesiącach nie prowadziłem firmy, a przychód nie pochodzi z umów z pracodawcą.</Typography>} />
    {(error || save.error || annual.error || remove.error) && <Alert severity="error">{error || save.error?.message || annual.error?.message || remove.error?.message}</Alert>}
  </Stack></DialogContent><DialogActions>
    {existing?.id && <Button color="error" disabled={busy} sx={{ mr: 'auto' }} onClick={async () => { if (!window.confirm('Usunąć ten wpis?')) return; await remove.mutateAsync({ id: existing.id }); await onSaved(); onClose(); }}>Usuń</Button>}
    <Button disabled={busy} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={busy} onClick={() => void submit()}>{busy ? 'Zapisuję…' : 'Zapisz'}</Button>
  </DialogActions></Dialog>;
}

export function useAnnualSave(year: number, onSaved: () => Promise<void>) {
  const save = trpc.taxFunding.saveAnnual.useMutation({ onSuccess: onSaved });
  return { save, persist: (value: AnnualTaxInput) => save.mutate(annualTaxInput.parse(value)) };
}

const YOUTH_LIMIT_MINOR = '8552800';

function ReliefStep({ year, data, report, onSaved }: { year: number; data: any; report: any; onSaved: () => Promise<void> }): JSX.Element {
  const adults = data.people.filter((p: any) => p.role !== 'CHILD');
  return <>
    <StepTitle title="Ulgi i IKZE" lead="Ulgę dla młodych liczymy sami z daty urodzenia i dat zarobków — nic nie wybierasz. Tu wpisujesz wpłaty na IKZE i odliczenia od dochodu (internet, darowizny), a przy zleceniach potwierdzasz ich rodzaj." />
    <Stack spacing={2.5}>{adults.map((person: any) => <ReliefPerson key={person.id} year={year} person={person} incomes={data.incomes.filter((i: any) => i.personId === person.id)} stored={report.settings.find((s: any) => s.personId === person.id) ?? annualDefaults(person.id, year)} result={report.people.find((p: any) => p.personId === person.id)} onSaved={onSaved} />)}</Stack>
  </>;
}

/** Opis ulgi dla młodych liczonej automatycznie: do dnia 26. urodzin, do rocznego limitu. */
export function YouthRelief({ year, person, stored, result, busy, apply }: { year: number; person: any; stored: AnnualTaxInput; result: any; busy: boolean; apply: (patch: Partial<AnnualTaxInput>) => void }): JSX.Element {
  const b26 = birthday26(person.birthDate);
  const exempt = big(result?.exemptionMinor) ?? 0n;
  if (!b26) return <Typography variant="body2" color="text.secondary">Ulga dla młodych: podaj datę urodzenia w kroku 1.</Typography>;
  if (b26 < `${year}-01-01`) return <Typography variant="body2" color="text.secondary" data-youth="none">Ulga dla młodych: nie dotyczy — 26 lat skończone {dateLabel(b26)}.</Typography>;
  const wholeYear = b26 >= `${year}-12-31`;
  return <Box data-youth="auto" sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
    <Typography variant="subtitle2">Ulga dla młodych — liczona automatycznie</Typography>
    <Typography variant="body2" sx={{ mt: 0.5 }}>{wholeYear ? `Cały ${year} rok jesteś przed 26. urodzinami (${dateLabel(b26)}).` : `Przysługuje do dnia 26. urodzin: ${dateLabel(b26)}.`} Zwolniony jest przychód z pracy i zleceń do {planningMoney(YOUTH_LIMIT_MINOR)} w roku; nadwyżka i zarobki po urodzinach są opodatkowane.</Typography>
    {stored.youthMode !== 'DISABLED'
      ? <Typography variant="body2" sx={{ mt: 0.75 }}>Zwolnione w {year}: <b>{planningMoney(String(exempt))}</b> z limitu {planningMoney(YOUTH_LIMIT_MINOR)}.{!wholeYear && ' Zarobki dzielimy według dat wpisów (PIT-11 w dwóch częściach albo pensje z miesięcy).'}</Typography>
      : <Alert severity="warning" sx={{ mt: 1 }} action={<Button size="small" disabled={busy} onClick={() => apply({ youthMode: 'AUTO' })}>Uwzględnij ulgę</Button>}>Ulga jest wyłączona (np. złożono pracodawcy oświadczenie o rezygnacji).</Alert>}
    {stored.youthMode !== 'DISABLED' && <Button size="small" sx={{ mt: 0.5, ml: -1 }} disabled={busy} onClick={() => apply({ youthMode: 'DISABLED' })}>Zrezygnowałem z ulgi u pracodawcy</Button>}
  </Box>;
}

function ReliefPerson({ year, person, incomes, stored, result, onSaved }: { year: number; person: any; incomes: any[]; stored: AnnualTaxInput; result: any; onSaved: () => Promise<void> }): JSX.Element {
  const { save, persist } = useAnnualSave(year, onSaved);
  const [ikze, setIkze] = useState(inputMoney(stored.ikzeMinor));
  const ikzeAccount = trpc.taxFunding.ikzeDeposits.useQuery({ year, personId: person.id }, { refetchOnWindowFocus: false });
  const fromAccount = ikzeAccount.data && ikzeAccount.data.accounts > 0 ? ikzeAccount.data.amountMinor : null;
  const [error, setError] = useState('');
  const hasMandate = incomes.some((i) => i.sourceType === 'MANDATE');
  const manualSplit = stored.eligibleCostsMinor !== null || stored.deductibleSocialMinor !== null;
  const apply = (patch: Partial<AnnualTaxInput>) => { setError(''); try { persist({ ...stored, ...patch }); } catch { setError('Sprawdź kwoty: wartości nieujemne, najwyżej dwa miejsca po przecinku.'); } };
  return <Box sx={{ p: 2, borderRadius: 3, border: 1, borderColor: 'divider' }}>
    <Typography sx={{ fontSize: 16, fontWeight: 650 }}>{person.name}</Typography>
    <Stack spacing={2.5} sx={{ mt: 1.5 }}>
      <YouthRelief year={year} person={person} stored={stored} result={result} busy={save.isLoading} apply={apply} />
      {manualSplit && <Alert severity="info" action={<Button size="small" disabled={save.isLoading} onClick={() => apply({ eligibleCostsMinor: null, deductibleSocialMinor: null })}>Licz automatycznie</Button>}>Masz ręcznie wpisane koszty i składki do odliczenia (koszty {planningMoney(stored.eligibleCostsMinor ?? '0')}, składki {planningMoney(stored.deductibleSocialMinor ?? '0')}). Aplikacja potrafi je teraz wyliczyć sama z wpisów.</Alert>}
      <Box><Typography variant="subtitle2">Wpłaty na IKZE w {year}</Typography><Typography variant="body2" color="text.secondary">Kwota Twoich wpłat z potwierdzenia instytucji — nie saldo rachunku. Odliczenie obniża podstawę podatku.</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }} sx={{ mt: 1 }}><TextField size="small" label="Wpłaty IKZE (PLN)" value={ikze} onChange={(e) => setIkze(e.target.value)} inputProps={{ inputMode: 'decimal' }} sx={{ maxWidth: 220 }} /><Button variant="outlined" disabled={save.isLoading} onClick={() => { try { apply({ ikzeMinor: parsePlanningMoney(ikze || '0') }); } catch { setError('Sprawdź kwotę IKZE.'); } }}>Zapisz kwotę</Button></Stack>
        {fromAccount !== null && <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} sx={{ mt: 1 }} data-ikze-from-account><Typography variant="body2" color="text.secondary">Z raportów brokera (rachunek IKZE): wpłaty w {year} = <b>{planningMoney(fromAccount)}</b>{fromAccount !== stored.ikzeMinor ? ' — inna kwota niż zapisana.' : ' — zgodne z zapisaną kwotą.'}</Typography>{fromAccount !== stored.ikzeMinor && BigInt(fromAccount) > 0n && <Button size="small" disabled={save.isLoading} onClick={() => { setIkze(inputMoney(fromAccount)); apply({ ikzeMinor: fromAccount }); }}>Użyj kwoty z rachunku</Button>}</Stack>}
        {fromAccount === null && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Oznacz rachunek jako IKZE (Ustawienia → Konta) i zaimportuj raport brokera, a wpłaty podpowiemy automatycznie. Możesz też wpisać kwotę ręcznie.</Typography>}
        {BigInt(stored.ikzeMinor) > 0n && <FormControlLabel sx={{ mt: 1, alignItems: 'flex-start' }} control={<Checkbox checked={stored.ikzeConfirmed} disabled={save.isLoading} onChange={(e) => apply({ ikzeConfirmed: e.target.checked })} />} label="To moje udokumentowane wpłaty z tego roku; nie prowadzę działalności gospodarczej." />}
      </Box>
      <Deductions year={year} stored={stored} result={result} busy={save.isLoading} apply={apply} onError={setError} />
      {hasMandate && <FormControlLabel sx={{ alignItems: 'flex-start' }} control={<Checkbox checked={stored.qualifiedMandateConfirmed} disabled={save.isLoading} onChange={(e) => apply({ qualifiedMandateConfirmed: e.target.checked })} />} label="Moje umowy zlecenia są rozliczane według skali (a przy uldze dla młodych spełniają jej warunki)." />}
    </Stack>
    {(error || save.error) && <Alert severity="error" sx={{ mt: 1.5 }}>{error || save.error?.message}</Alert>}
  </Box>;
}

export const internetReliefHint = (year: number) => internetReliefNeedsContinuation(year)
  ? 'faktury na Ciebie · do 760 zł, tylko jeśli pierwszy raz odliczyłeś internet za 2026'
  : 'faktury na Ciebie · do 760 zł w roku, w dwóch kolejnych latach';
/** Za 2027 ulga internetowa zostaje tylko jako drugi rok po pierwszym odliczeniu za 2026, więc pytamy wprost. */
export function InternetContinuation({ year, stored, busy, apply }: { year: number; stored: AnnualTaxInput; busy: boolean; apply: (patch: Partial<AnnualTaxInput>) => void }): JSX.Element | null {
  if (!internetReliefNeedsContinuation(year) || BigInt(stored.internetMinor ?? '0') === 0n) return null;
  return <FormControlLabel data-internet-continuation sx={{ mt: 1, alignItems: 'flex-start' }} control={<Checkbox checked={stored.internetContinuation === true} disabled={busy} onChange={(e) => apply({ internetContinuation: e.target.checked })} />} label={<Typography variant="body2">Ulgę internetową pierwszy raz w życiu odliczyłem w zeznaniu za 2026. Bez tego jej nie policzymy: od 2027 jest zniesiona, a za 2027 mogą ją odliczyć tylko te osoby.</Typography>} />;
}

/** Odliczenia od dochodu: ulga internetowa, darowizny, inne (np. rehabilitacyjna, termomodernizacyjna). */
function Deductions({ year, stored, result, busy, apply, onError }: { year: number; stored: AnnualTaxInput; result: any; busy: boolean; apply: (patch: Partial<AnnualTaxInput>) => void; onError: (message: string) => void }): JSX.Element {
  const [values, setValues] = useState({ internet: inputMoney(stored.internetMinor ?? '0'), donations: inputMoney(stored.donationsMinor ?? '0'), other: inputMoney(stored.otherDeductionsMinor ?? '0') });
  const any = BigInt(stored.internetMinor ?? '0') + BigInt(stored.donationsMinor ?? '0') + BigInt(stored.otherDeductionsMinor ?? '0') > 0n;
  const fields: Array<[keyof typeof values, string, string]> = [
    ['internet', 'Internet (PLN)', internetReliefHint(year)],
    ['donations', 'Darowizny (PLN)', 'na cele pożytku publicznego, kościelne, krwiodawstwo; do 6% dochodu; potrzebny dowód wpłaty'],
    ['other', 'Inne odliczenia od dochodu (PLN)', 'np. ulga rehabilitacyjna, termomodernizacyjna — kwota już po limitach tych ulg']
  ];
  return <Box data-deductions>
    <Typography variant="subtitle2">Odliczenia od dochodu</Typography>
    <Typography variant="body2" color="text.secondary">Obniżają dochód przed policzeniem podatku. Wpisz kwoty z faktur i potwierdzeń wpłat — limity zastosujemy sami.</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,minmax(0,1fr))' }, gap: 1.5, mt: 1.25 }}>
      {fields.map(([key, label, hint]) => <TextField key={key} size="small" label={label} helperText={hint} value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} inputProps={{ inputMode: 'decimal' }} />)}
    </Box>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }} sx={{ mt: 1 }}>
      <Button variant="outlined" disabled={busy} onClick={() => { try { apply({ internetMinor: parsePlanningMoney(values.internet || '0'), donationsMinor: parsePlanningMoney(values.donations || '0'), otherDeductionsMinor: parsePlanningMoney(values.other || '0') }); } catch { onError('Sprawdź kwoty odliczeń.'); } }}>Zapisz odliczenia</Button>
      {result && BigInt(result.otherDeductionsMinor ?? '0') > 0n && <Typography variant="body2" color="text.secondary">Odliczamy: <b>{planningMoney(result.otherDeductionsMinor)}</b> (internet {planningMoney(result.internetDeductionMinor)}, darowizny {planningMoney(result.donationsDeductionMinor)})</Typography>}
    </Stack>
    <InternetContinuation year={year} stored={stored} busy={busy} apply={apply} />
    {any && <FormControlLabel sx={{ mt: 1, alignItems: 'flex-start' }} control={<Checkbox checked={Boolean(stored.deductionsConfirmed)} disabled={busy} onChange={(e) => apply({ deductionsConfirmed: e.target.checked })} />} label="Mam dokumenty (faktury, potwierdzenia wpłat) i te wydatki nie zostały odliczone w innym zeznaniu ani zwrócone." />}
  </Box>;
}

function ConfirmStep({ year, data, report, onSaved }: { year: number; data: any; report: any; onSaved: () => Promise<void> }): JSX.Element {
  const adults = data.people.filter((p: any) => p.role !== 'CHILD');
  const couple = data.household?.jointMode === 'COUPLE';
  return <>
    <StepTitle title="Sprawdź i potwierdź" lead="Zaznacz to, co jest prawdą. Bez tych potwierdzeń kalkulator nie poda wyniku — to zabezpieczenie przed liczeniem z niepełnych danych." />
    <Stack spacing={2.5}>{adults.map((person: any) => <ConfirmPerson key={person.id} person={person} year={year} couple={couple && (data.household?.jointPersonIds ?? []).includes(person.id)} stored={report.settings.find((s: any) => s.personId === person.id) ?? annualDefaults(person.id, year)} result={report.people.find((p: any) => p.personId === person.id)} onSaved={onSaved} />)}</Stack>
  </>;
}

function ConfirmPerson({ year, person, couple, stored, result, onSaved }: { year: number; person: any; couple: boolean; stored: AnnualTaxInput; result: any; onSaved: () => Promise<void> }): JSX.Element {
  const { save, persist } = useAnnualSave(year, onSaved);
  const checks: Array<[keyof AnnualTaxInput, string]> = [
    ['incomeComplete', 'Wpisałem wszystkie PIT-11 za ten rok (brakujące jako prognozy).'],
    ['scopeConfirmed', 'Rozliczam się według skali i mam tylko obsługiwane przychody: bez działalności, 50% kosztów autorskich, dochodów zagranicznych i innych ulg. Łączne dochody (także z PIT-38) nie przekraczają 1 mln zł.'],
    ...(couple ? [['jointConditionsConfirmed', 'Spełniamy warunki wspólnego rozliczenia: na 31 grudnia małżeństwo ze wspólnością majątkową (ślub mógł być w trakcie roku), polska rezydencja, żadne z nas nie rozlicza się liniowo, ryczałtem ani kartą.'] as [keyof AnnualTaxInput, string]] : [])
  ];
  const ready = result?.taxMinor !== null && result?.taxMinor !== undefined;
  return <Box sx={{ p: 2, borderRadius: 3, border: 1, borderColor: ready ? 'success.main' : 'divider' }}>
    <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap"><Typography sx={{ fontSize: 16, fontWeight: 650 }}>{person.name}</Typography>{ready ? <Chip size="small" color="success" label="gotowe — wynik w kroku 5" /> : result && <Typography variant="body2" color="text.secondary">{result.form}</Typography>}</Stack>
    <Stack spacing={0.5} sx={{ mt: 1 }}>{checks.map(([key, label]) => <FormControlLabel key={key} sx={{ alignItems: 'flex-start', m: 0 }} control={<Checkbox checked={Boolean(stored[key])} disabled={save.isLoading} onChange={(e) => persist({ ...stored, [key]: e.target.checked })} />} label={<Typography variant="body2" sx={{ pt: 1.1 }}>{label}</Typography>} />)}</Stack>
    {save.error && <Alert severity="error" sx={{ mt: 1 }}>{save.error.message}</Alert>}
    {!ready && !!result?.errors?.length && <Alert severity="warning" sx={{ mt: 1.5 }}><Typography variant="body2" fontWeight={600}>Do wyliczenia brakuje:</Typography><Box component="ul" sx={{ m: 0, pl: 2 }}>{result.errors.map((e: string) => <li key={e}><Typography variant="body2">{e} <Typography component="span" variant="caption" color="text.secondary">(krok {stepForMessage(e)})</Typography></Typography></li>)}</Box></Alert>}
  </Box>;
}

type Row = [string, bigint | null, ('neg' | 'pos' | 'strong')?];
function MoneyRows({ rows }: { rows: Row[] }): JSX.Element {
  return <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 2, rowGap: 0.75 }}>
    {rows.map(([label, value, tone]) => <Box key={label} sx={{ display: 'contents' }}>
      <Typography component="dt" variant="body2" color={tone === 'strong' ? 'text.primary' : 'text.secondary'} fontWeight={tone === 'strong' ? 650 : 400}>{label}</Typography>
      <Typography component="dd" variant="body2" sx={{ m: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: tone === 'strong' ? 700 : 500, color: tone === 'neg' ? 'text.secondary' : undefined }}>{value === null ? '—' : `${tone === 'neg' ? '− ' : ''}${planningMoney(String(value))}`}</Typography>
    </Box>)}
  </Box>;
}

function ResultStep({ year, data, report, onGo }: { year: number; data: any; report: any; onGo: (step: PitStep) => void }): JSX.Element {
  const people = report.people as any[];
  const ready = people.length > 0 && people.every((p) => p.taxMinor !== null);
  const sum = (key: string) => people.reduce((n, p) => n + (big(p[key]) ?? 0n), 0n);
  const gross = sum('revenueMinor'), social = sum('paidSocialMinor'), health = sum('healthEstimateMinor'), tax = sum('taxMinor'), net = sum('netMinor'), advances = sum('advancesMinor'), refund = sum('refundMinor');
  const joint = report.joint;
  const jointTax = big(joint?.taxMinor), jointBenefit = big(joint?.benefitMinor);
  const couple = data.household?.jointMode === 'COUPLE' && jointTax !== null;
  return <>
    <StepTitle title="Wynik" lead="Podsumowanie roku: ile zarobiliście brutto, ile poszło na składki i podatek, ile zostało netto oraz ile urząd zwróci albo ile trzeba dopłacić." />
    {!ready && <Alert severity="warning" action={<Button onClick={() => onGo(4)}>Przejdź do kroku 4</Button>}>Wynik pojawi się, gdy dla każdej osoby uzupełnisz dane i potwierdzenia.</Alert>}
    {ready && <Box data-pit-total sx={(t) => ({ p: 2.5, borderRadius: 3, border: 1, borderColor: alpha(t.palette.primary.main, 0.4), bgcolor: alpha(t.palette.primary.main, t.palette.mode === 'dark' ? 0.1 : 0.05) })}>
      <Typography sx={{ fontSize: 16, fontWeight: 650 }}>{people.length > 1 ? 'Razem gospodarstwo' : 'Twój rok'} {year}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))', xl: 'repeat(4,minmax(0,1fr))' }, gap: 2, mt: 1.5 }}>
        {([['Brutto', gross], ['Netto ≈', couple && jointBenefit !== null ? net + jointBenefit : net], ['Podatek za rok', couple ? tax - (jointBenefit ?? 0n) : tax], [(couple ? refund + (jointBenefit ?? 0n) : refund) < 0n ? 'Do dopłaty' : 'Zwrot z urzędu', abs(couple ? refund + (jointBenefit ?? 0n) : refund)]] as Array<[string, bigint]>).map(([label, value], i) => <Box key={label}><Typography variant="body2" color="text.secondary">{label}</Typography><Typography sx={{ fontSize: 24, fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: i === 3 ? (label === 'Do dopłaty' ? 'error.main' : 'success.main') : undefined }}>{planningMoney(String(value))}</Typography></Box>)}
      </Box>
      {couple && <Typography variant="body2" sx={{ mt: 1.5 }} data-joint-result>Liczone przy <b>wspólnym rozliczeniu</b> z małżonkiem: podatek pary {planningMoney(String(jointTax))}{jointBenefit !== null && jointBenefit > 0n ? <> — o <b>{planningMoney(String(jointBenefit))}</b> mniej niż osobno ({planningMoney(String(tax))})</> : ' — tyle samo co osobno'}.</Typography>}
      {data.household?.jointMode === 'COUPLE' && jointTax === null && !!joint?.errors?.length && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Wariant wspólny niedostępny: {joint.errors[0]} Kwoty pokazujemy dla rozliczeń osobnych.</Typography>}
    </Box>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: people.length > 1 ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)' }, gap: 2, mt: 2.5 }}>
      {people.map((p) => {
        const r = big(p.refundMinor);
        return <Box key={p.personId} data-pit-person sx={{ p: 2, borderRadius: 3, border: 1, borderColor: 'divider' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1}><Typography sx={{ fontSize: 16, fontWeight: 650 }}>{p.name}</Typography><Typography variant="body2" color="text.secondary">{p.form}{couple && joint.personIds.includes(p.personId) ? ' · wspólnie' : ''}</Typography></Stack>
          {p.taxMinor === null ? <Button size="small" sx={{ mt: 1, ml: -1 }} onClick={() => onGo(stepForMessage(p.errors[0] ?? ''))}>Brak wyliczenia: {p.errors[0]}</Button> : <Box sx={{ mt: 1.25 }}><MoneyRows rows={[
            ['Brutto (przychód)', big(p.revenueMinor), 'strong'],
            ...(BigInt(p.exemptionMinor) > 0n ? [['w tym zwolnione — ulga dla młodych', big(p.exemptionMinor)] as Row] : []),
            ['Składki ZUS', big(p.paidSocialMinor), 'neg'],
            ['Składka zdrowotna (szacunek 9%)', big(p.healthEstimateMinor), 'neg'],
            ...(BigInt(p.ikzeDeductionMinor ?? '0') + BigInt(p.otherDeductionsMinor ?? '0') > 0n ? [['Odliczenia (IKZE, internet, darowizny) — obniżyły podatek', BigInt(p.ikzeDeductionMinor ?? '0') + BigInt(p.otherDeductionsMinor ?? '0')] as Row] : []),
            ['Podatek za rok' + (couple && joint.personIds.includes(p.personId) ? ' (osobno)' : ''), big(p.taxMinor), 'neg'],
            ['Netto ≈', big(p.netMinor), 'strong'],
            ['Pobrane zaliczki', big(p.advancesMinor)],
            [r !== null && r < 0n ? 'Do dopłaty' : 'Zwrot z urzędu', r === null ? null : abs(r), 'strong']
          ]} /></Box>}
        </Box>;
      })}
    </Box>
    {ready && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>Netto = brutto − składki ZUS − składka zdrowotna (szacunek 9% od brutto po składkach) − podatek za rok. Razem zaliczki: {planningMoney(String(advances))}, składki ZUS: {planningMoney(String(social))}, zdrowotna: {planningMoney(String(health))}.</Typography>}
    <TaxDisclosure title="Pełne wyliczenie, wspólne rozliczenie i eksport"><TaxCalculatorPanel year={year} /></TaxDisclosure>
  </>;
}
