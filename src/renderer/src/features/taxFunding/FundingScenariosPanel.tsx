import { useMemo, useState } from 'react';
import { Accordion, AccordionSummary, AccordionDetails, Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography, useTheme } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@main/ipc/router';
import { fundingPlanInput, type FundingPlanInput, type FundingEventInput } from '@shared/taxPlanning';
import { trpc } from '../../trpc';
import { Chart } from '../../ui/Chart';
import { planningMoney, inputMoney, parsePlanningMoney } from './TaxCalculatorPanel';
import { ReportExportButtons } from '../reports/ReportExportButtons';
import { AmountExplanation } from './AmountExplanation';

type Snapshot = inferRouterOutputs<AppRouter>['taxFunding']['previewScenario'];
type EventDraft = Omit<FundingEventInput, 'amountMinor' | 'feesMinor' | 'withheldTaxMinor' | 'taxLaterMinor'> & { amount: string; fees: string; withheld: string; later: string };
type Draft = { name: string; from: string; to: string; reserve: string; surplus: string; surplusDay: number; initialIds: string[]; events: EventDraft[] };
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const newDraft = (): Draft => ({ name: '', from: today(), to: '2028-12-31', reserve: '', surplus: '', surplusDay: 1, initialIds: [], events: [] });
const fromInput = (input: FundingPlanInput): Draft => ({ name: `${input.name} — nowy wariant`.slice(0, 100), from: input.from, to: input.to, reserve: inputMoney(input.reserveMinor), surplus: inputMoney(input.monthlySurplusMinor), surplusDay: input.surplusDay, initialIds: input.initialCashSourceIds, events: input.events.map(e => ({ ...e, id: crypto.randomUUID(), amount: inputMoney(e.amountMinor), fees: inputMoney(e.feesMinor), withheld: inputMoney(e.withheldTaxMinor), later: inputMoney(e.taxLaterMinor) })) });

export function FundingScenariosPanel({ year }: { year: number }) {
  const sources = trpc.taxFunding.fundingSources.useQuery();
  const [listPage, setListPage] = useState(0);
  const saved = trpc.taxFunding.scenarios.useQuery({ page: listPage, size: 25 });
  const utils = trpc.useContext();
  const preview = trpc.taxFunding.previewScenario.useMutation();
  const save = trpc.taxFunding.saveScenario.useMutation({ onSuccess: async () => { await utils.taxFunding.scenarios.invalidate(); await utils.taxFunding.journey.invalidate(); } });
  const duplicate = trpc.taxFunding.duplicateScenario.useMutation({ onSuccess: () => utils.taxFunding.scenarios.invalidate() });
  const remove = trpc.taxFunding.deleteScenario.useMutation({ onSuccess: async () => { setRemoveId(null); await utils.taxFunding.scenarios.invalidate(); } });
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [error, setError] = useState(''), [removeId, setRemoveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [view, setView] = useState<Snapshot | null>(null);
  const update = (value: Draft) => { setDraft(value); preview.reset(); save.reset(); setError(''); setView(null); };
  const editEvent = (id: string, patch: Partial<EventDraft>) => update({ ...draft, events: draft.events.map(e => e.id === id ? { ...e, ...patch } : e) });
  const model = () => fundingPlanInput.parse({ name: draft.name, taxYear: year, from: draft.from, to: draft.to, reserveMinor: parsePlanningMoney(draft.reserve), monthlySurplusMinor: parsePlanningMoney(draft.surplus), surplusDay: draft.surplusDay, initialCashSourceIds: draft.initialIds, events: draft.events.map(({ amount, fees, withheld, later, ...event }) => ({ ...event, amountMinor: parsePlanningMoney(amount), feesMinor: parsePlanningMoney(fees), withheldTaxMinor: parsePlanningMoney(withheld), taxLaterMinor: parsePlanningMoney(later) })) });
  const allSources = sources.data?.sources ?? [];
  const savedItems = saved.data?.items;
  const result = view ?? preview.data;
  return <Stack spacing={2}>
    <Alert severity="warning">Ręczny plan pozyskania gotówki. Dane aktywów pochodzą z portfela, ale kwoty opłat i podatków wpisujesz po ich sprawdzeniu. Nie jest to automatyczny kalkulator wcześniejszego wykupu ani zwrotu IKE. Nie dodawaj jako wolnej gotówki całej wartości portfela.</Alert>
    {sources.isLoading && <Typography>Wczytywanie źródeł finansowania…</Typography>}
    {sources.isError && <Alert severity="error" action={<Button onClick={() => void sources.refetch()}>Ponów</Button>}>{sources.error.message}</Alert>}
    <Card variant="outlined"><CardHeader title="Źródła środków" subheader={sources.data ? `Migawka danych: ${new Date(sources.data.capturedAt).toLocaleString('pl-PL')}. Kwoty w PLN, według bieżących wycen.` : 'Nie pobrano jeszcze danych'} action={<Button disabled={sources.isFetching} onClick={() => { preview.reset(); void sources.refetch(); }}>Odśwież listę</Button>} /><CardContent><Stack spacing={1}>
      <Typography variant="body2">Zaznacz wyłącznie rachunki gotówkowe, które stanowią kapitał początkowy planu. Akcje, obligacje i IKE dodajesz jako przyszłe operacje poniżej.</Typography>
      {allSources.filter(s => s.kind === 'CASH').map(s => <FormControlLabel key={s.id} control={<Checkbox disabled={s.valueMinor === null} checked={draft.initialIds.includes(s.id)} onChange={e => update({ ...draft, initialIds: e.target.checked ? [...draft.initialIds, s.id] : draft.initialIds.filter(id => id !== s.id) })} />} label={`${s.label}: ${s.valueMinor === null ? 'Brak pełnej wyceny' : planningMoney(s.valueMinor)}`} />)}
      <Accordion disableGutters><AccordionSummary expandIcon={<ExpandMoreIcon />}>Aktywa, źródła cen i ograniczenia</AccordionSummary><AccordionDetails><Stack spacing={1}>{allSources.filter(s => s.kind !== 'CASH').map(s => <Box key={s.id}><Typography variant="body2">{s.label}: {s.valueMinor === null ? 'Brak wyceny — źródło niedostępne' : planningMoney(s.valueMinor)}</Typography><Typography variant="caption" color="text.secondary">{s.source ?? 'Nieznane źródło'}; cena/dane: {s.priceDate ?? 'brak daty'}. {s.warnings.join(' ')}</Typography></Box>)}</Stack></AccordionDetails></Accordion>
    </Stack></CardContent></Card>
    <Card variant="outlined"><CardHeader title="Plan wydatków i finansowania" subheader="Daty operacji oznaczają dostępność pieniędzy, nie dzień złożenia zlecenia. Opłaty oraz podatki pomniejszają gotówkę lub tworzą osobną rezerwę." /><CardContent><Stack spacing={2}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 2 }}>
        <TextField label="Nazwa scenariusza" value={draft.name} inputProps={{ maxLength: 100 }} onChange={e => update({ ...draft, name: e.target.value })} />
        <TextField label="Minimalna rezerwa bezpieczeństwa (PLN)" value={draft.reserve} inputProps={{ inputMode: 'decimal' }} onChange={e => update({ ...draft, reserve: e.target.value })} />
        <TextField type="date" label="Początek planu" InputLabelProps={{ shrink: true }} value={draft.from} onChange={e => update({ ...draft, from: e.target.value })} />
        <TextField type="date" label="Koniec planu" InputLabelProps={{ shrink: true }} value={draft.to} onChange={e => update({ ...draft, to: e.target.value })} />
        <TextField label="Zakładana miesięczna nadwyżka netto (PLN)" value={draft.surplus} inputProps={{ inputMode: 'decimal' }} onChange={e => update({ ...draft, surplus: e.target.value })} helperText="Wpisz 0, jeśli nie zakładasz dodatkowych oszczędności." />
        <TextField type="number" label="Dzień wpływu nadwyżki (1–28)" value={draft.surplusDay} inputProps={{ min: 1, max: 28 }} onChange={e => update({ ...draft, surplusDay: Number(e.target.value) })} />
      </Box>
      {draft.events.map(event => <Card key={event.id} variant="outlined"><CardContent><Stack spacing={2}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 2 }}>
          <TextField label="Nazwa operacji lub etapu" value={event.label} onChange={e => editEvent(event.id, { label: e.target.value })} />
          <TextField select label="Rodzaj operacji" value={event.kind} onChange={e => { const kind = e.target.value as EventDraft['kind']; editEvent(event.id, { kind, sourceId: null, fees: kind === 'SOURCE' ? '' : '0', withheld: kind === 'SOURCE' ? '' : '0', later: kind === 'SOURCE' ? '' : '0', taxDueOn: null, assumptionsConfirmed: false }); }}><MenuItem value="EXPENSE">Wydatek / etap budowy</MenuItem><MenuItem value="SOURCE">Sprzedaż / wykup / zwrot</MenuItem><MenuItem value="SAVING">Inny zakładany wpływ netto</MenuItem></TextField>
          <TextField label="Data dostępności lub płatności" type="date" InputLabelProps={{ shrink: true }} value={event.date} onChange={e => editEvent(event.id, { date: e.target.value })} />
          <TextField label={event.kind === 'SOURCE' ? 'Kwota brutto uzyskana z aktywa (PLN)' : 'Kwota (PLN)'} value={event.amount} inputProps={{ inputMode: 'decimal' }} onChange={e => editEvent(event.id, { amount: e.target.value })} />
          {event.kind === 'SOURCE' && <>
            <TextField select label="Źródło środków" value={event.sourceId ?? ''} onChange={e => editEvent(event.id, { sourceId: e.target.value || null })}><MenuItem value="">Wybierz aktywo</MenuItem>{allSources.filter(s => s.kind !== 'CASH').map(s => <MenuItem key={s.id} value={s.id} disabled={s.valueMinor === null} sx={{ whiteSpace: 'normal' }}>{s.label} — {planningMoney(s.valueMinor)}</MenuItem>)}</TextField>
            <TextField label="Opłaty / prowizje (PLN)" value={event.fees} inputProps={{ inputMode: 'decimal' }} onChange={e => editEvent(event.id, { fees: e.target.value })} />
            <TextField label="Podatek potrącany od razu (PLN)" value={event.withheld} inputProps={{ inputMode: 'decimal' }} onChange={e => editEvent(event.id, { withheld: e.target.value })} />
            <TextField label="Dodatkowy podatek do zapłaty później (PLN)" value={event.later} inputProps={{ inputMode: 'decimal' }} onChange={e => editEvent(event.id, { later: e.target.value })} />
            <TextField label="Termin późniejszego podatku — jeśli dotyczy" type="date" InputLabelProps={{ shrink: true }} value={event.taxDueOn ?? ''} onChange={e => editEvent(event.id, { taxDueOn: e.target.value || null })} />
          </>}
        </Box>
        {event.kind === 'SOURCE' && <>
          {allSources.find(s => s.id === event.sourceId)?.warnings.map(message => <Alert severity="warning" key={message}>{message}</Alert>)}
          <Typography variant="caption">Przy sprzedaży akcji podaj wzrost podatku rocznego po uwzględnieniu innych realizacji i strat, nie automatycznie 19% wyniku tej operacji. Dla IKE/IKZE sprawdź kwotę u instytucji. Wpisz 0 tylko wtedy, gdy jest uzasadnione.</Typography>
          <FormControlLabel control={<Checkbox checked={event.assumptionsConfirmed} onChange={e => editEvent(event.id, { assumptionsConfirmed: e.target.checked })} />} label="Sprawdziłem kwoty opłat, podatków i termin; traktuję je jako jawne założenie tego scenariusza." />
        </>}
        <Button color="error" size="small" sx={{ alignSelf: 'flex-start' }} onClick={() => update({ ...draft, events: draft.events.filter(e => e.id !== event.id) })}>Usuń operację</Button>
      </Stack></CardContent></Card>)}
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap"><Button variant="outlined" onClick={() => update({ ...draft, events: [...draft.events, { id: crypto.randomUUID(), label: '', date: draft.from, kind: 'EXPENSE', sourceId: null, amount: '', fees: '0', withheld: '0', later: '0', taxDueOn: null, assumptionsConfirmed: false }] })}>Dodaj operację / etap</Button><Button variant="contained" disabled={preview.isLoading || sources.isFetching} onClick={() => { try { const input = model(); setError(''); setView(null); preview.mutate(input); } catch (e) { setError(e instanceof Error && 'issues' in e ? 'Sprawdź daty, kwoty, zakres planu i potwierdzenia operacji.' : e instanceof Error ? e.message : 'Sprawdź dane.'); } }}>Przelicz scenariusz</Button><Button disabled={view !== null || !preview.data || preview.isLoading || save.isLoading || save.isSuccess} onClick={() => preview.data && save.mutate({ previewId: preview.data.previewId })}>Zapisz widoczny wynik</Button></Stack>
      {(error || preview.isError || save.isError) && <Alert severity="error">{error || preview.error?.message || save.error?.message}</Alert>}
      {save.isSuccess && <Alert severity="success">Zapisano dokładnie widoczną migawkę. Przyszłe zmiany cen jej nie przeliczą.</Alert>}
    </Stack></CardContent></Card>
    {result && <ScenarioResult snapshot={result} />}
    <Card variant="outlined"><CardHeader title="Zapisane scenariusze i porównanie" subheader="Zaznacz co najmniej trzy warianty. Archiwalne wyniki nie odświeżają się wraz z rynkiem." /><CardContent><Stack spacing={2}>
      {saved.isError && <Alert severity="error">{saved.error.message}</Alert>}
      {duplicate.isError && <Alert severity="error">{duplicate.error.message}</Alert>}
      {!savedItems?.length && <Typography variant="body2">Brak scenariuszy na tej stronie.</Typography>}
      {savedItems?.map(item => <Stack key={item.id} direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'center' }}><FormControlLabel sx={{ flex: 1, minWidth: 0 }} control={<Checkbox checked={selected.includes(item.id)} onChange={e => setSelected(e.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))} />} label={`${item.name} — dane z ${new Date(item.snapshot.capturedAt).toLocaleString('pl-PL')}`} /><Stack direction="row" spacing={.5} useFlexGap flexWrap="wrap"><Button size="small" onClick={() => setView(item.snapshot)}>Zobacz</Button><Button size="small" disabled={duplicate.isLoading} onClick={() => duplicate.mutate({ id: item.id })}>Duplikuj</Button><Button size="small" onClick={() => { update(fromInput(item.snapshot.input)); }}>Nowy na podstawie</Button><Button color="error" size="small" onClick={() => { remove.reset(); setRemoveId(item.id); }}>Usuń</Button></Stack></Stack>)}
      {selected.length > 0 && <Box sx={{ overflowX: 'auto' }}><Table size="small"><TableHead><TableRow><TableCell>Metryka</TableCell>{savedItems?.filter(s => selected.includes(s.id)).map(s => <TableCell align="right" key={s.id}>{s.name}</TableCell>)}</TableRow></TableHead><TableBody>{([['endingCashMinor', 'Gotówka na koniec'], ['endingAvailableMinor', 'Po rezerwie i podatkach'], ['minAvailableMinor', 'Najniższa dostępna gotówka'], ['feesMinor', 'Opłaty'], ['taxTotalMinor', 'Zadeklarowane podatki'], ['remainingSourceValueMinor', 'Pozostałe aktywa wg bieżącej wyceny']] as const).map(([key, label]) => <TableRow key={key}><TableCell>{label}</TableCell>{savedItems?.filter(s => selected.includes(s.id)).map(s => <TableCell align="right" key={s.id}>{planningMoney(s.snapshot.result[key])}</TableCell>)}</TableRow>)}<TableRow><TableCell>Dni z deficytem w zdarzeniach</TableCell>{savedItems?.filter(s => selected.includes(s.id)).map(s => <TableCell align="right" key={s.id}>{s.snapshot.result.deficitDays}</TableCell>)}</TableRow></TableBody></Table></Box>}
      <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap"><Typography variant="caption">Strona {listPage + 1}, scenariuszy łącznie: {saved.data?.total ?? 0} (25 na stronie)</Typography><Button disabled={listPage === 0} onClick={() => { setListPage(p => p - 1); setSelected([]); }}>Poprzednia</Button><Button disabled={(listPage + 1) * 25 >= (saved.data?.total ?? 0)} onClick={() => { setListPage(p => p + 1); setSelected([]); }}>Następna</Button></Stack>
    </Stack></CardContent></Card>
    <Dialog open={!!removeId} onClose={() => !remove.isLoading && setRemoveId(null)}><DialogTitle>Usunąć scenariusz?</DialogTitle><DialogContent>Usunięta zostanie tylko zapisana symulacja, nie rzeczywiste transakcje.{remove.isError && <Alert severity="error">{remove.error.message}</Alert>}</DialogContent><DialogActions><Button disabled={remove.isLoading} onClick={() => setRemoveId(null)}>Anuluj</Button><Button disabled={remove.isLoading} color="error" onClick={() => removeId && remove.mutate({ id: removeId })}>Usuń scenariusz</Button></DialogActions></Dialog>
  </Stack>;
}

function ScenarioResult({ snapshot }: { snapshot: Snapshot }) {
  const r = snapshot.result;
  const theme = useTheme();
  const chart = useMemo(() => ({ backgroundColor: 'transparent', textStyle: { color: theme.palette.text.primary }, color: ['#23825F', theme.palette.warning.main], tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => `${Number(value).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} PLN` }, legend: { top: 0, data: ['Gotówka', 'Po rezerwie i podatkach'], textStyle: { color: theme.palette.text.primary } }, grid: { left: 90, right: 20, top: 55, bottom: 50 }, xAxis: { type: 'category', data: r.timeline.map(t => t.date), axisLabel: { color: theme.palette.text.secondary, hideOverlap: true } }, yAxis: { type: 'value', name: 'PLN', axisLabel: { color: theme.palette.text.secondary }, splitLine: { lineStyle: { color: theme.palette.divider } } }, series: [{ name: 'Gotówka', type: 'line', step: 'end', data: r.timeline.map(t => Number(t.cashMinor) / 100) }, { name: 'Po rezerwie i podatkach', type: 'line', step: 'end', data: r.timeline.map(t => Number(t.availableMinor) / 100) }] }), [r, theme]);
  return <Card variant="outlined"><CardHeader title={`Wynik: ${snapshot.input.name}`} subheader={`Szacunek, migawka z ${new Date(snapshot.capturedAt).toLocaleString('pl-PL')}`} /><CardContent><Stack spacing={2}>
    {r.warnings.map(w => <Alert key={w} severity="info">{w}</Alert>)}
    {r.deficitDays > 0 && <Alert severity="warning">Występuje deficyt po uwzględnieniu rezerwy: najniższa dostępna kwota {planningMoney(r.minAvailableMinor)}. Dodatni wynik końcowy nie usuwa wcześniejszego braku środków.</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 1 }}>{[['Gotówka na koniec', r.endingCashMinor], ['Dostępne po rezerwie i podatkach', r.endingAvailableMinor], ['Podatki zadeklarowane w operacjach', r.taxTotalMinor], ['Rezerwa na przyszły podatek', r.taxOutstandingMinor], ['Opłaty i prowizje', r.feesMinor], ['Pozostałe aktywa wg bieżących cen', r.remainingSourceValueMinor]].map(([label, value]) => <Typography variant="body2" key={label}>{label}: {planningMoney(value)}</Typography>)}</Box>
    <AmountExplanation capturedAt={snapshot.capturedAt} rule={`Migawka planu, silnik ${r.engineVersion}. Ręczny plan używa kwot i podatków wpisanych w jego zdarzeniach; nie wykonuje operacji na koncie.`} rows={[
      ['Gotówka na koniec', r.endingCashMinor, 'Wybrane saldo początkowe plus wpływy i nadwyżki, minus wydatki, opłaty i podatki faktycznie płacone w osi czasu.'],
      ['Po rezerwie i podatkach', r.endingAvailableMinor, 'Gotówka końcowa pomniejszona o rezerwę bezpieczeństwa i zarezerwowane podatki. To nie wartość całego majątku.'],
      ['Najniższa dostępna gotówka', r.minAvailableMinor, 'Najniższy poziom w zdarzeniach planu. Wartość ujemna wskazuje lukę, nawet gdy koniec planu jest dodatni.'],
      ['Podatki', r.taxTotalMinor, 'Kwoty zadeklarowane w operacjach planu, nie automatycznie całe zobowiązania gospodarstwa.'],
      ['Przyszły podatek', r.taxOutstandingMinor, 'Rezerwa na podatek zadeklarowany w operacjach, którego jeszcze nie zapłacono w danym horyzoncie.'],
      ['Opłaty', r.feesMinor, 'Suma opłat wpisanych przy źródłach finansowania. Zero jest założeniem użytkownika, nie odczytem cennika instytucji.'],
      ['Pozostałe aktywa', r.remainingSourceValueMinor, 'Pozostałość źródeł według cen migawki, bez prognoz przyszłych kursów.']
    ]} sources={snapshot.input.events.map(e => ({ id: e.id, date: e.date, description: `${e.label} · kwota ${planningMoney(e.amountMinor)} · ${e.assumptionsConfirmed ? 'założenia oznaczone jako sprawdzone' : 'założenia niepotwierdzone'}` }))} limitations="Dodatni wynik nie gwarantuje dostępności środków u instytucji. Sprawdź terminy, ostrzeżenia i rezerwę na zobowiązania poza planem. Nie uwzględniamy automatycznie wszystkich ulg i podatków gospodarstwa." />
    <Chart height={320} option={chart} />
    <ReportExportButtons baseName={`plan-${snapshot.input.name}`} headers={['Metryka', 'PLN', 'Silnik', 'Migawka']} rows={Object.entries({ 'Gotówka końcowa': r.endingCashMinor, 'Po rezerwie i podatkach': r.endingAvailableMinor, 'Opłaty': r.feesMinor, 'Podatki': r.taxTotalMinor }).map(([label, value]) => [label, inputMoney(value), r.engineVersion, snapshot.capturedAt])} allHeaders={['Data', 'Zdarzenie', 'Gotówka PLN', 'Zarezerwowane podatki PLN', 'Dostępne PLN']} allRows={r.timeline.map(t => [t.date, t.label, inputMoney(t.cashMinor), inputMoney(t.taxReserveMinor), inputMoney(t.availableMinor)])} />
  </Stack></CardContent></Card>;
}
