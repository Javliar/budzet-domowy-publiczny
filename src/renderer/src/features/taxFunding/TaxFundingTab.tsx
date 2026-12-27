import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import { useEffect, useState } from 'react';
import { PageToolbar } from '../../ui/kit';
import { Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TablePagination, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { formatMoney } from '../../lib/format';
import { householdInput, personInput, accountTaxInput, incomeInput } from '@shared/taxFunding';
import type { HouseholdInput, TaxPersonInput, AccountTaxInput, TaxIncomeInput } from '@shared/taxFunding';
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@main/ipc/router';
import { TaxCalculatorPanel } from './TaxCalculatorPanel';
import { FundingScenariosPanel } from './FundingScenariosPanel';
import { AdvancedTaxPanel } from './AdvancedTaxPanel';
import { JourneyTools } from './JourneyTools';
import { recentTaxYears, type JourneyForm, type JourneyUpdate, type JourneyStep } from '@shared/taxJourney';
import { hasTaxRules, taxRuleYearsText } from '@shared/taxYears';
import { CHILD_RELIEF_ASSUMED, CHILD_RELIEF_NOT_COUNTED } from '@shared/childRelief';
import { TaxDisclosure } from './TaxDisclosure';
import CheckIcon from '@mui/icons-material/Check';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { TaxYearDashboard, type TaxView } from './TaxYearDashboard';
import { TaxAdvisor } from '../taxAdvisor/TaxAdvisor';
import { defaultTaxYear } from '../taxAdvisor/yearOverviewModel';
import { fillHeightSx } from '../../ui/fillHeight';

type Overview = inferRouterOutputs<AppRouter>['taxFunding']['overview'];
type Section = 'OVERVIEW' | 'HOUSEHOLD' | 'INCOMES' | 'ACCOUNTS' | 'TAX' | 'SCENARIOS' | 'ADVANCED';
const labels = { OVERVIEW: 'Przegląd', HOUSEHOLD: 'Gospodarstwo', INCOMES: 'Przychody', ACCOUNTS: 'Rachunki i właściciele', TAX: 'Kalkulator PIT', SCENARIOS: 'Plan i scenariusze', ADVANCED: 'Inwestycje i wypłaty' };
const allSteps: Exclude<Section, 'OVERVIEW'>[] = ['HOUSEHOLD', 'ACCOUNTS', 'INCOMES', 'TAX', 'ADVANCED', 'SCENARIOS'];
const guide: Record<Exclude<Section, 'OVERVIEW'>, { title: string; task: string; source: string; result: string }> = {
  HOUSEHOLD: { title: 'Kogo obejmuje plan?', task: 'Dodaj siebie i inne osoby: dorosłych, dzieci lub osoby na utrzymaniu. Wybierz rozliczenia indywidualne albo parę do porównania wspólnego PIT.', source: 'Własne dane: daty urodzenia i rezydencja. Daty małżeństwa i wspólności tylko wtedy, gdy chcesz porównać wspólne rozliczenie.', result: 'Lista osób i wyraźnie wybrany sposób porównania. Nie musisz mieć małżonka ani dodawać dwóch osób.' },
  ACCOUNTS: { title: 'Czyje są pieniądze i jaki to rachunek?', task: 'Przypisz właściciela każdego konta. Oznacz zwykły rachunek, IKE albo IKZE i sprawdź datę otwarcia.', source: 'Umowa i panel instytucji finansowej. Lista kont pochodzi z Ustawień → Konta; nie zakładamy rodzaju na podstawie samej nazwy.', result: 'Rachunki połączone z osobami. Oznaczenie IKE/IKZE nie potwierdza jeszcze prawa do wypłaty bez podatku.' },
  INCOMES: { title: 'Jakie przychody wystąpiły w tym roku?', task: 'Dodaj poszczególne wypłaty z rzeczywistymi datami, osobno dla każdej osoby. Nie dodawaj rocznego podsumowania obok tych samych wypłat.', source: 'Zestawienie wynagrodzeń lub dokument wypłaty; PIT-11 pomaga sprawdzić roczne sumy. Potrzebujesz dat otrzymania, przychodu brutto, kosztów, składek społecznych i zaliczek PIT — nie kwoty netto przelewu. Daty są ważne m.in. przy uldze dla młodych.', result: 'Dane za wybrany rok. Brak przychodów potwierdzisz w ustawieniach rocznych kolejnego kroku; nie zastępuj braków zerem.' },
  TAX: { title: 'Potwierdź zakres i zobacz szacunek PIT', task: 'Przy każdej dorosłej osobie otwórz Ustawienia roczne. Potwierdź pełny rok lub brak przychodów i sprawdź obsługiwany zakres.', source: 'Dokumenty z poprzedniego kroku i potwierdzenia wpłat IKZE. Prognozy pozostają prognozami, a niewypełnione warunki blokują wynik.', result: 'PIT według skali oraz możliwy zwrot lub dopłata. Dla wskazanej pary także porównanie wspólnego PIT. To szacunek, nie gotowe zeznanie.' },
  ADVANCED: { title: 'Sprawdź inwestycje i warunki wypłat', task: 'Jeśli masz sprzedaże akcji/ETF, uzupełnij ich historię i potwierdzenia PIT-38. Przed planowaną wypłatą IKE/IKZE lub obligacji sprawdź warunki źródła.', source: 'Pełna historia brokera, daty i koszty operacji, kursy NBP oraz dokumentacja instytucji. Sam import ostatniego wyciągu może nie wystarczyć do FIFO.', result: 'Osobny wynik PIT-38 i dane o dostępności środków. Gdy ten krok Cię nie dotyczy, możesz przejść dalej bez wymyślania operacji.' },
  SCENARIOS: { title: 'Na co i kiedy potrzebujesz pieniędzy?', task: 'Ustaw kwotę celu, termin i rezerwę. Porównaj źródła finansowania lub zbuduj własny plan; zapisz wybrany wariant.', source: 'Bieżące salda i wyceny z aplikacji oraz potwierdzone opłaty, terminy i warunki wypłat z poprzedniego kroku.', result: 'Plan gotówki w czasie, koszty i zagrożenia. Symulacja nie sprzedaje aktywów ani nie tworzy rzeczywistych przelewów.' }
};
const treatmentLabels: Record<string, string> = { UNKNOWN: 'Do ustalenia', STANDARD: 'Zwykły rachunek', IKE: 'IKE', IKZE: 'IKZE', PPK: 'PPK', OKI: 'OKI' };
const sourceLabels: Record<string, string> = { EMPLOYMENT: 'Umowa o pracę', MANDATE: 'Umowa zlecenia', DOMESTIC_SCALE: 'Krajowe bez płatnika — skala / PIT-36', IKZE_RETURN: 'Wcześniejszy zwrot IKZE — skala', BUSINESS_SCALE: 'Działalność gospodarcza — do weryfikacji PIT-36', FOREIGN_SCALE: 'Zagraniczne — do weryfikacji PIT-36', OTHER: 'Inne — do weryfikacji' };
const evidenceLabels: Record<string, string> = { DOCUMENT: 'Z dokumentu', MANUAL: 'Wpis ręczny', ESTIMATE: 'Prognoza' };
const money = (value: string) => formatMoney({ amountMinor: value, currency: 'PLN' });
const toInput = (value: string) => `${BigInt(value) / 100n},${(BigInt(value) % 100n).toString().padStart(2, '0')}`;
const toMinor = (value: string) => {
  const match = value.trim().replace(/\s/g, '').replace(',', '.').match(/^(\d{1,14})(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error('Podaj kwotę w złotych, z najwyżej dwoma miejscami po przecinku.');
  return (BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))).toString();
};
const dateProps = { InputLabelProps: { shrink: true } };
const fields = { display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 2 };

// Etap: pulpit roku (makieta Podatki B) jako główny widok; ścieżki uzupełniania (Podatki C) otwierane z kart.
// Dotychczasowe szczegółowe narzędzia zostają jako „Wszystkie dane roku”.
export function TaxFundingTab(): JSX.Element {
  // W sezonie rozliczeń (do terminu zeznania) domyślnie rok poprzedni — ten, który się teraz rozlicza.
  const [year, setYear] = useState(() => defaultTaxYear(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })));
  const [view, setView] = useState<TaxView>({ kind: 'DASHBOARD' });
  const utils = trpc.useContext();
  const refresh = async () => { await Promise.all([utils.taxFunding.setup.invalidate(), utils.taxFunding.overview.invalidate(), utils.taxFunding.taxReport.invalidate(), utils.taxFunding.journey.invalidate(), utils.taxFunding.advancedContext.invalidate(), utils.taxFunding.scenarios.invalidate(), utils.banking.listAccounts.invalidate(), utils.banking.listAccountOwners.invalidate()]); };
  const back = () => { setView({ kind: 'DASHBOARD' }); void refresh(); };
  const context = view.kind === 'DATA' ? 'Dane szczegółowe' : 'Doradca podatkowy';
  return <Stack spacing={2.5} sx={fillHeightSx}>
    <PageToolbar title="Podatki i finansowanie" context={context} />
    {view.kind !== 'DATA' && <TaxAdvisor year={year} onYear={setYear} onOpenData={() => setView({ kind: 'DATA' })} />}
    {view.kind === 'DATA' && <Stack spacing={2}><Button startIcon={<ArrowBackRoundedIcon />} sx={{ alignSelf: 'flex-start' }} onClick={back}>Pulpit podatków</Button><TaxFundingDetails key={year} initialYear={year} initialSection="OVERVIEW" /></Stack>}
  </Stack>;
}

export function TaxFundingDetails({ initialYear, initialSection }: { initialYear: number; initialSection: Section }): JSX.Element {
  const [year, setYear] = useState(initialYear);
  const [section, selectSection] = useState<Section>(initialSection);
  const [taxFocus, setTaxFocus] = useState<{ id: string; request: number } | null>(null);
  const [issuesPage, setIssuesPage] = useState(0);
  const query = trpc.taxFunding.overview.useQuery({ year });
  const journey = trpc.taxFunding.journey.useQuery({ year });
  const forms = journey.data?.state.forms ?? [];
  const hasScale = forms.includes('PIT36') || forms.includes('PIT37');
  const preferredForm = forms.includes('PIT36') && !forms.includes('PIT37') ? 'PIT36' : forms.includes('PIT37') && !forms.includes('PIT36') ? 'PIT37' : undefined;
  const tax = trpc.taxFunding.taxReport.useQuery({ year }, { enabled: section === 'OVERVIEW' && hasScale });
  const utils = trpc.useContext();
  const refresh = async () => { await Promise.all([utils.taxFunding.overview.invalidate(), utils.taxFunding.taxReport.invalidate(), utils.taxFunding.advancedContext.invalidate(), utils.taxFunding.journey.invalidate(), utils.banking.listAccounts.invalidate(), utils.banking.listAccountOwners.invalidate()]); };
  const saveJourney = trpc.taxFunding.updateJourney.useMutation();
  const updateJourney = async (value: Omit<JourneyUpdate, 'year'>): Promise<boolean> => { try { await saveJourney.mutateAsync({ year, ...value }); await utils.taxFunding.journey.invalidate({ year }); return true; } catch { return false; } };
  const setSection = (next: Section) => { setTaxFocus(null); selectSection(next); if (next !== 'OVERVIEW') void updateJourney({ visit: next }); };
  const [personDraft, setPersonDraft] = useState<TaxPersonInput | null>(null);
  const [accountDraft, setAccountDraft] = useState<AccountTaxInput | null>(null);
  const [incomeDraft, setIncomeDraft] = useState<TaxIncomeInput | null>(null);
  const [removePersonId, setRemovePersonId] = useState<string | null>(null);
  const [removeIncomeId, setRemoveIncomeId] = useState<string | null>(null);
  const deletePerson = trpc.taxFunding.deletePerson.useMutation({ onSuccess: async () => { setRemovePersonId(null); await refresh(); } });
  const deleteIncome = trpc.taxFunding.deleteIncome.useMutation({ onSuccess: async () => { setRemoveIncomeId(null); await refresh(); } });
  const data = query.data;
  const steps = journey.data?.activeSteps ?? allSteps;
  const relevantIssues = data?.issues.filter(issue => steps.includes(issue.section as JourneyStep)) ?? [];
  const nextStep = steps.find(step => journey.data?.statuses[step] !== 'Uzupełniono');
  const stepIndex = steps.indexOf(section as Exclude<Section, 'OVERVIEW'>);
  const safeIssuesPage = Math.min(issuesPage, Math.max(0, Math.ceil(relevantIssues.length / 10) - 1));
  return <Box data-tax-workspace sx={{ minWidth: 0, '& .MuiCard-root': { boxShadow: 'none', borderRadius: '12px', backgroundImage: 'none' }, '& .MuiCardHeader-root': { p: 2.5, pb: 1.5, alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }, '& .MuiCardHeader-content': { minWidth: 0, flexBasis: '240px' }, '& .MuiCardHeader-title': { fontSize: '1rem', lineHeight: 1.5, fontWeight: 650 }, '& .MuiCardHeader-subheader': { fontSize: '.8125rem', lineHeight: 1.6, mt: .5, maxWidth: '85ch' }, '& .MuiCardHeader-action': { m: 0 }, '& .MuiCardContent-root': { p: 2.5, '&:last-child': { pb: 2.5 } }, '& .MuiAlert-root': { borderRadius: 2, alignItems: 'flex-start' }, '& .MuiTableCell-root': { whiteSpace: 'normal', overflowWrap: 'anywhere' }, '& .MuiTypography-h6': { fontWeight: 500 }, '& .MuiButton-root': { boxShadow: 'none', whiteSpace: 'normal', lineHeight: 1.4 }, '& .MuiAccordion-root': { boxShadow: 'none', backgroundImage: 'none' } }}><Stack spacing={2.5}>
    <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
      <TextField select label="Rok podatkowy" value={year} onChange={e => { setYear(Number(e.target.value)); selectSection('OVERVIEW'); }} size="small" sx={{ minWidth: 155 }} helperText={hasTaxRules(year) ? undefined : `Reguły kalkulatora są za ${taxRuleYearsText}`}>
        {recentTaxYears(new Date().getFullYear()).map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
      </TextField>
      <Typography variant="body2" color="text.secondary">PIT-36 · PIT-37 · PIT-38 <Box component="span" sx={{ mx: 1 }}>·</Box> Szacunek na podstawie Twoich danych</Typography>
      {query.isFetching && <Stack direction="row" spacing={1} alignItems="center"><CircularProgress size={16} /><Typography variant="caption">Wczytywanie danych…</Typography></Stack>}
    </Stack>
    <Card variant="outlined"><CardContent><Typography variant="subtitle1" fontWeight={500}>Jakie rozliczenie przygotowujesz?</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>Wybierz formularze dla tego roku. Możesz przygotować np. PIT-37 i osobno PIT-38. Wybór dopasowuje kroki, nie usuwa wpisanych danych.</Typography><Stack direction={{ xs: 'column', sm: 'row' }} useFlexGap flexWrap="wrap" gap={1} sx={{ mt: 1.5 }}>{([['PIT37', 'PIT-37', 'Praca i inne dochody rozliczane przez płatnika'], ['PIT36', 'PIT-36', 'Dochody według skali, m.in. bez płatnika'], ['PIT38', 'PIT-38', 'Sprzedaż akcji i ETF — osobne rozliczenie']] as const).map(([id, label, description]) => <FormControlLabel key={id} sx={{ m: 0, p: 1, pr: 2, border: '1px solid', borderColor: forms.includes(id) ? 'primary.main' : 'divider', borderRadius: 2, flex: '1 1 200px', minWidth: 0, alignItems: 'flex-start' }} control={<Checkbox disabled={saveJourney.isLoading || journey.isLoading || (forms.length === 1 && forms.includes(id))} checked={forms.includes(id)} onChange={async e => { const next: JourneyForm[] = e.target.checked ? [...forms, id] : forms.filter(f => f !== id); if (await updateJourney({ forms: next })) selectSection('OVERVIEW'); }} />} label={<Box><Typography variant="body2" fontWeight={500}>{label}</Typography><Typography variant="caption" color="text.secondary">{description}</Typography></Box>} />)}</Stack><Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Wybór formularza nie poszerza zakresu kalkulatora. Działalność, zagranica i inne nieobsługiwane przypadki nadal wymagają odrębnej weryfikacji.</Typography></CardContent></Card>
    {(query.isError || journey.isError || saveJourney.isError) && <Alert severity="error">{query.error?.message ?? journey.error?.message ?? saveJourney.error?.message}</Alert>}
    {!forms.length && !journey.isLoading && <Typography variant="body2" color="text.secondary">Zaznacz formularz powyżej, aby rozpocząć. Dotychczasowe dane pozostają zapisane.</Typography>}
    {!!forms.length && <>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: '208px minmax(0,1fr)' }, gap: 3, alignItems: 'start' }}>
    <Box component="nav" aria-label="Kroki rozliczenia" sx={{ position: { lg: 'sticky' }, top: 16, minWidth: 0, '& .MuiButton-root': { borderLeft: '3px solid transparent' }, '& .MuiButton-root[aria-current="step"]': { color: 'text.primary', bgcolor: 'action.selected', borderLeftColor: 'primary.main' } }}>
      <TextField select disabled={saveJourney.isLoading} label="Przejdź do kroku" value={section} onChange={e => setSection(e.target.value as Section)} SelectProps={{ native: true }} inputProps={{ 'data-tax-navigation': true }} size="small" fullWidth sx={{ display: { xs: 'block', lg: 'none' } }}><option value="OVERVIEW">Podsumowanie i plan pracy</option>{allSteps.map(key => <option key={key} value={key}>{steps.includes(key) ? `${steps.indexOf(key) + 1}.` : 'Dodatkowo:'} {labels[key]}</option>)}</TextField>
      <Stack spacing={.5} sx={{ display: { xs: 'none', lg: 'flex' } }}>
        {(['OVERVIEW', ...steps] as Section[]).map(key => { const active = key === section, number = steps.indexOf(key as JourneyStep), complete = key !== 'OVERVIEW' && journey.data?.statuses[key] === 'Uzupełniono'; return <Button key={key} disabled={saveJourney.isLoading} aria-current={active ? 'step' : undefined} onClick={() => setSection(key)} sx={{ minHeight: 44, px: 1.5, py: 1, justifyContent: 'flex-start', gap: 1.5, textAlign: 'left', color: active ? 'primary.main' : 'text.secondary', bgcolor: active ? 'action.selected' : 'transparent', borderRadius: 2, fontWeight: active ? 500 : 400 }}><Box component="span" sx={{ width: 24, height: 24, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 12, border: '1px solid', borderColor: active ? 'primary.main' : 'divider', borderRadius: '6px' }}>{complete ? <CheckIcon sx={{ fontSize: 16 }} /> : key === 'OVERVIEW' ? '—' : number >= 0 ? number + 1 : '+'}</Box><Box component="span">{labels[key]}</Box></Button>; })}
        {allSteps.some(key => !steps.includes(key)) && <TaxDisclosure title="Inne narzędzia"><Stack spacing={.5}>{allSteps.filter(key => !steps.includes(key)).map(key => <Button key={key} size="small" onClick={() => setSection(key)}>{labels[key]}</Button>)}</Stack></TaxDisclosure>}
        <Typography variant="caption" color="text.secondary" sx={{ pt: 2, px: 1.5 }}>{steps.filter(key => journey.data?.statuses[key] === 'Uzupełniono').length} z {steps.length} kroków sprawdzonych</Typography>
      </Stack>
    </Box>
    <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <Box sx={{ pb: .5 }}><Typography variant="caption" color="text.secondary">{section === 'OVERVIEW' ? 'Twoje rozliczenie' : stepIndex < 0 ? 'Narzędzie dodatkowe' : `Krok ${stepIndex + 1} z ${steps.length}`}</Typography><Typography component="h2" sx={{ fontSize: { xs: 22, md: 26 }, fontWeight: 500, lineHeight: 1.3, mt: .5 }}>{section === 'OVERVIEW' ? 'Od dokumentów do rozliczenia' : guide[section].title}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: '85ch' }}>{section === 'OVERVIEW' ? 'Uzupełnij dane krok po kroku. Tutaj sprawdzisz postęp i szacowany wynik PIT.' : guide[section].task}</Typography></Box>
    {section !== 'OVERVIEW' && <TaxDisclosure title="Skąd wziąć dane i co otrzymam?"><Stack spacing={2}><Box><Typography variant="body2" fontWeight={500}>Przygotuj</Typography><Typography variant="body2" color="text.secondary">{guide[section].source}</Typography></Box><Box><Typography variant="body2" fontWeight={500}>Wynik tego kroku</Typography><Typography variant="body2" color="text.secondary">{guide[section].result}</Typography></Box></Stack></TaxDisclosure>}
    {query.isError && <Alert severity="error" action={<Button onClick={() => void query.refetch()}>Spróbuj ponownie</Button>}>{query.error.message}</Alert>}
    {!data && query.isLoading && <Typography>Przygotowuję moduł…</Typography>}
    {(journey.isError || saveJourney.isError) && <Alert severity="error">{journey.error?.message ?? saveJourney.error?.message}</Alert>}
    {section === 'OVERVIEW' && data && journey.data && <JourneyTools key={`goals-${year}`} area="goals" data={data} journey={journey.data} section={section} busy={saveJourney.isLoading} onSave={updateJourney} onGo={step => setSection(step)} onIncome={() => undefined} />}
    {data && <>
      {section === 'TAX' && <TaxCalculatorPanel key={`${year}-${taxFocus?.request ?? ''}`} year={year} focusPersonId={taxFocus?.id} preferredForm={preferredForm} />}
      {section === 'SCENARIOS' && <FundingScenariosPanel key={year} year={year} />}
      {section === 'ADVANCED' && <AdvancedTaxPanel key={year} year={year} />}
      {section === 'OVERVIEW' && <>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' }, gap: 2, py: 1 }}>
          {[['Osoby w gospodarstwie', `${data.people.length}`], ...(steps.includes('INCOMES') ? [['Wpisy przychodów', String(data.incomes.length)]] : []), ...(steps.includes('ACCOUNTS') ? [['Rachunki z właścicielem', `${data.accounts.filter(a => a.ownerId).length} / ${data.accounts.length}`]] : [])].map(([title, value]) => <Box key={title} sx={{ borderBottom: '1px solid', borderColor: 'divider', pb: 2 }}><Typography variant="body2" color="text.secondary">{title}</Typography><Typography sx={{ fontSize: 24, lineHeight: 1.5, fontWeight: 500, fontVariantNumeric: 'tabular-nums', mt: .5 }}>{value}</Typography></Box>)}
        </Box>
        <Card variant="outlined"><CardContent><Stack direction={{ xs: 'column', sm: 'row' }} gap={2} alignItems={{ sm: 'center' }} justifyContent="space-between"><Box><Typography variant="caption" color="text.secondary">{nextStep ? `Następny krok · ${steps.indexOf(nextStep) + 1} z ${steps.length}` : 'Wybrane kroki sprawdzone'}</Typography><Typography sx={{ fontSize: 18, fontWeight: 500, mt: .5 }}>{nextStep ? guide[nextStep].title : 'Sprawdź podsumowanie rozliczenia'}</Typography><Typography variant="body2" color="text.secondary" mt={.5}>Postęp oznacza przegląd danych, nie zatwierdzenie podatku</Typography></Box><Button variant="contained" sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }} onClick={() => setSection(nextStep ?? 'TAX')}>{nextStep ? 'Kontynuuj' : 'Sprawdź wynik'}</Button></Stack></CardContent></Card>
        {hasScale && <Card variant="outlined"><CardHeader title={`Podsumowanie — ${year}`} subheader="Wyniki tylko dla wpisanych danych. Kwoty nie są saldem kont ani gotowym zeznaniem." /><CardContent><Stack spacing={2}>
          {journey.data && <Typography variant="body2">Podstawa wyniku: {journey.data.documentCount} wpisów z dokumentów, {journey.data.manualCount} wpisów ręcznych, {journey.data.forecastCount} prognoz. Wpis „z dokumentu” jest Twoim oznaczeniem — aplikacja nie odczytuje i nie weryfikuje dokumentu.</Typography>}
          {tax.isLoading && <Typography>Wczytuję szacunek podatku…</Typography>}
          {tax.isError && <Alert severity="error">{tax.error.message}</Alert>}
          {!tax.data?.people.length && <Typography>Nie ma jeszcze dorosłych osób do obliczeń. Zacznij od kroku 1.</Typography>}
          {tax.data?.people.map(person => <Box key={person.personId}><Typography fontWeight={500}>{person.name} · {person.form}</Typography><Typography variant="body2">{person.taxMinor === null ? `Brak wyniku: ${person.errors[0] ?? 'uzupełnij dane roczne'}` : `Podatek: ${money(person.taxMinor)} · ${BigInt(person.refundMinor ?? '0') >= 0n ? 'Przewidywany zwrot' : 'Przewidywana dopłata'}: ${money(String(BigInt(person.refundMinor ?? '0') < 0n ? -BigInt(person.refundMinor!) : BigInt(person.refundMinor ?? '0')))}${BigInt(person.childCreditMinor) > 0n ? ` · w tym ulga na dzieci ${money(person.childCreditMinor)}` : ''}`}</Typography></Box>)}
          {tax.data?.joint.taxMinor != null && <Typography variant="body2">Wspólny PIT wskazanej pary: {money(tax.data.joint.taxMinor)}. {BigInt(tax.data.joint.benefitMinor ?? '0') >= 0n ? 'Jest niższy od sumy jej rozliczeń indywidualnych o' : 'Jest wyższy od sumy jej rozliczeń indywidualnych o'} {money(String(BigInt(tax.data.joint.benefitMinor ?? '0') < 0n ? -BigInt(tax.data.joint.benefitMinor!) : BigInt(tax.data.joint.benefitMinor ?? '0')))} — wyłącznie przy spełnieniu potwierdzonych warunków.</Typography>}
          {tax.data?.joint.requested && tax.data.joint.taxMinor == null && <Alert severity="warning">Nie można jeszcze porównać wspólnego PIT: {tax.data.joint.errors[0]}</Alert>}
          <Typography variant="body2">Do sprawdzenia: {journey.data?.checks.filter(c => c.code !== 'FORECAST').length ?? 0} wskazówek spójności. Prognozy i nieobsługiwane przypadki pozostają ograniczeniami, nawet gdy nie ma różnic w sumach.</Typography>
          <Typography variant="body2" color="text.secondary">PIT-38 sprawdzisz osobno w kroku 5. Nie łączymy go z PIT według skali. Wynik zawiera ulgę na dzieci. {CHILD_RELIEF_NOT_COUNTED} Innych przypadków spoza zakresu też nie uwzględniamy.</Typography>
          <Button sx={{ alignSelf: 'flex-start' }} onClick={() => setSection('TAX')}>Sprawdź wynik i brakujące warunki</Button>
        </Stack></CardContent></Card>}
        {forms.includes('PIT38') && <Card variant="outlined"><CardHeader title={`PIT-38 — ${year}`} subheader="Wynik inwestycji jest liczony osobno od podatku według skali, na podstawie historii operacji i potwierdzonych kosztów." /><CardContent><Button variant="outlined" onClick={() => setSection('ADVANCED')}>Sprawdź PIT-38 i historię inwestycji</Button></CardContent></Card>}
        <TaxDisclosure title="Do uzupełnienia" count={relevantIssues.length} description="Kompletność danych nie oznacza potwierdzenia uprawnień podatkowych.">
          {relevantIssues.length ? <Stack spacing={1}>{relevantIssues.slice(safeIssuesPage * 10, (safeIssuesPage + 1) * 10).map((issue, index) => <Stack key={`${issue.code}-${index}`} direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }}><Typography variant="body2" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{issue.message}</Typography><Button size="small" sx={{ flexShrink: 0 }} onClick={() => setSection(issue.section)}>Przejdź</Button></Stack>)}{relevantIssues.length > 10 && <TablePagination component="div" count={relevantIssues.length} page={safeIssuesPage} onPageChange={(_, value) => setIssuesPage(value)} rowsPerPage={10} rowsPerPageOptions={[]} labelDisplayedRows={({ from, to, count }) => `${from}–${to} z ${count}`} />}</Stack> : <Typography variant="body2">Podstawowe pola wybranej ścieżki są uzupełnione. Sprawdź dokumenty i warunki przed użyciem wyniku.</Typography>}
        </TaxDisclosure>
      </>}
      {section === 'HOUSEHOLD' && <>
        <Card variant="outlined"><CardHeader title="Osoby w gospodarstwie" subheader="Jedna osoba, para, dzieci, inni domownicy — dodaj tyle osób, ile potrzebujesz. Nie są to oddzielne profile aplikacji." action={<Button disabled={data.people.length >= 100} onClick={() => setPersonDraft({ name: '', birthDate: null, taxResidence: 'UNKNOWN', role: 'ADULT' })}>Dodaj osobę</Button>} /><CardContent>
          {!data.people.length && <Alert severity="info">Dodaj pierwszą osobę. Nie tworzymy podatników automatycznie.</Alert>}
          <Stack spacing={2}>{data.people.map(person => <Stack key={person.id} direction="row" useFlexGap flexWrap="wrap" spacing={1} alignItems="center"><Box sx={{ flex: '1 1 180px', overflowWrap: 'anywhere' }}><Typography>{person.name}</Typography><Typography variant="caption" color="text.secondary">{person.role === 'CHILD' ? 'Dziecko / osoba na utrzymaniu' : person.role === 'OTHER' ? 'Inna osoba — własne rozliczenie' : 'Osoba dorosła'}</Typography></Box><Chip size="small" label={person.taxResidence === 'PL' ? 'Rezydent Polski' : person.taxResidence === 'OTHER' ? 'Inna rezydencja' : 'Rezydencja do ustalenia'} /><Button size="small" onClick={() => setPersonDraft({ ...person, taxResidence: person.taxResidence as TaxPersonInput['taxResidence'] })}>Edytuj</Button><Button size="small" color="error" onClick={() => { deletePerson.reset(); setRemovePersonId(person.id); }}>Usuń</Button></Stack>)}</Stack>
        </CardContent></Card>
        <HouseholdForm key={JSON.stringify(data.household)} current={data.household} people={data.people} onSaved={refresh} />
      </>}
      {section === 'ACCOUNTS' && <Accounts data={data} onEdit={setAccountDraft} />}
      {section === 'INCOMES' && <Incomes data={data} onEdit={setIncomeDraft} onDelete={id => { deleteIncome.reset(); setRemoveIncomeId(id); }} />}
      {section !== 'OVERVIEW' && <Card variant="outlined"><CardContent><Stack direction="row" justifyContent="space-between" alignItems="center" gap={2} useFlexGap flexWrap="wrap"><Button variant="outlined" startIcon={<ArrowBackRoundedIcon />} disabled={saveJourney.isLoading} onClick={() => setSection(stepIndex > 0 ? steps[stepIndex - 1]! : 'OVERVIEW')}>{stepIndex > 0 ? 'Poprzedni krok' : 'Podsumowanie i plan pracy'}</Button><Button disabled={saveJourney.isLoading} variant="contained" endIcon={<ArrowForwardRoundedIcon />} onClick={() => setSection(stepIndex < 0 ? 'OVERVIEW' : steps[stepIndex + 1] ?? 'OVERVIEW')}>{stepIndex < 0 || stepIndex === steps.length - 1 ? 'Przejdź do podsumowania' : 'Następny krok'}</Button></Stack><Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25 }}>Przejście dalej nie zapisuje formularzy i nie potwierdza kompletności danych. Użyj przycisku zapisu przy edytowanych danych.</Typography></CardContent></Card>}
    </>}
    {data && journey.data && <JourneyTools key={`support-${year}-${section}`} area="support" data={data} journey={journey.data} section={section} busy={saveJourney.isLoading} onSave={updateJourney} onGo={(step, personId) => { setSection(step); if (step === 'TAX' && personId) setTaxFocus({ id: personId, request: Date.now() }); }} onIncome={id => { const row = data.incomes.find(r => r.id === id); if (row) { setSection('INCOMES'); setIncomeDraft({ ...row, sourceType: row.sourceType as TaxIncomeInput['sourceType'], evidence: row.evidence as TaxIncomeInput['evidence'] }); } }} />}
    {personDraft && <PersonForm draft={personDraft} onClose={() => setPersonDraft(null)} onSaved={refresh} />}
    {accountDraft && data && <AccountForm draft={accountDraft} data={data} onClose={() => setAccountDraft(null)} onSaved={refresh} />}
    {incomeDraft && data && <IncomeForm draft={incomeDraft} people={data.people} onClose={() => setIncomeDraft(null)} onSaved={refresh} />}
    <Dialog open={!!removePersonId} onClose={() => { if (!deletePerson.isLoading) setRemovePersonId(null); }}><DialogTitle>Usunąć osobę?</DialogTitle><DialogContent><Typography>Rachunki i ich transakcje pozostaną bez zmian. Zostanie usunięte przypisanie właściciela. Osoby z zapisanymi przychodami nie można usunąć bez wcześniejszego usunięcia tych wpisów.</Typography>{deletePerson.isError && <Alert severity="error">{deletePerson.error.message}</Alert>}</DialogContent><DialogActions><Button disabled={deletePerson.isLoading} onClick={() => setRemovePersonId(null)}>Anuluj</Button><Button color="error" disabled={deletePerson.isLoading} onClick={() => removePersonId && deletePerson.mutate({ id: removePersonId, confirmation: 'Usuń osobę' })}>Usuń osobę</Button></DialogActions></Dialog>
    <Dialog open={!!removeIncomeId} onClose={() => { if (!deleteIncome.isLoading) setRemoveIncomeId(null); }}><DialogTitle>Usunąć wpis przychodu?</DialogTitle><DialogContent>Usunięty zostanie tylko wpis modułu podatkowego. Historia bankowa pozostanie bez zmian.{deleteIncome.isError && <Alert severity="error">{deleteIncome.error.message}</Alert>}</DialogContent><DialogActions><Button disabled={deleteIncome.isLoading} onClick={() => setRemoveIncomeId(null)}>Anuluj</Button><Button color="error" disabled={deleteIncome.isLoading} onClick={() => removeIncomeId && deleteIncome.mutate({ id: removeIncomeId })}>Usuń wpis</Button></DialogActions></Dialog>
    </Stack></Box></>}
  </Stack></Box>;
}

function HouseholdForm({ current, people, onSaved }: { current: HouseholdInput | null; people: Overview['people']; onSaved: () => Promise<void> }) {
  const legacyPair = current?.marriageDate && people.filter(p => p.role !== 'CHILD').length === 2 ? people.filter(p => p.role !== 'CHILD').map(p => p.id) : [];
  const [draft, setDraft] = useState<HouseholdInput>({ marriageDate: null, communityFrom: null, communityTo: null, ...current, jointMode: current?.jointMode ?? (legacyPair.length ? 'COUPLE' : 'INDIVIDUAL'), jointPersonIds: current?.jointPersonIds ?? legacyPair });
  const [error, setError] = useState('');
  const save = trpc.taxFunding.saveHousehold.useMutation({ onSuccess: onSaved });
  return <Card variant="outlined"><CardHeader title="Jak chcesz porównać rozliczenie?" subheader="Gospodarstwo nie musi być małżeństwem. Do indywidualnego PIT wystarczy jedna osoba." /><CardContent><Stack spacing={2}>
    <TextField select label="Sposób porównania" value={draft.jointMode} onChange={e => setDraft({ ...draft, jointMode: e.target.value as 'INDIVIDUAL' | 'COUPLE', jointPersonIds: e.target.value === 'INDIVIDUAL' ? [] : draft.jointPersonIds })}><MenuItem value="INDIVIDUAL">Rozliczenia indywidualne</MenuItem><MenuItem value="COUPLE">Porównaj też wspólny PIT wskazanej pary</MenuItem></TextField>
    {draft.jointMode === 'COUPLE' && <><Box sx={fields}>{[0, 1].map(i => <TextField key={i} select label={`Osoba do wspólnego PIT ${i + 1}`} value={draft.jointPersonIds?.[i] ?? ''} onChange={e => { const ids = [...(draft.jointPersonIds ?? ['', ''])]; ids[i] = e.target.value; setDraft({ ...draft, jointPersonIds: ids }); }}><MenuItem value="">Wybierz osobę</MenuItem>{people.filter(p => p.role !== 'CHILD').map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>)}</Box><Box sx={fields}>{([['marriageDate', 'Data zawarcia małżeństwa'], ['communityFrom', 'Początek wspólności majątkowej'], ['communityTo', 'Koniec wspólności — jeśli nastąpił']] as const).map(([key, label]) => <TextField key={key} type="date" label={label} {...dateProps} value={draft[key] ?? ''} onChange={e => setDraft({ ...draft, [key]: e.target.value || null })} />)}</Box><Typography variant="body2">Wybranie pary nie potwierdza prawa do wspólnego PIT. Warunki i zakres potwierdzisz osobno w kroku 4.</Typography></>}
    {(error || save.isError) && <Alert severity="error">{error || save.error?.message}</Alert>}
    <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={save.isLoading} onClick={() => { const parsed = householdInput.safeParse(draft); setError(parsed.success ? '' : parsed.error.issues[0]!.message); if (parsed.success) save.mutate(parsed.data); }}>Zapisz dane gospodarstwa</Button>
  </Stack></CardContent></Card>;
}

function PersonForm({ draft: initial, onClose, onSaved }: { draft: TaxPersonInput; onClose: () => void; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState(initial), [error, setError] = useState('');
  const save = trpc.taxFunding.savePerson.useMutation({ onSuccess: async () => { await onSaved(); onClose(); } });
  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="sm"><DialogTitle>{draft.id ? 'Edytuj osobę' : 'Dodaj osobę'}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <TextField autoFocus label="Imię lub nazwa osoby" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
    <TextField select label="Rola w gospodarstwie" value={draft.role ?? 'ADULT'} onChange={e => setDraft({ ...draft, role: e.target.value as TaxPersonInput['role'] })}><MenuItem value="ADULT">Osoba dorosła — własne rozliczenie</MenuItem><MenuItem value="CHILD">Dziecko / osoba na utrzymaniu</MenuItem><MenuItem value="OTHER">Inna osoba — własne rozliczenie</MenuItem></TextField>
    {draft.role === 'CHILD' && <Alert severity="info">Każdą osobę w tej roli liczymy jako dziecko do ulgi, więc zmniejszy podatek rodziców. {CHILD_RELIEF_ASSUMED} {CHILD_RELIEF_NOT_COUNTED}</Alert>}
    <TextField label="Data urodzenia" type="date" {...dateProps} value={draft.birthDate ?? ''} onChange={e => setDraft({ ...draft, birthDate: e.target.value || null })} helperText="Nie potrzebujemy numeru PESEL." />
    <TextField select label="Rezydencja podatkowa" value={draft.taxResidence} onChange={e => setDraft({ ...draft, taxResidence: e.target.value as TaxPersonInput['taxResidence'] })}>{[['UNKNOWN', 'Do ustalenia'], ['PL', 'Polska'], ['OTHER', 'Inny kraj — wymaga weryfikacji']].map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
    {(error || save.isError) && <Alert severity="error">{error || save.error?.message}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={save.isLoading} onClick={() => { const parsed = personInput.safeParse(draft); setError(parsed.success ? '' : parsed.error.issues[0]!.message); if (parsed.success) save.mutate(parsed.data); }}>Zapisz osobę</Button></DialogActions></Dialog>;
}

export function Accounts({ data, onEdit }: { data: Overview; onEdit: (value: AccountTaxInput) => void }) {
  const [search, setSearch] = useState(''), [page, setPage] = useState(0), [size, setSize] = useState(10);
  const rows = data.accounts.filter(a => a.name.toLocaleLowerCase('pl').includes(search.toLocaleLowerCase('pl')));
  const safePage = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1));
  return <Card variant="outlined"><CardHeader title="Rachunki i właściciele" subheader="Lista pochodzi z istniejących kont. Zapisujesz tu wyłącznie przypisanie podatnika i rodzaj rachunku." /><CardContent><Stack spacing={2}>
    <TextField label="Szukaj rachunku" size="small" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
    {!rows.length ? <Alert severity="info">Brak pasujących rachunków. Konta dodajesz w Ustawieniach → Konta.</Alert> : <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ minWidth: 650 }}><TableHead><TableRow>{['Rachunek', 'Właściciel', 'Rodzaj podatkowy', 'Waluta', 'Akcje'].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{rows.slice(safePage * size, (safePage + 1) * size).map(account => <TableRow key={account.id}><TableCell sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{account.name}{!account.isActive && <Typography variant="caption" display="block">Konto nieaktywne</Typography>}</TableCell><TableCell>{data.people.find(p => p.id === account.ownerId)?.name ?? 'Nie przypisano'}</TableCell><TableCell>{treatmentLabels[account.taxTreatment] ?? 'Do weryfikacji'}{account.taxTreatment === 'UNKNOWN' && account.suggestedTreatment && <Typography variant="caption" display="block">Typ w portfelu: {account.suggestedTreatment}</Typography>}</TableCell><TableCell>{account.currency}</TableCell><TableCell><Button size="small" onClick={() => onEdit({ accountId: account.id, ownerId: account.ownerId, taxTreatment: account.taxTreatment as AccountTaxInput['taxTreatment'], openingDate: account.openingDate })}>Edytuj</Button></TableCell></TableRow>)}</TableBody></Table></Box>}
    <TablePagination component="div" count={rows.length} page={safePage} onPageChange={(_, value) => setPage(value)} rowsPerPage={size} onRowsPerPageChange={e => { setSize(Number(e.target.value)); setPage(0); }} rowsPerPageOptions={[10, 25, 50, 100]} labelRowsPerPage="Wierszy:" labelDisplayedRows={({ from, to, count }) => `${from}–${to} z ${count}`} />
  </Stack></CardContent></Card>;
}

export function AccountForm({ draft: initial, data, onClose, onSaved }: { draft: AccountTaxInput; data: Overview; onClose: () => void; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState(initial), [error, setError] = useState('');
  const save = trpc.taxFunding.saveAccount.useMutation({ onSuccess: async () => { await onSaved(); onClose(); } });
  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="sm"><DialogTitle>{data.accounts.find(a => a.id === draft.accountId)?.name}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <TextField select label="Właściciel rachunku" value={draft.ownerId ?? ''} onChange={e => setDraft({ ...draft, ownerId: e.target.value || null })}><MenuItem value="">Nie ustalono</MenuItem>{data.people.map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
    <TextField select label="Rodzaj rachunku do celów podatkowych" value={draft.taxTreatment} onChange={e => setDraft({ ...draft, taxTreatment: e.target.value as AccountTaxInput['taxTreatment'] })}>{Object.entries(treatmentLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
    <TextField type="date" label="Data otwarcia rachunku — jeśli znana" {...dateProps} value={draft.openingDate ?? ''} onChange={e => setDraft({ ...draft, openingDate: e.target.value || null })} />
    {['IKE', 'IKZE'].includes(draft.taxTreatment) && <Alert severity="warning">Oznaczenie rachunku nie potwierdza historii wpłat, transferów ani zwrotów. Na tej podstawie nie obliczamy podatku.</Alert>}
    {(error || save.isError) && <Alert severity="error">{error || save.error?.message}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={save.isLoading} onClick={() => { const parsed = accountTaxInput.safeParse(draft); setError(parsed.success ? '' : parsed.error.issues[0]!.message); if (parsed.success) save.mutate(parsed.data); }}>Zapisz przypisanie</Button></DialogActions></Dialog>;
}

function Incomes({ data, onEdit, onDelete }: { data: Overview; onEdit: (value: TaxIncomeInput) => void; onDelete: (id: string) => void }) {
  const [page, setPage] = useState(0), [size, setSize] = useState(10);
  const safePage = Math.min(page, Math.max(0, Math.ceil(data.incomes.length / size) - 1));
  return <Card variant="outlined"><CardHeader title={`Przychody osób — ${data.year}`} subheader="Kwoty z dokumentów płacowych lub własne prognozy, nie wpływy netto na konto. Nie dodawaj tu sprzedaży akcji ani przelewów z IKE." action={<Button disabled={!data.people.length} onClick={() => onEdit({ personId: data.people[0]!.id, taxYear: data.year, sourceType: 'EMPLOYMENT', receivedOn: '', revenueMinor: '0', costsMinor: '0', socialMinor: '0', advancesMinor: '0', evidence: 'MANUAL', note: null })}>Dodaj przychód</Button>} /><CardContent><Stack spacing={2}>
    {!data.incomes.length && <Alert severity="info">Brak wpisów za ten rok. Dodaj osobę w zakładce Gospodarstwo, a potem przychód. Brak danych nie oznacza zerowego dochodu.</Alert>}
    {!!data.incomes.length && <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ minWidth: 780 }}><TableHead><TableRow>{['Osoba i źródło', 'Otrzymano', 'Przychód', 'Koszty', 'Składki społeczne', 'Zaliczki PIT', 'Dane', 'Akcje'].map(label => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{data.incomes.slice(safePage * size, (safePage + 1) * size).map(row => <TableRow key={row.id}><TableCell sx={{ whiteSpace: 'normal' }}>{data.people.find(p => p.id === row.personId)?.name}<Typography variant="caption" display="block">{sourceLabels[row.sourceType]}</Typography></TableCell><TableCell>{row.receivedOn}</TableCell>{[row.revenueMinor, row.costsMinor, row.socialMinor, row.advancesMinor].map((amount, index) => <TableCell key={index} align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{money(amount)}</TableCell>)}<TableCell>{evidenceLabels[row.evidence]}</TableCell><TableCell><Stack direction="row" spacing={.5}><Button size="small" onClick={() => onEdit({ ...row, sourceType: row.sourceType as TaxIncomeInput['sourceType'], evidence: row.evidence as TaxIncomeInput['evidence'] })}>Edytuj</Button><Button size="small" color="error" onClick={() => onDelete(row.id)}>Usuń</Button></Stack></TableCell></TableRow>)}</TableBody></Table></Box>}
    <TablePagination component="div" count={data.incomes.length} page={safePage} onPageChange={(_, value) => setPage(value)} rowsPerPage={size} onRowsPerPageChange={e => { setSize(Number(e.target.value)); setPage(0); }} rowsPerPageOptions={[10, 25, 50, 100]} labelRowsPerPage="Wierszy:" labelDisplayedRows={({ from, to, count }) => `${from}–${to} z ${count}`} />
  </Stack></CardContent></Card>;
}

export function IncomeForm({ draft: initial, people, onClose, onSaved }: { draft: TaxIncomeInput; people: Overview['people']; onClose: () => void; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState(initial), [error, setError] = useState('');
  const [amounts, setAmounts] = useState({ revenueMinor: initial.id ? toInput(initial.revenueMinor) : '', costsMinor: initial.id ? toInput(initial.costsMinor) : '', socialMinor: initial.id ? toInput(initial.socialMinor) : '', advancesMinor: initial.id ? toInput(initial.advancesMinor) : '' });
  const save = trpc.taxFunding.saveIncome.useMutation({ onSuccess: async () => { await onSaved(); onClose(); } });
  const submit = () => {
    try {
      const parsed = incomeInput.safeParse({ ...draft, ...Object.fromEntries(Object.entries(amounts).map(([key, value]) => [key, toMinor(value)])) });
      if (!parsed.success) throw new Error(parsed.error.issues[0]!.message);
      setError(''); save.mutate(parsed.data);
    } catch (e) { setError(e instanceof Error ? e.message : 'Sprawdź kwoty.'); }
  };
  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="md"><DialogTitle>{initial.id ? 'Edytuj przychód' : 'Dodaj przychód'} — {draft.taxYear}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <Alert severity="info">Jeden wpis to jedna wypłata lub prognoza. Nie dodawaj rocznego podsumowania obok miesięcznych wypłat, bo podwoisz przychód. Wszystkie kwoty są w PLN.</Alert>
    <Box sx={fields}>
      <TextField select label="Osoba" value={draft.personId} onChange={e => setDraft({ ...draft, personId: e.target.value })}>{people.map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
      <TextField select label="Źródło przychodu" value={draft.sourceType} onChange={e => setDraft({ ...draft, sourceType: e.target.value as TaxIncomeInput['sourceType'] })}>{Object.entries(sourceLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
      <TextField label="Data otrzymania przychodu" type="date" {...dateProps} value={draft.receivedOn} onChange={e => setDraft({ ...draft, receivedOn: e.target.value })} />
      <TextField select label="Pochodzenie danych" value={draft.evidence} onChange={e => setDraft({ ...draft, evidence: e.target.value as TaxIncomeInput['evidence'] })}>{Object.entries(evidenceLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>
      {(Object.entries({ revenueMinor: 'Przychód brutto (PLN)', costsMinor: 'Koszty uzyskania przychodu (PLN)', socialMinor: 'Składki społeczne pracownika (PLN)', advancesMinor: 'Pobrana zaliczka PIT (PLN)' }) as Array<[keyof typeof amounts, string]>).map(([key, label]) => <TextField key={key} label={label} value={amounts[key]} inputProps={{ inputMode: 'decimal' }} onChange={e => setAmounts({ ...amounts, [key]: e.target.value })} />)}
    </Box>
    <Typography variant="caption" color="text.secondary">Wpisz 0 tylko wtedy, gdy potwierdzona kwota wynosi zero. Nie zastępuj zerem brakujących danych. Nie odejmuj składki zdrowotnej jako składki społecznej. Dochód i zwolnienia sprawdzisz w Kalkulatorze PIT po uzupełnieniu ustawień rocznych.</Typography>
    <TextField label="Notatka lub nazwa dokumentu — bez danych wrażliwych" multiline minRows={2} value={draft.note ?? ''} onChange={e => setDraft({ ...draft, note: e.target.value || null })} inputProps={{ maxLength: 500 }} />
    {(error || save.isError) && <Alert severity="error">{error || save.error?.message}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={save.isLoading} onClick={submit}>Zapisz przychód</Button></DialogActions></Dialog>;
}
