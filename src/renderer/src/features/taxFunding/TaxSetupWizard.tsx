import { useEffect, useState } from 'react';
import { alpha, Alert, Box, Button, Card, CardContent, Checkbox, CircularProgress, Divider, FormControlLabel, MenuItem, Radio, Stack, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TextField, Typography } from '@mui/material';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@main/ipc/router';
import type { AccountTaxInput, TaxIncomeInput, TaxPersonInput } from '@shared/taxFunding';
import type { JourneyForm } from '@shared/taxJourney';
import { recentTaxYears } from '@shared/taxJourney';
import { setupSteps, type SaveTaxSetupInput } from '@shared/taxSetup';
import { CHILD_RELIEF_ASSUMED, CHILD_RELIEF_COUNTED, CHILD_RELIEF_NOT_COUNTED, CHILD_RELIEF_ONE_CHILD } from '@shared/childRelief';
import { trpc } from '../../trpc';
import { formatMoney } from '../../lib/format';
import { TaxDisclosure } from './TaxDisclosure';
import { TaxYearNotice } from './TaxYearNotice';

type Output = inferRouterOutputs<AppRouter>['taxFunding'];
type Data = Output['overview'];
type Context = Output['setup'];
export type TaxToolSection = 'OVERVIEW' | 'HOUSEHOLD' | 'INCOMES' | 'ACCOUNTS' | 'TAX' | 'SCENARIOS' | 'ADVANCED';
interface Props {
  year: number; onYear: (year: number) => void;
  onTools: (section: TaxToolSection) => void;
  onIncome: (draft: TaxIncomeInput, data: Data) => void;
  onAccount: (draft: AccountTaxInput, data: Data) => void;
}
const titles = ['Ty i rodzina', 'Formularze PIT', 'Konta z wpływami', 'Sprawdź wpływy', 'IKE, IKZE i inwestycje', 'Podsumowanie'];
const grid = { display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))' }, gap: 2 };
const asPerson = (p?: Data['people'][number]): Omit<TaxPersonInput, 'role'> => p ? { id: p.id, name: p.name, birthDate: p.birthDate, taxResidence: p.taxResidence as TaxPersonInput['taxResidence'] } : { name: '', birthDate: null, taxResidence: 'UNKNOWN' };
const treatment = (value: string) => ({ IKE: 'IKE', IKZE: 'IKZE', PPK: 'PPK', OKI: 'OKI', STANDARD: 'Zwykły rachunek', UNKNOWN: 'Wybierz rodzaj' })[value] ?? value;

export function TaxSetupWizard(props: Props) {
  const context = trpc.taxFunding.setup.useQuery({ year: props.year }, { refetchOnWindowFocus: false });
  const journey = trpc.taxFunding.journey.useQuery({ year: props.year }, { refetchOnWindowFocus: false });
  return <Stack spacing={3} data-tax-wizard sx={{ minWidth: 0 }}>
    <Stack direction="row" gap={2} useFlexGap flexWrap="wrap" alignItems="center" justifyContent="space-between">
      <TextField select label="Rok rozliczenia" value={props.year} onChange={e => props.onYear(Number(e.target.value))} sx={{ minWidth: 170 }}>
        {recentTaxYears(new Date().getFullYear()).map(year => <MenuItem key={year} value={year}>{year}</MenuItem>)}
      </TextField>
      <Button size="small" onClick={() => props.onTools('OVERVIEW')}>Dane i narzędzia szczegółowe</Button>
    </Stack>
    <TaxYearNotice year={props.year} />
    {(context.isError || journey.isError) && <Alert severity="error" action={<Button onClick={() => { void context.refetch(); void journey.refetch(); }}>Ponów</Button>}>{context.error?.message ?? journey.error?.message}</Alert>}
    {(!context.data || !journey.data) && !context.isError && !journey.isError && <Stack direction="row" gap={1} alignItems="center"><CircularProgress size={18} /><Typography>Wczytuję przygotowanie rozliczenia…</Typography></Stack>}
    {context.data && journey.data && <Wizard key={`${props.year}-${context.data.state.revision}`} {...props} context={context.data} forms={journey.data.state.forms} />}
  </Stack>;
}

function Wizard({ context, forms: initialForms, ...props }: Props & { context: Context; forms: JourneyForm[] }) {
  const { state, data } = context;
  const [step, setStep] = useState(state.basicSaved ? state.step : 'BASIC');
  const [forms, setForms] = useState<JourneyForm[]>(initialForms);
  const [bankMode, setBankMode] = useState(state.bankMode);
  const [bankIds, setBankIds] = useState(state.bankAccountIds);
  const [selectedIds, setSelectedIds] = useState(state.transactionIds);
  const [investmentIds, setInvestmentIds] = useState(state.investmentAccountIds);
  const [checked, setChecked] = useState(false);
  useEffect(() => { setChecked(false); }, [context.fingerprint]);
  const [error, setError] = useState('');
  const utils = trpc.useContext();
  const save = trpc.taxFunding.saveSetup.useMutation();
  const index = setupSteps.indexOf(step);
  const hasScale = forms.some(f => f !== 'PIT38');
  const reviewBlocked = (state.bankMode === 'NONE' && data.incomes.length > 0) || (state.bankMode === 'DOCUMENTS' && data.incomes.length === 0);
  const adults = data.people.filter(p => p.role !== 'CHILD');
  const investments = data.accounts.filter(a => ['INVESTMENT', 'BOND', 'SAVINGS'].includes(a.type));
  const bankAccounts = data.accounts.filter(a => a.type !== 'INVESTMENT');
  const refresh = async () => { await Promise.all([utils.taxFunding.setup.invalidate({ year: props.year }), utils.taxFunding.overview.invalidate(), utils.taxFunding.journey.invalidate(), utils.taxFunding.taxReport.invalidate()]); };
  const persist = async (patch: Omit<SaveTaxSetupInput, 'year' | 'revision'>) => {
    setError('');
    try { await save.mutateAsync({ year: props.year, revision: state.revision, ...patch }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się zapisać. Spróbuj ponownie.'); }
  };
  const editAccount = (account: Data['accounts'][number]) => props.onAccount({ accountId: account.id, ownerId: account.ownerId ?? state.primaryPersonId, taxTreatment: account.taxTreatment as AccountTaxInput['taxTreatment'], openingDate: account.openingDate }, data);
  return <>
    <Box component="nav" aria-label="Przygotowanie PIT" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', md: 'repeat(3,minmax(0,1fr))', xl: 'repeat(6,minmax(0,1fr))' }, gap: 1 }}>
      {setupSteps.map((id, i) => {
        // krok jako pasek postępu + numer (✓ dla wykonanych), czytelny także gdy wyłączony.
        const currentIndex = setupSteps.indexOf(step);
        const current = step === id;
        const done = state.basicSaved && i < currentIndex;
        return <Button key={id} disabled={save.isLoading || (!state.basicSaved && i > 0)} aria-current={current ? 'step' : undefined} onClick={() => { setError(''); setChecked(false); setStep(id); }} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 1, px: 0.5, py: 0.75, minWidth: 0, textAlign: 'left', color: current || done ? 'text.primary' : 'text.secondary', '&.Mui-disabled': { color: 'text.secondary', opacity: 0.75 } }}>
          <Box component="span" aria-hidden sx={{ height: 5, borderRadius: 3, bgcolor: current || done ? 'primary.main' : 'action.hover' }} />
          <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: current ? 650 : 500, fontSize: 13.5 }}>
            <Box component="span" sx={{ width: 24, height: 24, flex: 'none', borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', bgcolor: done ? 'primary.main' : current ? (t) => alpha(t.palette.primary.main, 0.14) : 'action.hover', color: done ? 'primary.contrastText' : current ? 'primary.main' : 'text.secondary' }}>{done ? '✓' : i + 1}</Box>
            <Box component="span" sx={{ minWidth: 0 }}>{titles[i]}</Box>
          </Box>
        </Button>;
      })}
    </Box>
    <Card variant="outlined" sx={{ boxShadow: 'none' }}><CardContent sx={{ p: { xs: 2, md: 3 }, '&:last-child': { pb: 3 } }}>
      <Stack spacing={3}>
        <Box><Typography variant="caption" color="text.secondary">Krok {index + 1} z 6 · {props.year}</Typography><Typography component="h2" sx={{ fontSize: 24, fontWeight: 500, mt: .5 }}>{titles[index]}</Typography></Box>
        {step === 'BASIC' && <Basics context={context} year={props.year} onSaved={refresh} />}
        {step === 'FORMS' && <>
          <Typography>Co chcesz rozliczyć? Możesz wybrać formularz dotyczący pracy i osobno PIT-38 dotyczący inwestycji.</Typography>
          <Stack spacing={1}>{([
            ['PIT37', 'PIT-37 — praca, zlecenia i podobne przychody', 'Wybierz, jeśli podatek w ciągu roku rozliczał za Ciebie pracodawca lub inny płatnik.'],
            ['PIT36', 'PIT-36 — przychody według skali bez płatnika', 'Np. samodzielnie rozliczane przychody. Działalność gospodarcza i zagranica wymagają dodatkowej weryfikacji poza tym kalkulatorem.'],
            ['PIT38', 'PIT-38 — sprzedaż akcji i ETF', 'Osobne rozliczenie inwestycji ze zwykłych rachunków. Nie łączymy go z wynagrodzeniem ani ze wspólnym PIT małżonków.']
          ] as const).map(([id, label, text]) => <FormControlLabel key={id} sx={{ m: 0, p: 1.5, border: '1px solid', borderColor: forms.includes(id) ? 'primary.main' : 'divider', borderRadius: 2, alignItems: 'flex-start' }} control={<Checkbox checked={forms.includes(id)} onChange={e => setForms(e.target.checked ? [...forms, id] : forms.filter(f => f !== id))} />} label={<Box sx={{ pt: 1 }}><Typography variant="body2" fontWeight={500}>{label}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{text}</Typography></Box>} />)}</Stack>
          {!forms.length && <Typography color="text.secondary" variant="body2">Wybierz co najmniej jeden formularz</Typography>}
          {state.childrenCount > 0 && <Alert severity="info">Liczba dzieci: {state.childrenCount}. {CHILD_RELIEF_COUNTED} {CHILD_RELIEF_NOT_COUNTED}</Alert>}
          <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={!forms.length || save.isLoading} onClick={() => void persist({ step: hasScale ? 'BANKS' : 'INVESTMENTS', forms })}>Zapisz i przejdź dalej</Button>
        </>}
        {step === 'BANKS' && <>
          <Typography>Skąd sprawdzimy Twoje przychody? Pobierzemy listę wpływów z wybranych kont. Niczego nie dodamy do PIT bez Twojego sprawdzenia.</Typography>
          <Stack spacing={1}>{([['BANK', 'Wybiorę wpływy z historii kont'], ['DOCUMENTS', 'Wpiszę kwoty z dokumentów, np. PIT-11'], ['NONE', 'Nie mam takich przychodów w tym roku']] as const).map(([value, label]) => <FormControlLabel key={value} control={<Radio checked={bankMode === value} onChange={() => setBankMode(value)} />} label={label} />)}</Stack>
          {bankMode === 'BANK' && <Stack spacing={1}>
            {!bankAccounts.length && <Alert severity="info">Nie ma kont bankowych. Dodaj konto i zaimportuj historię w Kontach i transakcjach albo wybierz dane z dokumentów.</Alert>}
            {bankAccounts.map(account => <Box key={account.id} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5 }}><Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} justifyContent="space-between"><FormControlLabel sx={{ m: 0, minWidth: 0 }} control={<Checkbox checked={bankIds.includes(account.id)} onChange={e => setBankIds(e.target.checked ? [...bankIds, account.id] : bankIds.filter(id => id !== account.id))} />} label={`${account.name} · ${account.currency}${!account.isActive ? ' · nieaktywne' : ''}`} /><Button size="small" onClick={() => editAccount(account)}>{data.people.find(p => p.id === account.ownerId)?.name ?? 'Przypisz osobę'}</Button></Stack></Box>)}
            <Typography variant="body2" color="text.secondary">Pokażemy tylko dodatnie wpływy z {props.year}. Pomijamy operacje oznaczone jako transfery wewnętrzne i korekty. Kwoty w różnych walutach pokażemy osobno.</Typography>
          </Stack>}
          {bankMode === 'DOCUMENTS' && <Typography variant="body2" color="text.secondary">W kolejnym kroku dodasz kwoty brutto, koszty, składki i zaliczki z dokumentu. Nie musisz łączyć konta bankowego.</Typography>}
          {bankMode === 'NONE' && <Typography variant="body2" color="text.secondary">Ten wybór opisuje przygotowanie danych. Brak przychodów potwierdzisz też dla każdej osoby w ustawieniach rocznych, przed wyliczeniem podatku.</Typography>}
          <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={save.isLoading || (bankMode === 'BANK' && !bankIds.length)} onClick={() => void persist({ step: 'REVIEW', bankMode, bankAccountIds: bankMode === 'BANK' ? bankIds : [], transactionIds: bankMode === 'BANK' ? selectedIds.filter(id => state.bankAccountIds.every(a => bankIds.includes(a))) : [] })}>Pokaż dane do sprawdzenia</Button>
        </>}
        {step === 'REVIEW' && <>
          {state.bankMode === 'BANK' && <BankReview year={props.year} accountIds={state.bankAccountIds} selected={selectedIds} onSelected={setSelectedIds} data={data} onIncome={draft => props.onIncome(draft, data)} />}
{state.bankMode === 'BANK' && <Box><Typography variant="body2">Liczba zapisanych wpływów: {context.selectedCount}</Typography>{context.totals.map(total => <Typography key={total.currency} variant="body2">{formatMoney(total)} — kwota na kontach, nie brutto do PIT</Typography>)}</Box>}
          <Divider />
          <Box><Typography variant="subtitle1">Teraz sprawdź kwoty do PIT</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Wpływ na konto zwykle pokazuje wypłatę netto. Do PIT potrzebujemy przychodu brutto, kosztów, składek społecznych i zaliczek. Dodaj te kwoty z dokumentu płacowego lub PIT-11. Sam wybór transakcji nie zwiększa przychodu w kalkulatorze.</Typography></Box>
          {!!adults.length && <Stack direction="row" gap={1} useFlexGap flexWrap="wrap">{adults.map(person => <Button key={person.id} variant="outlined" onClick={() => props.onIncome({ personId: person.id, taxYear: props.year, sourceType: 'EMPLOYMENT', receivedOn: '', revenueMinor: '0', costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT', note: null }, data)}>Dodaj dane z dokumentu: {person.name}</Button>)}</Stack>}
          <IncomeReview data={data} onEdit={row => props.onIncome(row, data)} />
          {state.bankMode === 'NONE' && data.incomes.length > 0 && <Alert severity="warning">Wybrano brak przychodów, ale w tym roku są już zapisane dane do PIT. Wróć do wyboru źródła lub popraw istniejące wpisy w narzędziach szczegółowych.</Alert>}
          {state.bankMode === 'DOCUMENTS' && !data.incomes.length && <Typography variant="body2" color="text.secondary">Dodaj dane z dokumentu, zanim potwierdzisz ten krok. Jeśli nie było przychodów, wróć i wybierz odpowiednią opcję.</Typography>}
          {state.bankMode === 'BANK' && <Button variant="outlined" sx={{ alignSelf: 'flex-start' }} disabled={save.isLoading} onClick={() => void persist({ step: 'REVIEW', transactionIds: selectedIds })}>Zapisz wybór wpływów ({selectedIds.length})</Button>}
          {context.invalidSelectedCount > 0 && <Alert severity="warning">{context.invalidSelectedCount} wcześniej wybranych transakcji zmieniło się lub zostało usuniętych. Sprawdź listę i zapisz wybór ponownie.</Alert>}
          <FormControlLabel control={<Checkbox checked={checked} onChange={e => setChecked(e.target.checked)} />} label={state.bankMode === 'BANK' ? 'Sprawdziłem wybrane wpływy. Wiem, że nie są to automatycznie kwoty brutto do PIT' : state.bankMode === 'NONE' ? 'Potwierdzam wybór bez przychodów — sprawdzę go jeszcze w ustawieniach rocznych' : 'Sprawdziłem wpisane dane z dokumentami'} />
          <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={!checked || reviewBlocked || save.isLoading || JSON.stringify(selectedIds) !== JSON.stringify(state.transactionIds) || context.invalidSelectedCount > 0} onClick={() => void persist({ step: 'INVESTMENTS', confirmReview: context.fingerprint })}>Potwierdź i przejdź do rachunków</Button>
        </>}
        {step === 'INVESTMENTS' && <>
          <Typography>Wybierz rachunki, które chcesz teraz przygotować. Przy każdym sprawdź właściciela i oznaczenie: zwykły rachunek, IKE albo IKZE.</Typography>
          <Typography variant="body2" color="text.secondary">Zwykłe rachunki z akcjami i ETF prowadzą do PIT-38. IKE i IKZE sprawdzamy oddzielnie — ich saldo nie jest przychodem z pracy ani kwotą odliczenia IKZE.</Typography>
          {!investments.length && <Typography variant="body2">Nie ma rachunków inwestycyjnych ani oszczędnościowych. Możesz przejść dalej.</Typography>}
          <Stack spacing={1}>{investments.map(account => <Box key={account.id} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}><Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }}><FormControlLabel sx={{ m: 0, minWidth: 0 }} control={<Checkbox checked={investmentIds.includes(account.id)} onChange={e => setInvestmentIds(e.target.checked ? [...investmentIds, account.id] : investmentIds.filter(id => id !== account.id))} />} label={<Box><Typography variant="body2">{account.name}</Typography><Typography variant="caption" color="text.secondary">{treatment(account.taxTreatment)} · {data.people.find(p => p.id === account.ownerId)?.name ?? 'Brak właściciela'}</Typography></Box>} /><Button size="small" variant="outlined" onClick={() => editAccount(account)}>Ustaw rodzaj i właściciela</Button></Stack></Box>)}</Stack>
          <Typography variant="caption" color="text.secondary">Wybór jest listą rachunków do przygotowania, nie filtrem pozwalającym pominąć inne rachunki w rozliczeniu rocznym. Kontrola PIT-38 nadal wymaga kompletnej historii wszystkich rachunków podatnika.</Typography>
          {investmentIds.some(id => { const a = data.accounts.find(a => a.id === id); return !a?.ownerId || a.taxTreatment === 'UNKNOWN'; }) && <Alert severity="warning">Ustaw właściciela i rodzaj każdego wybranego rachunku, aby wiedzieć, do którego rozliczenia należy.</Alert>}
<Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={save.isLoading || investmentIds.some(id => { const a = data.accounts.find(a => a.id === id); return !a?.ownerId || a.taxTreatment === 'UNKNOWN'; })} onClick={() => void persist({ step: 'SUMMARY', investmentAccountIds: investmentIds })}>{investmentIds.length ? 'Zapisz rachunki i pokaż podsumowanie' : investments.length ? 'Pomiń rachunki na razie' : 'Nie mam takich rachunków — dalej'}</Button>
        </>}
        {step === 'SUMMARY' && <>
          <Typography>Tu widać, co już wybrałeś i czego jeszcze brakuje do obliczenia. Przygotowanie danych nie oznacza złożenia zeznania.</Typography>
          <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '200px minmax(0,1fr)' }, gap: 1.5, '& dt': { color: 'text.secondary' }, '& dd': { m: 0, overflowWrap: 'anywhere' } }}>
            <Typography component="dt" variant="body2">Rozliczenie</Typography><Typography component="dd" variant="body2">{data.household?.jointMode === 'COUPLE' ? 'Wspólnie z małżonkiem — warunki do potwierdzenia' : 'Indywidualnie'} · {data.people.find(p => p.id === state.primaryPersonId)?.name ?? 'Nie wybrano osoby'}</Typography>
            <Typography component="dt" variant="body2">Dzieci</Typography><Typography component="dd" variant="body2">{state.childrenCount}{state.childrenCount > 0 ? ' · ulga na dzieci jest w wyniku PIT' : ''}</Typography>
            <Typography component="dt" variant="body2">Formularze</Typography><Typography component="dd" variant="body2">{initialForms.map(f => f.replace('PIT', 'PIT-')).join(', ') || 'Nie wybrano'}</Typography>
            <Typography component="dt" variant="body2">Wpływy do sprawdzenia</Typography><Box component="dd"><Typography variant="body2">{state.bankMode === 'BANK' ? `Transakcje: ${context.selectedCount} · Konta: ${state.bankAccountIds.length}` : state.bankMode === 'DOCUMENTS' ? 'Dane z dokumentów, bez pobierania wpływów' : 'Zadeklarowano brak przychodów'}</Typography>{context.totals.map(total => <Typography variant="body2" key={total.currency}>{formatMoney(total)} — suma wpływów, nie przychód brutto</Typography>)}</Box>
            <Typography component="dt" variant="body2">Dane do kalkulatora</Typography><Typography component="dd" variant="body2">Liczba wpisów: {data.incomes.length}</Typography>
            <Typography component="dt" variant="body2">Rachunki do przygotowania</Typography><Typography component="dd" variant="body2">{state.investmentAccountIds.map(id => { const a = data.accounts.find(a => a.id === id); return a ? `${a.name} (${treatment(a.taxTreatment)})` : 'Usunięty rachunek — sprawdź wybór'; }).join(', ') || (state.investmentsSaved ? 'Nie wybrano rachunków' : 'Jeszcze nie sprawdzono')}</Typography>
          </Box>
          {hasScale && !context.reviewCurrent && <Alert severity="warning" action={<Button onClick={() => setStep('REVIEW')}>Sprawdź</Button>}>Lista wpływów nie jest jeszcze potwierdzona albo zmieniła się od ostatniego sprawdzenia.</Alert>}
          {!initialForms.length && <Alert severity="warning" action={<Button onClick={() => setStep('FORMS')}>Wybierz PIT</Button>}>Wybierz formularze, zanim przejdziesz do obliczeń.</Alert>}
          {hasScale && !data.incomes.length && state.bankMode !== 'NONE' && <Alert severity="warning" action={<Button onClick={() => setStep('REVIEW')}>Uzupełnij</Button>}>Brakuje kwot brutto i pozostałych danych z dokumentów. Sama lista wpływów nie wystarczy do wyliczenia PIT.</Alert>}
          <Stack spacing={1.5}>
            {hasScale && <Box><Typography variant="subtitle1">Następnie: sprawdź roczne dane i wynik PIT</Typography><Typography variant="body2" color="text.secondary">Dla każdej osoby potwierdzisz kompletność przychodów, ewentualny brak dochodów, wpłaty IKZE i warunki wspólnego rozliczenia. Brakujące dane nie będą zastępowane zerem.</Typography><Button sx={{ mt: 1 }} variant="contained" disabled={!state.basicSaved || !context.reviewCurrent} onClick={() => props.onTools('TAX')}>Sprawdź roczne dane i oblicz PIT</Button></Box>}
            {(initialForms.includes('PIT38') || state.investmentAccountIds.length > 0) && <Box><Typography variant="subtitle1">Inwestycje i rachunki emerytalne</Typography><Typography variant="body2" color="text.secondary">Sprawdź historię sprzedaży do PIT-38 oraz osobno dokumenty IKE i IKZE. Rachunki nie znikają z kontroli podatkowej po odznaczeniu ich w kreatorze.</Typography><Button sx={{ mt: 1 }} variant={hasScale ? 'outlined' : 'contained'} onClick={() => props.onTools('ADVANCED')}>Przygotuj rozliczenie inwestycji</Button></Box>}
          </Stack>
          <TaxDisclosure title="Pozostałe narzędzia"><Stack direction="row" gap={1} useFlexGap flexWrap="wrap"><Button onClick={() => props.onTools('HOUSEHOLD')}>Osoby i warunki wspólnego PIT</Button><Button onClick={() => props.onTools('INCOMES')}>Wszystkie wpisy przychodów</Button><Button onClick={() => props.onTools('SCENARIOS')}>Plan finansowania wydatku</Button></Stack></TaxDisclosure>
        </>}
        {error && <Alert severity="error">{error}</Alert>}
        {step !== 'BASIC' && <Box><Button disabled={save.isLoading} onClick={() => { setChecked(false); setStep(setupSteps[Math.max(0, index - 1)]!); }}>Wstecz</Button>{save.isLoading && <CircularProgress size={18} sx={{ ml: 2 }} />}</Box>}
      </Stack>
    </CardContent></Card>
  </>;
}

export function Basics({ context, year, onSaved, submitLabel = 'Zapisz i wybierz PIT' }: { context: Context; year: number; onSaved: () => Promise<void>; submitLabel?: string }) {
  const { state, data } = context;
  const adults = data.people.filter(p => p.role !== 'CHILD');
  const [self, setSelf] = useState(asPerson(adults.find(p => p.id === state.primaryPersonId) ?? adults[0]));
  const [spouse, setSpouse] = useState(asPerson(adults.find(p => p.id === state.spouseId) ?? adults.find(p => p.id !== self.id)));
  const [joint, setJoint] = useState(data.household?.jointMode === 'COUPLE');
  const [children, setChildren] = useState(String(state.basicSaved ? state.childrenCount : data.people.filter(p => p.role === 'CHILD').length));
  const [dates, setDates] = useState({ marriageDate: data.household?.marriageDate ?? null, communityFrom: data.household?.communityFrom ?? null, communityTo: data.household?.communityTo ?? null });
  const [error, setError] = useState('');
  const save = trpc.taxFunding.saveSetupBasics.useMutation();
  const personFields = (person: typeof self, setPerson: (p: typeof self) => void, label: string) => <Stack spacing={2}>
    <Typography variant="subtitle1">{label}</Typography>
    {!!adults.length && <TextField select label={`Osoba — ${label.toLowerCase()}`} value={person.id ?? ''} onChange={e => setPerson(asPerson(adults.find(p => p.id === e.target.value)))}><MenuItem value="">Dodaj nową osobę</MenuItem>{adults.map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>}
    <TextField label={label === 'Twoje dane' ? 'Twoje imię' : 'Imię małżonka'} value={person.name} onChange={e => setPerson({ ...person, name: e.target.value })} />
    <Box sx={grid}><TextField label="Data urodzenia" type="date" InputLabelProps={{ shrink: true }} value={person.birthDate ?? ''} onChange={e => setPerson({ ...person, birthDate: e.target.value || null })} helperText="Potrzebna m.in. do sprawdzenia ulgi dla młodych" /><TextField select label="Gdzie rozliczasz podatki?" value={person.taxResidence} onChange={e => setPerson({ ...person, taxResidence: e.target.value as typeof person.taxResidence })}><MenuItem value="UNKNOWN">Jeszcze nie wiem</MenuItem><MenuItem value="PL">Polska</MenuItem><MenuItem value="OTHER">Inny kraj</MenuItem></TextField></Box>
  </Stack>;
  return <Stack spacing={3}>
    <Box><Typography>Jak chcesz się rozliczyć?</Typography><Stack direction={{ xs: 'column', sm: 'row' }} gap={1}><FormControlLabel control={<Radio checked={!joint} onChange={() => setJoint(false)} />} label="Samodzielnie" /><FormControlLabel control={<Radio checked={joint} onChange={() => setJoint(true)} />} label="Wspólnie z żoną lub mężem" /></Stack></Box>
    {personFields(self, setSelf, 'Twoje dane')}
    {joint && <>{personFields(spouse, setSpouse, 'Dane małżonka')}<TaxDisclosure title="Daty małżeństwa i wspólności — jeśli znasz"><Box sx={grid}>{([['marriageDate', 'Data ślubu'], ['communityFrom', 'Wspólność majątkowa od'], ['communityTo', 'Wspólność majątkowa do — jeśli ustała']] as const).map(([key, label]) => <TextField key={key} label={label} type="date" InputLabelProps={{ shrink: true }} value={dates[key] ?? ''} onChange={e => setDates({ ...dates, [key]: e.target.value || null })} />)}</Box></TaxDisclosure><Typography variant="body2" color="text.secondary">Teraz wybierasz sposób przygotowania danych. Warunki wspólnego rozliczenia potwierdzisz przed obliczeniem podatku. PIT-38 pozostaje osobnym rozliczeniem każdej osoby.</Typography></>}
    <TextField label="Ile masz dzieci?" value={children} onChange={e => setChildren(e.target.value)} inputProps={{ inputMode: 'numeric' }} sx={{ maxWidth: 240 }} helperText="Wpisz 0, jeśli nie masz dzieci" />
    {Number(children) > 0 && <Alert severity="info">{CHILD_RELIEF_COUNTED} {CHILD_RELIEF_ASSUMED} {Number(children) === 1 ? `${CHILD_RELIEF_ONE_CHILD} ` : ''}{CHILD_RELIEF_NOT_COUNTED} Nie potrzebujemy nazwisk ani numerów PESEL dzieci.</Alert>}
    {error && <Alert severity="error">{error}</Alert>}
    <Button variant="contained" disabled={save.isLoading || !self.name.trim() || (joint && !spouse.name.trim())} sx={{ alignSelf: 'flex-start' }} onClick={async () => {
      setError(''); if (!/^\d{1,2}$/.test(children)) { setError('Podaj liczbę dzieci od 0 do 99.'); return; }
      try { await save.mutateAsync({ year, revision: state.revision, self, spouse: joint ? spouse : null, childrenCount: Number(children), ...dates }); await onSaved(); }
      catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się zapisać danych.'); }
    }}>{save.isLoading ? 'Zapisuję…' : submitLabel}</Button>
  </Stack>;
}

function BankReview({ year, accountIds, selected, onSelected, data, onIncome }: { year: number; accountIds: string[]; selected: string[]; onSelected: (ids: string[]) => void; data: Data; onIncome: (draft: TaxIncomeInput) => void }) {
  const [search, setSearch] = useState(''), [page, setPage] = useState(0), [size, setSize] = useState<10 | 25 | 50 | 100>(25);
  const query = trpc.taxFunding.bankIncomeCandidates.useQuery({ year, accountIds, search, page, size }, { keepPreviousData: true, refetchOnWindowFocus: false });
  const rows = query.data?.items ?? [], pageIds = rows.map(r => r.id), checked = pageIds.length > 0 && pageIds.every(id => selected.includes(id));
  return <Stack spacing={2}>
    <Typography>Wybierz tylko wpływy, które chcesz porównać z przychodami. Odznacz zwroty zakupów, pożyczki i przelewy od znajomych, jeśli nie są przychodem do Twojego PIT.</Typography>
    <Stack direction="row" gap={1} useFlexGap flexWrap="wrap" alignItems="center"><TextField label="Szukaj nadawcy lub opisu" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} sx={{ flex: '1 1 240px' }} /><Typography variant="body2">Wybrano: {selected.length}</Typography><Button disabled={!selected.length} onClick={() => onSelected([])}>Odznacz wszystkie</Button></Stack>
    {query.isFetching && <Typography variant="body2" color="text.secondary">Wczytuję wpływy…</Typography>}
    {query.isError && <Alert severity="error">{query.error.message}</Alert>}
    {!query.isFetching && query.data?.count === 0 && <Alert severity="info">Nie znaleziono wpływów dla wybranych kont i roku. Sprawdź import historii, konta lub wyszukiwanie. Możesz też wpisać dane bezpośrednio z dokumentów.</Alert>}
{!!rows.length && <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ minWidth: 720, '& td': { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}><colgroup><col style={{ width: 64 }} /><col /><col /><col /><col /></colgroup><TableHead><TableRow><TableCell padding="checkbox" sx={{ width: 64, minWidth: 64, p: 0, overflow: 'visible' }}><Checkbox inputProps={{ 'aria-label': 'Zaznacz wpływy na tej stronie' }} checked={checked} disabled={query.isFetching} indeterminate={!checked && pageIds.some(id => selected.includes(id))} onChange={e => onSelected(e.target.checked ? [...new Set([...selected, ...pageIds])] : selected.filter(id => !pageIds.includes(id)))} /></TableCell>{['Data', 'Konto i nadawca', 'Opis', 'Kwota wpływu'].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map(row => <TableRow key={row.id}><TableCell padding="checkbox" sx={{ width: 64, minWidth: 64, p: 0, overflow: 'visible' }}><Checkbox inputProps={{ 'aria-label': `Wybierz wpływ ${row.operationDate} ${row.counterpartyName ?? row.description}` }} checked={selected.includes(row.id)} disabled={query.isFetching} onChange={e => onSelected(e.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} /></TableCell><TableCell>{row.operationDate}</TableCell><TableCell>{data.accounts.find(a => a.id === row.accountId)?.name}<Typography variant="caption" display="block">{row.counterpartyName || 'Nie podano nadawcy'}</Typography></TableCell><TableCell>{row.transactionTitle || row.description}<Button size="small" disabled={!data.people.some(p => p.role !== 'CHILD')} onClick={() => onIncome({ personId: data.people.find(p => p.role !== 'CHILD' && p.id === data.accounts.find(a => a.id === row.accountId)?.ownerId)?.id ?? data.people.find(p => p.role !== 'CHILD')!.id, taxYear: year, sourceType: 'EMPLOYMENT', receivedOn: row.operationDate, revenueMinor: '0', costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'DOCUMENT', note: `Dokument dla wpływu ${row.operationDate}, ${row.counterpartyName || row.description}. Netto na konto: ${formatMoney(row)}. Id: ${row.id}`.slice(0, 500) })}>Uzupełnij z dokumentu</Button></TableCell><TableCell align="right">{formatMoney(row)}</TableCell></TableRow>)}</TableBody></Table></Box>}
<TablePagination component="div" SelectProps={{ native: true, inputProps: { 'aria-label': 'Liczba wpływów na stronie' } }} getItemAriaLabel={type => type === 'next' ? 'Następna strona wpływów' : type === 'previous' ? 'Poprzednia strona wpływów' : 'Przejdź do strony wpływów'} count={query.data?.count ?? 0} page={page} rowsPerPage={size} rowsPerPageOptions={[10, 25, 50, 100]} onPageChange={(_, value) => setPage(value)} onRowsPerPageChange={e => { setSize(Number(e.target.value) as typeof size); setPage(0); }} labelRowsPerPage="Wierszy:" labelDisplayedRows={({ from, to, count }) => `${from}–${to} z ${count}`} />
    <Typography variant="caption" color="text.secondary">Zaznaczenia zostają przy zmianie strony. Przycisk „Zapisz wybór wpływów” zapisze listę dla tego roku; nie zmieni kategorii ani historii bankowej.</Typography>
  </Stack>;
}

function IncomeReview({ data, onEdit }: { data: Data; onEdit: (income: TaxIncomeInput) => void }) {
  return <Stack spacing={1}>
    <Typography variant="body2" color="text.secondary">Liczba wpisów do kalkulatora: {data.incomes.length}</Typography>
    {data.incomes.slice(0, 10).map(row => <Stack key={row.id} direction={{ xs: 'column', sm: 'row' }} gap={1} justifyContent="space-between" sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}><Box><Typography variant="body2">{data.people.find(p => p.id === row.personId)?.name} · {row.receivedOn}</Typography><Typography variant="caption" color="text.secondary">Brutto: {formatMoney({ amountMinor: row.revenueMinor, currency: 'PLN' })} · {row.note || 'Bez nazwy dokumentu'}{row.evidence === 'ESTIMATE' ? ' · prognoza' : ''}</Typography></Box><Button size="small" onClick={() => onEdit({ ...row, sourceType: row.sourceType as TaxIncomeInput['sourceType'], evidence: row.evidence as TaxIncomeInput['evidence'] })}>Popraw dane</Button></Stack>)}
    {data.incomes.length > 10 && <Typography variant="caption" color="text.secondary">Pozostałe wpisy znajdziesz w narzędziach szczegółowych → Przychody</Typography>}
  </Stack>;
}
