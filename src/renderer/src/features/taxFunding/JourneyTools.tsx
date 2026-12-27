import { useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@main/ipc/router';
import { goalLabels, reconciliationInput, type JourneyGoal, type JourneyStep, type JourneyUpdate } from '@shared/taxJourney';
import { parsePlanningMoney, inputMoney } from './TaxCalculatorPanel';
import { TaxDisclosure } from './TaxDisclosure';

type Output = inferRouterOutputs<AppRouter>['taxFunding'];
type Props = { journey: Output['journey']; data: Output['overview']; section: JourneyStep | 'OVERVIEW'; area?: 'goals' | 'support'; busy: boolean; onSave: (value: Omit<JourneyUpdate, 'year'>) => Promise<boolean>; onGo: (step: JourneyStep, personId?: string) => void; onIncome: (id: string) => void };
const sources = { EMPLOYMENT: 'Umowa o pracę', MANDATE: 'Umowa zlecenia', DOMESTIC_SCALE: 'Krajowa skala bez płatnika', IKZE_RETURN: 'Zwrot IKZE', BUSINESS_SCALE: 'Działalność — poza zakresem', FOREIGN_SCALE: 'Zagranica — poza zakresem', OTHER: 'Inne — do sprawdzenia' };

export function JourneyTools({ journey: j, data, section, area, busy, onSave, onGo, onIncome }: Props) {
  const [goals, setGoals] = useState<JourneyGoal[] | null>(null);
  const [control, setControl] = useState(false);
  const [documentEdit, setDocumentEdit] = useState<{ id: string; ready: boolean; reference: string } | null>(null);
  const chosen = goals ?? j.state.goals ?? [];
  const checks = j.checks.filter(c => section === 'OVERVIEW' ? j.activeSteps.includes(c.step) : c.step === section);
  const documents = j.documents.filter(d => section === 'OVERVIEW' || d.step === section);
  return <Stack spacing={2}>
    {section === 'OVERVIEW' && area !== 'support' && <TaxDisclosure title="Cele rozliczenia" defaultExpanded={!j.state.goals} description="Wybierz, co chcesz sprawdzić. Dopasujemy kroki; pozostałe narzędzia nadal będą dostępne."><Stack spacing={1}>
      {(Object.keys(goalLabels) as JourneyGoal[]).filter(goal => !j.state.forms.length || (goal === 'JOINT' && j.state.forms.some(f => f !== 'PIT38')) || goal === 'FUNDING').map(goal => <FormControlLabel key={goal} control={<Checkbox checked={chosen.includes(goal)} disabled={busy} onChange={e => setGoals(e.target.checked ? [...chosen, goal] : chosen.filter(g => g !== goal))} />} label={goalLabels[goal]} />)}
      <Stack direction="row" gap={1} useFlexGap flexWrap="wrap"><Button variant="contained" disabled={!chosen.length || busy} onClick={() => onSave({ goals: chosen })}>Zapisz cele i dopasuj kroki</Button>{j.state.lastStep && <Button disabled={busy} onClick={() => onGo(j.state.lastStep!)}>Kontynuuj od miejsca zakończenia</Button>}</Stack>
      {!j.state.goals && <Typography variant="caption">Przed wybraniem celu pokazujemy pełną ścieżkę. Wybór nie zmienia danych ani sposobu liczenia podatku.</Typography>}
    </Stack></TaxDisclosure>}
    {area !== 'goals' && <><TaxDisclosure title="Dokumenty do przygotowania" count={documents.length} description="Zaznacz dokumenty, które sprawdziłeś. Aplikacja nie weryfikuje ich treści. Nie dodawaj skanów ani numerów PESEL."><Stack spacing={2}>{documents.length ? documents.map(d => {
      const saved = j.state.documents.find(v => v.id === d.id);
      return <Box key={d.id}><Stack direction="row" alignItems="flex-start" gap={1}><Checkbox aria-label={`Sprawdzono: ${d.title}`} checked={saved?.ready ?? false} disabled={busy} onChange={e => onSave({ document: { id: d.id, ready: e.target.checked, reference: saved?.reference ?? '' } })} /><Box sx={{ flex: 1, minWidth: 0 }}><Typography fontWeight={500}>{d.title}</Typography><Typography variant="body2" color="text.secondary">{d.source}</Typography>{saved?.reference && <Typography variant="caption">Źródło: {saved.reference}</Typography>}<Button size="small" disabled={busy} onClick={() => setDocumentEdit({ id: d.id, ready: saved?.ready ?? false, reference: saved?.reference ?? '' })}>Opisz źródło</Button></Box></Stack></Box>;
    }) : <Typography variant="body2">Dla tego kroku nie ma dodatkowej listy dokumentów.</Typography>}</Stack></TaxDisclosure>
    {!!checks.length && <TaxDisclosure title="Sprawdź spójność danych" count={checks.length} description="Wskazówki nie zmieniają danych. Prognoza nie jest potwierdzoną wypłatą."><Stack spacing={2}>{checks.slice(0, 30).map((c, i) => <Stack key={`${c.code}-${i}`} spacing={1} sx={{ pb: 2, borderBottom: '1px solid', borderColor: 'divider' }}><Typography variant="body2">{data.people.find(p => p.id === c.personId)?.name ? `${data.people.find(p => p.id === c.personId)!.name}: ` : ''}{c.message}</Typography><Button size="small" sx={{ alignSelf: 'flex-start' }} onClick={() => c.incomeId ? onIncome(c.incomeId) : onGo(c.step, c.personId)}>{c.incomeId ? 'Otwórz wskazaną wypłatę' : c.step === 'TAX' ? 'Otwórz ustawienia roczne w PIT' : 'Sprawdź wpisy i dokument kontrolny'}</Button></Stack>)}{checks.length > 30 && <Typography variant="caption">Pokazano pierwsze 30 z {checks.length} wskazówek. Zakres obliczeń nie jest ograniczony.</Typography>}</Stack></TaxDisclosure>}
    {section === 'INCOMES' && <TaxDisclosure title="Porównaj wypłaty z dokumentem rocznym" description="To kontrola sum, nie kolejny przychód. Przy kilku płatnikach podaj łączną kwotę dla tej samej osoby i źródła."><Stack spacing={2}>
      {j.state.reconciliations.map(r => <Stack key={`${r.personId}-${r.sourceType}`} direction="row" gap={1} alignItems="center" useFlexGap flexWrap="wrap"><Typography variant="body2" sx={{ flex: 1 }}>{data.people.find(p => p.id === r.personId)?.name ?? 'Usunięta osoba'} · {sources[r.sourceType]} · {r.document}</Typography><Button disabled={busy} onClick={() => onSave({ removeReconciliation: { personId: r.personId, sourceType: r.sourceType } })}>Usuń kontrolę</Button></Stack>)}
      <Button variant="outlined" disabled={busy || !data.people.some(p => p.role !== 'CHILD')} sx={{ alignSelf: 'flex-start' }} onClick={() => setControl(true)}>Dodaj lub popraw dokument kontrolny</Button>
    </Stack></TaxDisclosure>}
    {section !== 'OVERVIEW' && <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} justifyContent="space-between" gap={1} sx={{ py: 1 }}><Box><Typography variant="body2">Status: {j.statuses[section]}</Typography><Typography variant="caption" color="text.secondary">Potwierdzasz przegląd danych, nie prawidłowość podatku</Typography></Box><Button variant="outlined" size="small" sx={{ alignSelf: { xs: 'flex-start', sm: 'center' } }} disabled={busy} onClick={() => onSave({ review: section })}>Sprawdziłem ten krok</Button></Stack>}
    </>}
    {control && <ControlForm journey={j} data={data} busy={busy} onClose={() => setControl(false)} onSave={async value => { if (await onSave({ reconciliation: value })) setControl(false); }} />}
    <Dialog open={!!documentEdit} onClose={() => !busy && setDocumentEdit(null)} fullWidth maxWidth="sm"><DialogTitle>Skąd pochodzą dane?</DialogTitle><DialogContent><TextField fullWidth label="Krótka nazwa dokumentu lub zestawienia" value={documentEdit?.reference ?? ''} inputProps={{ maxLength: 120 }} onChange={e => documentEdit && setDocumentEdit({ ...documentEdit, reference: e.target.value })} helperText="Np. zestawienie wypłat od pracodawcy. Bez danych wrażliwych i numerów dokumentów." sx={{ mt: 1 }} /></DialogContent><DialogActions><Button disabled={busy} onClick={() => setDocumentEdit(null)}>Anuluj</Button><Button disabled={busy} onClick={() => { if (documentEdit) void onSave({ document: documentEdit }).then(saved => { if (saved) setDocumentEdit(null); }); }}>Zapisz źródło</Button></DialogActions></Dialog>
  </Stack>;
}

function ControlForm({ journey, data, busy, onClose, onSave }: { journey: Output['journey']; data: Output['overview']; busy: boolean; onClose: () => void; onSave: (value: ReturnType<typeof reconciliationInput.parse>) => void }) {
  const [personId, setPerson] = useState(data.people.find(p => p.role !== 'CHILD')!.id);
  const [source, setSource] = useState<keyof typeof sources>('EMPLOYMENT');
  const initial = journey.state.reconciliations.find(r => r.personId === personId && r.sourceType === source);
  const [document, setDocument] = useState(initial?.document ?? '');
  const keys = ['revenueMinor', 'costsMinor', 'socialMinor', 'advancesMinor'] as const;
  const [amounts, setAmounts] = useState<Record<typeof keys[number], string>>({ revenueMinor: initial ? inputMoney(initial.revenueMinor) : '', costsMinor: initial ? inputMoney(initial.costsMinor) : '', socialMinor: initial ? inputMoney(initial.socialMinor) : '', advancesMinor: initial ? inputMoney(initial.advancesMinor) : '' });
  const [months, setMonths] = useState<number[]>(initial?.expectedMonths ?? []), [error, setError] = useState('');
  const load = (id: string, type: keyof typeof sources) => { const r = journey.state.reconciliations.find(r => r.personId === id && r.sourceType === type); setPerson(id); setSource(type); setDocument(r?.document ?? ''); setMonths(r?.expectedMonths ?? []); setAmounts(Object.fromEntries(keys.map(k => [k, r ? inputMoney(r[k]) : ''])) as typeof amounts); };
  return <Dialog open fullWidth maxWidth="md" onClose={onClose}><DialogTitle>Kontrola rocznych sum</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <Alert severity="info">To tylko porównanie. Nie dodajemy tych kwot do wypłat ani nie zmieniamy podatku. Miesiące zaznacz wyłącznie wtedy, gdy rzeczywiście oczekujesz w nich wypłat z tego źródła.</Alert>
    <TextField select label="Osoba do kontroli" value={personId} onChange={e => load(e.target.value, source)}>{data.people.filter(p => p.role !== 'CHILD').map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
    <TextField select label="Źródło kontrolowanych przychodów" value={source} onChange={e => load(personId, e.target.value as keyof typeof sources)}>{Object.entries(sources).map(([v, label]) => <MenuItem key={v} value={v}>{label}</MenuItem>)}</TextField>
    <TextField label="Dokument kontrolny" value={document} onChange={e => setDocument(e.target.value)} inputProps={{ maxLength: 120 }} />
    {keys.map((key, i) => <TextField key={key} label={['Roczny przychód brutto z dokumentu (PLN)', 'Roczne koszty z dokumentu (PLN)', 'Roczne składki społeczne z dokumentu (PLN)', 'Roczne zaliczki PIT z dokumentu (PLN)'][i]} value={amounts[key]} onChange={e => setAmounts({ ...amounts, [key]: e.target.value })} inputProps={{ inputMode: 'decimal' }} />)}
    <Typography variant="body2">Oczekiwane miesiące otrzymania wypłat (opcjonalnie)</Typography><Stack direction="row" useFlexGap flexWrap="wrap">{Array.from({ length: 12 }, (_, i) => i + 1).map(m => <FormControlLabel key={m} label={String(m).padStart(2, '0')} control={<Checkbox checked={months.includes(m)} onChange={e => setMonths(e.target.checked ? [...months, m] : months.filter(v => v !== m))} />} />)}</Stack>
    {error && <Alert severity="error">{error}</Alert>}
  </Stack></DialogContent><DialogActions><Button onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={busy} onClick={() => { try { onSave(reconciliationInput.parse({ personId, sourceType: source, document, expectedMonths: months, ...Object.fromEntries(keys.map(k => [k, parsePlanningMoney(amounts[k])])) })); } catch { setError('Podaj nazwę dokumentu i cztery nieujemne kwoty. Zero wpisuj tylko wtedy, gdy wynika z dokumentu.'); } }}>Zapisz kontrolę</Button></DialogActions></Dialog>;
}
