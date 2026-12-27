import { useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, Chip, CircularProgress, Dialog, Link, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TablePagination, TextField, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { trpc } from '../../trpc';
import { defaultAccountEvidence, automaticFundingInput, type AccountTaxEvidence, type AdvancedTaxState } from '@shared/taxAdvanced';
import { planningMoney, inputMoney, parsePlanningMoney } from './TaxCalculatorPanel';
import { ReportExportButtons } from '../reports/ReportExportButtons';
import { AmountExplanation } from './AmountExplanation';
import { CapitalBlockers, DividendsSection, PrepareImportedTradesButton, ReimportNotice } from './ImportedTradesTools';
import { SectionTabs } from '../../ui/kit';
import { AccountForm } from './TaxFundingTab';
import { MissingAcquisitions } from './MissingAcquisitions';

type Evidence = AdvancedTaxState['trades'][number];
type Loss = AdvancedTaxState['losses'][number];
const dateProps = { InputLabelProps: { shrink: true } };
const grid = { display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' }, gap: 2 };
function Messages({ values }: { values: string[] }) { const unique = [...new Set(values)]; return unique.length ? <Alert severity="warning"><Box component="ul" sx={{ m: 0, pl: 2 }}>{unique.slice(0, 40).map((s, i) => <li key={i}>{s}</li>)}{unique.length > 40 && <li>Pozostało {unique.length - 40} komunikatów. Uzupełnij potwierdzenia w tabeli transakcji — pokazany limit dotyczy tylko komunikatów, nie zakresu obliczeń.</li>}</Box></Alert> : null; }

export function AdvancedTaxPanel({ year }: { year: number }) {
  const context = trpc.taxFunding.advancedContext.useQuery({ year });
  const [personId, setPerson] = useState(''), [section, setSection] = useState('CAPITAL');
  const person = personId || context.data?.data.people[0]?.id || '';
  const report = trpc.taxFunding.capitalReport.useQuery({ year, personId: person }, { enabled: !!person && section === 'CAPITAL' });
  const sources = trpc.taxFunding.fundingSources.useQuery();
  const utils = trpc.useContext();
  const save = trpc.taxFunding.saveAdvanced.useMutation({ onSuccess: async () => { await utils.taxFunding.advancedContext.invalidate(); await utils.taxFunding.capitalReport.invalidate(); await utils.taxFunding.journey.invalidate(); void utils.taxFunding.accountTaxBreakdown.invalidate(); void utils.taxFunding.taxReport.invalidate(); setAccount(null); setTrade(null); setLoss(null); } });
  const [account, setAccount] = useState<AccountTaxEvidence | null>(null), [trade, setTrade] = useState<string | null>(null), [loss, setLoss] = useState<Loss | null>(null);
  const [page, setPage] = useState(0);
  const [suggest, setSuggest] = useState(false);
  const data = context.data, state = data?.state;
  const rows = data?.trades.filter(t => data.data.accounts.some(a => a.id === t.accountId && a.ownerId === person && a.taxTreatment === 'STANDARD')) ?? [];
  const safePage = Math.min(page, Math.max(0, Math.ceil(rows.length / 25) - 1));
  const patch = (value: Partial<AdvancedTaxState>) => { if (state) { save.reset(); save.mutate({ ...state, ...value }); } };
  const confirmation = state?.capitalConfirmations.find(c => c.personId === person);
  const confirm = (value: { complete?: boolean; noOther?: boolean }) => {
    if (!state || !person) return;
    const next = { personId: person, complete: confirmation?.complete ?? false, noOther: confirmation?.noOther ?? false, ...value };
    patch({ capitalConfirmations: [...state.capitalConfirmations.filter(c => c.personId !== person), ...(next.complete || next.noOther ? [next] : [])] });
  };
  const editAccount = (id: string) => {
    const a = data?.data.accounts.find(a => a.id === id); if (!a) return;
    const e = state?.accounts.find(e => e.accountId === id) ?? defaultAccountEvidence(id);
    const changed = e.ownerId !== a.ownerId || e.taxTreatment !== a.taxTreatment;
    setAccount({ ...e, ownerId: a.ownerId, taxTreatment: a.taxTreatment as AccountTaxEvidence['taxTreatment'],
      ...(changed ? { complete: false, fifoConfirmed: false, noCorporateActions: false, supportedInstruments: false, pensionHistoryConfirmed: false, institutionTermsConfirmed: false, noPpeTransfers: false } : {}) });
  };
  return <Stack spacing={2} sx={{ '& .MuiCardHeader-title': { fontSize: 16, fontWeight: 650 }, '& .MuiCardHeader-subheader': { fontSize: 13 } }}>
    <Alert severity="info">Osobna ewidencja podatkowa, nie wynik z kafla portfela. Nie zmienia transakcji ani sald. Podatki pozostają szacunkiem; przypadki bez potwierdzonych dokumentów są blokowane.</Alert>
    {context.isLoading && <Typography>Wczytywanie ewidencji…</Typography>}
    {(context.isError || save.isError) && <Alert severity="error">{context.error?.message || save.error?.message}</Alert>}
    {data && <>
      <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
        <TextField select label="Osoba rozliczająca inwestycje" value={person} onChange={e => { setPerson(e.target.value); setPage(0); }} sx={{ minWidth: 230 }}><MenuItem value="">Wybierz osobę</MenuItem>{data.data.people.map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
        <SectionTabs label="Sekcje inwestycji" value={section as 'CAPITAL' | 'ASSETS' | 'AUTO'} onChange={(v) => setSection(v)} options={[{ value: 'CAPITAL', label: 'Sprzedaże i PIT-38' }, { value: 'ASSETS', label: 'Wypłata z IKE / IKZE' }, { value: 'AUTO', label: 'Skąd wziąć pieniądze na cel' }]} />
      </Stack>
      {!person && <Alert severity="warning">Dodaj osobę w zakładce Gospodarstwo i przypisz jej rachunki.</Alert>}
      {section === 'CAPITAL' && <>
        {report.data && report.data.report.taxMinor === null && <CapitalBlockers blockers={report.data.blockers} />}
        <Card variant="outlined"><CardHeader title="Zakres PIT-38" /><CardContent><Stack spacing={1}>
          <FormControlLabel control={<Checkbox disabled={save.isLoading || !person} checked={confirmation?.complete ?? false} onChange={e => confirm({ complete: e.target.checked })} />} label="Historia obejmuje wszystkie rachunki i operacje od pierwszego zakupu do końca roku, także wcześniej sprzedane partie. Brak brakujących rachunków tej osoby." />
          <FormControlLabel control={<Checkbox disabled={save.isLoading || !person} checked={confirmation?.noOther ?? false} onChange={e => confirm({ noOther: e.target.checked })} />} label="Szacunek obejmuje sprzedaż akcji i ETF oraz dywidendy z raportów XTB zwykłych rachunków. Fundusze, krypto, instrumenty pochodne i inne przychody kapitałowe sprawdzę osobno." />
          <Typography variant="body2">FIFO jest stosowane osobno dla rachunku i instrumentu, dopiero po potwierdzeniu, że nie można wskazać konkretnych sprzedanych partii. Transfery papierów, splity, spadki, darowizny i braki historii wymagają korekty poza tym modelem.</Typography>
        </Stack></CardContent></Card>
        <Card variant="outlined"><CardHeader title="Potwierdzenia rachunków" /><CardContent><Stack spacing={1}>{data.data.accounts.filter(a => a.ownerId === person && a.taxTreatment === 'STANDARD' && a.type === 'INVESTMENT').map(a => <Stack direction="row" spacing={1} justifyContent="space-between" key={a.id}><Typography>{a.name}</Typography><Button onClick={() => editAccount(a.id)}>Historia i warunki</Button></Stack>)}</Stack></CardContent></Card>
        <Card variant="outlined"><CardHeader title="Daty i kursy transakcji" subheader={`Potwierdzone: ${rows.filter(t => state!.trades.find(e => e.tradeId === t.id)?.confirmed).length} z ${rows.length}. Przygotuj wszystkie z importu brokera jednym potwierdzeniem albo pojedynczo z dokumentów. Kurs NBP z ostatniego wcześniejszego notowania.`} action={<PrepareImportedTradesButton year={year} personId={person} disabled={!rows.length} />} /><CardContent>
          <Box sx={{ overflowX: 'auto' }}><Table size="small"><TableHead><TableRow>{['Data wykonania', 'Instrument', 'Operacja / ilość', 'Potwierdzenie', 'Akcja'].map(s => <TableCell key={s}>{s}</TableCell>)}</TableRow></TableHead><TableBody>{rows.slice(safePage * 25, safePage * 25 + 25).map(t => <TableRow key={t.id}><TableCell>{t.executedOn}</TableCell><TableCell>{t.label}</TableCell><TableCell>{t.side === 'BUY' ? 'Kupno' : 'Sprzedaż'} · {t.quantity}</TableCell><TableCell>{state!.trades.find(e => e.tradeId === t.id)?.confirmed ? 'Potwierdzone' : 'Do sprawdzenia'}</TableCell><TableCell><Button onClick={() => setTrade(t.id)}>Daty i NBP</Button></TableCell></TableRow>)}</TableBody></Table></Box>
          {!rows.length && <Typography>Brak transakcji zwykłych rachunków przypisanych tej osobie. Same pozycje portfela nie wystarczą do odtworzenia kosztów podatkowych.</Typography>}
          <TablePagination component="div" count={rows.length} page={safePage} rowsPerPage={25} rowsPerPageOptions={[]} onPageChange={(_, p) => setPage(p)} labelDisplayedRows={({ from, to, count }) => `${from}–${to} z ${count}`} />
        </CardContent></Card>
        <Card variant="outlined"><CardHeader title="Straty z poprzednich lat" subheader="Strata z PIT-38 obniża dochód w 5 kolejnych latach (do 50% straty rocznie). Przy imporcie całej historii wyliczymy ją sami." action={<Stack direction="row" gap={1}><Button variant="outlined" disabled={!person} onClick={() => setSuggest(true)}>Wylicz z historii</Button><Button disabled={!person} onClick={() => setLoss({ id: crypto.randomUUID(), personId: person, year: year - 1, originalMinor: '0', usedBeforeMinor: '0', requestedMinor: '0', method: 'HALF', onceUsed: false, confirmed: false })}>Dodaj ręcznie</Button></Stack>} /><CardContent><Stack spacing={1}>{state!.losses.filter(l => l.personId === person).map(l => <Stack key={l.id} direction="row" useFlexGap flexWrap="wrap" spacing={1} alignItems="center"><Typography sx={{ flex: 1 }}>{l.year}: {planningMoney(l.originalMinor)}; w tym roku wnioskujesz o {planningMoney(l.requestedMinor)}</Typography><Button onClick={() => setLoss(l)}>Edytuj</Button><Button color="error" disabled={save.isLoading} onClick={() => patch({ losses: state!.losses.filter(v => v.id !== l.id) })}>Usuń wpis</Button></Stack>)}</Stack></CardContent></Card>
        {report.isFetching && <Typography>Sprawdzanie partii i historycznych kursów NBP…</Typography>}
        {report.isError && <Alert severity="error">{report.error.message}</Alert>}
        {report.data && <Card variant="outlined"><CardHeader title="Szacunek PIT-38 — sprzedaż akcji, ETF i dywidendy" action={<Button disabled={report.isFetching} onClick={() => void report.refetch()}>Przelicz</Button>} /><CardContent><Stack spacing={2}>
          <ReimportNotice count={report.data.dividends.reimportNeeded} />
          <Typography variant="h6">PIT-38 razem: {planningMoney(report.data.pit38TotalMinor)}</Typography>
          <Typography variant="body2" color="text.secondary">Sprzedaż akcji i ETF: {planningMoney(report.data.report.taxMinor)} · dywidendy zagraniczne: {planningMoney(report.data.dividends.totals.taxDueMinor)}</Typography>
          <AmountExplanation capturedAt={report.data.calculatedAt} rule="PIT-38 jest liczony osobno od skali. Koszt sprzedanych akcji wynika z przypisania partii FIFO i potwierdzonych kosztów; operacje walutowe wymagają historycznych kursów i dat." rows={[
            ['Przychód', report.data.report.revenueMinor, 'Sprzedaże objęte ewidencją wybranej osoby, po przeliczeniu według potwierdzonych dat i kursów.'],
            ['Koszty', report.data.report.costsMinor, 'Koszt przypisanych partii zakupów i obsługiwane prowizje. Nie są to wpłaty na rachunek.'],
            ['Dochód / strata', report.data.report.gainMinor, 'Przychód minus koszty w obsługiwanej ewidencji.'],
            ['Odliczenie strat', report.data.report.deductionMinor, 'Potwierdzone straty z poprzednich lat, w obsługiwanych granicach odliczenia.'],
            ['Podstawa', report.data.report.baseMinor, 'Dochód po dopuszczonym odliczeniu strat i zaokrągleniach silnika.'],
            ['Podatek', report.data.report.taxMinor, 'Wynik obsługiwanego silnika PIT-38. Brak kompletnej historii lub potwierdzeń blokuje wyliczenie.']
          ]} sources={report.data.report.sales.map(s => ({ id: s.id, date: s.date, description: `${s.label} · przychód ${planningMoney(s.revenueMinor)} · koszt ${planningMoney(s.costMinor)} · partie: ${s.matches.map(m => m.tradeId).join(', ')}` }))} limitations="Źródłem są operacje brokera oraz Twoje potwierdzenia dat, kursów i warunków rachunku. Ten wynik nie obejmuje automatycznie wszystkich rodzajów przychodów kapitałowych. Szczegóły partii i ograniczenia znajdziesz poniżej oraz w eksporcie." />
          <Typography>Przychód: {planningMoney(report.data.report.revenueMinor)} · Koszty: {planningMoney(report.data.report.costsMinor)} · Dochód/strata: {planningMoney(report.data.report.gainMinor)}</Typography>
          <Typography>Odliczenie strat: {planningMoney(report.data.report.deductionMinor)}. Podstawa: {planningMoney(report.data.report.baseMinor)}.</Typography>
          <DividendsSection dividends={report.data.dividends} />
          <Accordion><AccordionSummary expandIcon={<ExpandMoreIcon />}>Braki, ograniczenia i uzasadnienie</AccordionSummary><AccordionDetails><Messages values={[...report.data.report.errors, ...report.data.report.warnings]} /></AccordionDetails></Accordion>
          <ReportExportButtons baseName={`pit38-${year}`} headers={['Data', 'Instrument', 'Przychód PLN', 'Koszt PLN', 'Wynik PLN', 'Partie zakupów']} rows={report.data.report.sales.map(s => [s.date, s.label, inputMoney(s.revenueMinor), inputMoney(s.costMinor), inputMoney(s.gainMinor), s.matches.map(m => `${m.tradeId}: ${inputMoney(m.costMinor)}`).join('; ')])} />
        </Stack></CardContent></Card>}
      </>}
      {section === 'ASSETS' && <PensionSection year={year} personId={person} accounts={data.data.accounts} evidence={state!.accounts} sources={sources.data?.sources ?? []} onEdit={editAccount} />}
      {section === 'AUTO' && <AutoPanel key={`${year}-${person}`} year={year} personId={person} sourceList={sources.data?.sources ?? []} accounts={data.data.accounts} evidence={state!.accounts} onEdit={editAccount} />}
      {account && <AccountDialog initial={account} bonds={(sources.data?.sources ?? []).filter(s => s.accountId === account.accountId && s.kind === 'BOND').map(s => ({ id: s.id.slice(5), label: s.label }))} busy={save.isLoading} error={save.error?.message} onClose={() => setAccount(null)} onSave={value => patch({ accounts: [...state!.accounts.filter(a => a.accountId !== value.accountId), value] })} />}
      {trade && <TradeDialog year={year} tradeId={trade} initial={state!.trades.find(t => t.tradeId === trade)} day={data.trades.find(t => t.id === trade)?.executedOn ?? ''} currency={data.trades.find(t => t.id === trade)?.currency ?? ''} commissionMinor={data.trades.find(t => t.id === trade)?.commissionMinor ?? '0'} errorMessage={save.error?.message} busy={save.isLoading} onClose={() => setTrade(null)} onSave={value => patch({ trades: [...state!.trades.filter(t => t.tradeId !== value.tradeId), value] })} />}
      {suggest && person && <LossSuggestDialog year={year} personId={person} busy={save.isLoading} onClose={() => setSuggest(false)} onApply={(rows) => { patch({ losses: [...state!.losses.filter(l => !(l.personId === person && rows.some(r => r.year === l.year))), ...rows.map(r => ({ id: crypto.randomUUID(), personId: person, year: r.year, originalMinor: r.originalMinor, usedBeforeMinor: r.usedBeforeMinor, requestedMinor: r.requestedMinor, method: 'HALF' as const, onceUsed: false, confirmed: true }))] }); setSuggest(false); }} />}
      {loss && <LossDialog initial={loss} busy={save.isLoading} onClose={() => setLoss(null)} onSave={value => patch({ losses: [...state!.losses.filter(l => l.id !== value.id), value] })} />}
    </>}
  </Stack>;
}

function TradeDialog({ year, tradeId, initial, day, currency, commissionMinor, errorMessage, busy, onSave, onClose }: { year: number; tradeId: string; initial?: Evidence; day: string; currency: string; commissionMinor: string; errorMessage?: string; busy: boolean; onSave: (v: Evidence) => void; onClose: () => void }) {
  const [taxDate, setDate] = useState(initial?.taxDate ?? day), [feeDate, setFeeDate] = useState(initial?.feeDate ?? day), [sequence, setSequence] = useState(initial?.sequence ?? 0);
  const [value, setValue] = useState(initial);
  const [gross, setGross] = useState(initial ? inputMoney(initial.grossMinor) : ''), [error, setError] = useState('');
  const prepare = trpc.taxFunding.prepareTaxTrade.useMutation({ onSuccess: v => { setValue(v); setGross(inputMoney(v.grossMinor)); } });
  return <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && onClose()}><DialogTitle>Potwierdzenie rozliczenia transakcji</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <Typography variant="body2">Użyj rzeczywistej daty podatkowej z dokumentów, nie automatycznie daty wykonania zlecenia. Kolejność musi rozstrzygać kilka operacji tego samego instrumentu na koncie w jednym dniu. Potwierdzasz też kwotę i walutę prowizji z importu.</Typography>
    <Typography>Prowizja z importu: {inputMoney(commissionMinor)} {currency}. Jeśli kwota lub waluta są błędne, popraw transakcję źródłową przed potwierdzeniem.</Typography>
    <TextField type="date" label="Data podatkowa przychodu / kosztu" {...dateProps} value={taxDate} onChange={e => { setDate(e.target.value); setValue(undefined); }} />
    <TextField type="date" label="Data poniesienia prowizji" {...dateProps} value={feeDate} onChange={e => { setFeeDate(e.target.value); setValue(undefined); }} />
    <TextField type="number" label="Kolejność operacji w tym dniu" value={sequence} onChange={e => { setSequence(Number(e.target.value)); setValue(undefined); }} />
    <Button disabled={prepare.isLoading} onClick={() => prepare.mutate({ year, tradeId, taxDate, feeDate, sequence })}>Pobierz wcześniejsze kursy NBP</Button>
    {prepare.isError && <Alert severity="error">{prepare.error.message}</Alert>}
    {value && <><Typography>Kurs: {value.rate} z {value.rateDate}; prowizja: {value.feeRate} z {value.feeRateDate}.</Typography><TextField label={`Kwota całej transakcji bez prowizji (${currency})`} value={gross} onChange={e => { setGross(e.target.value); setValue({ ...value, confirmed: false }); }} helperText="Początkowa podpowiedź to ilość × cena. Popraw ją do dokładnej kwoty z dokumentu, szczególnie przy ułamkowych akcjach." /><FormControlLabel control={<Checkbox checked={value.confirmed} onChange={e => setValue({ ...value, confirmed: e.target.checked })} />} label="Sprawdziłem dokładną kwotę brutto, daty, kolejność, ilość i prowizję z dokumentem rozliczenia. Kursy odpowiadają właściwym datom." /></>}
    {(error || errorMessage) && <Alert severity="error">{error || errorMessage}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>Anuluj</Button><Button disabled={busy || !value?.confirmed} onClick={() => { try { if (value) onSave({ ...value, grossMinor: parsePlanningMoney(gross) }); } catch { setError('Sprawdź kwotę transakcji.'); } }}>Zapisz potwierdzenie</Button></DialogActions></Dialog>;
}

function AccountDialog({ initial, bonds, busy, error, onSave, onClose }: { initial: AccountTaxEvidence; bonds: Array<{ id: string; label: string }>; busy: boolean; error?: string; onSave: (v: AccountTaxEvidence) => void; onClose: () => void }) {
  const [draft, set] = useState(initial), [basis, setBasis] = useState(inputMoney(initial.pensionBasisMinor)), [fees, setFees] = useState(inputMoney(initial.feesMinor)), [years, setYears] = useState(initial.contributionYears.join(', ')), [err, setErr] = useState('');
  const [terms, setTerms] = useState(bonds.map(b => { const t = initial.bondTerms.find(t => t.bondId === b.id); return { bondId: b.id, label: b.label, confirmed: t?.confirmed ?? false, gross: inputMoney(t?.grossMinor ?? '0'), principal: inputMoney(t?.principalMinor ?? '0'), fee: inputMoney(t?.feeMinor ?? '0'), interest: inputMoney(t?.taxableInterestMinor ?? '0'), availableOn: t?.availableOn ?? '', document: t?.document ?? '' }; }));
  const booleans: Array<[keyof Pick<AccountTaxEvidence, 'complete' | 'fifoConfirmed' | 'noCorporateActions' | 'supportedInstruments' | 'pensionHistoryConfirmed' | 'halfContributionsFiveYears' | 'pensionRightsConfirmed' | 'noPpeTransfers' | 'institutionTermsConfirmed'>, string]> = [
    ['complete', 'Historia zwykłego rachunku obejmuje wszystkie kupna i sprzedaże od pierwszego nabycia.'], ['fifoConfirmed', 'Nie można wskazać konkretnych sprzedanych partii — uzasadnione jest FIFO.'], ['noCorporateActions', 'Nie ma transferów papierów, splitów, darowizn, spadków ani korekt zmieniających ilości lub koszty — poza akcjami wpisanymi jako przydział (bonus, podział, darowizna, spadek).'], ['supportedInstruments', 'Sprzedaże w tym zakresie to wyłącznie zwykłe akcje i ETF, bez instrumentów pochodnych i innych nieobsługiwanych zdarzeń.'], ['pensionHistoryConfirmed', 'Mam pełną historię IKE/IKZE; podstawa uwzględnia wcześniejsze zwroty i transfery.'], ['noPpeTransfers', 'Nie było transferów z PPE ani szczególnych transferów wymagających odrębnego obliczenia.'], ['halfContributionsFiveYears', 'Ponad połowę wpłat na IKE wniesiono co najmniej 5 lat przed wnioskiem (jeżeli korzystam z tego warunku).'], ['pensionRightsConfirmed', 'Mam potwierdzone uprawnienia emerytalne przed 60 rokiem życia (IKE od 55 lat).'], ['institutionTermsConfirmed', 'Sprawdziłem opłatę, sposób rozliczenia i termin dostępności środków w instytucji.']
  ];
  return <Dialog open fullWidth maxWidth="md" onClose={() => !busy && onClose()}><DialogTitle>Warunki rachunku</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <Typography variant="body2">Zaznacz to, co jest prawdą dla tego rachunku. Bez tych informacji nie policzymy wypłaty ani sprzedaży — nie zgadujemy podatku. Opłatę i termin sprawdzisz w tabeli opłat instytucji.</Typography>
    {booleans.filter(([key]) => key === 'institutionTermsConfirmed' || (['IKE', 'IKZE'].includes(draft.taxTreatment) ? ['pensionHistoryConfirmed', 'noPpeTransfers', ...(draft.taxTreatment === 'IKE' ? ['halfContributionsFiveYears', 'pensionRightsConfirmed'] : [])].includes(key) : ['complete', 'fifoConfirmed', 'noCorporateActions', 'supportedInstruments'].includes(key))).map(([key, label]) => <FormControlLabel key={key} sx={{ alignItems: 'flex-start' }} control={<Checkbox checked={draft[key]} onChange={e => set({ ...draft, [key]: e.target.checked })} />} label={label} />)}
    <Box sx={grid}><TextField label="Opłata każdej sprzedaży / całego zwrotu (PLN)" value={fees} onChange={e => setFees(e.target.value)} /><TextField type="date" label="Potwierdzona data dostępności środków" {...dateProps} value={draft.availableOn ?? ''} onChange={e => set({ ...draft, availableOn: e.target.value || null })} />
      {draft.taxTreatment === 'IKE' && <TextField label="Pozostała ustawowa podstawa IKE (PLN)" value={basis} onChange={e => setBasis(e.target.value)} />}
      {['IKE', 'IKZE'].includes(draft.taxTreatment) && <><TextField label="Lata faktycznych wpłat, oddzielone przecinkiem" value={years} onChange={e => setYears(e.target.value)} /><TextField select label="Tryb IKE/IKZE w automatycznym wariancie" value={draft.pensionMode} onChange={e => set({ ...draft, pensionMode: e.target.value as AccountTaxEvidence['pensionMode'] })}><MenuItem value="RETURN">Wcześniejszy pełny zwrot</MenuItem><MenuItem value="RETIREMENT">Wypłata po spełnieniu warunków emerytalnych</MenuItem></TextField></>}
    </Box>
    {terms.map((t, index) => <Card variant="outlined" key={t.bondId}><CardHeader title={t.label} /><CardContent><Stack spacing={2}>
      <Box sx={grid}>{([['gross', 'Kwota brutto przed opłatą (PLN)'], ['principal', 'Kapitał bez odsetek (PLN)'], ['fee', 'Opłata konkretnej emisji (PLN)'], ['interest', 'Odsetki do opodatkowania po właściwych potrąceniach (PLN)'], ['document', 'List emisyjny / tabela / dokument instytucji']] as const).map(([key, label]) => <TextField key={key} label={label} value={t[key]} onChange={e => setTerms(terms.map((v, i) => i === index ? { ...v, [key]: e.target.value } : v))} />)}<TextField type="date" label="Data wypłaty wykupu" {...dateProps} value={t.availableOn} onChange={e => setTerms(terms.map((v, i) => i === index ? { ...v, availableOn: e.target.value } : v))} /></Box>
      <FormControlLabel control={<Checkbox checked={t.confirmed} onChange={e => setTerms(terms.map((v, i) => i === index ? { ...v, confirmed: e.target.checked } : v))} />} label="Potwierdzam kwoty i zasady tej emisji na dzień wykupu, także opodatkowanie i wcześniej wypłacone odsetki." />
    </Stack></CardContent></Card>)}
    {(err || error) && <Alert severity="error">{err || error}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>Anuluj</Button><Button disabled={busy} onClick={() => { try { const contributionYears = years.trim() ? years.split(',').map(s => Number(s.trim())) : []; if (contributionYears.some(y => !Number.isInteger(y) || y < 1900 || y > 2100)) throw Error(); onSave({ ...draft, pensionBasisMinor: parsePlanningMoney(basis), feesMinor: parsePlanningMoney(fees), contributionYears, bondTerms: terms.filter(t => t.confirmed).map(t => ({ bondId: t.bondId, confirmed: t.confirmed, grossMinor: parsePlanningMoney(t.gross), principalMinor: parsePlanningMoney(t.principal), feeMinor: parsePlanningMoney(t.fee), taxableInterestMinor: parsePlanningMoney(t.interest), availableOn: t.availableOn, document: t.document })) }); } catch { setErr('Sprawdź kwoty, daty i lata wpłat. Kwoty muszą być nieujemne, z najwyżej dwoma miejscami po przecinku.'); } }}>Zapisz warunki</Button></DialogActions></Dialog>;
}

function LossDialog({ initial, busy, onSave, onClose }: { initial: Loss; busy: boolean; onSave: (v: Loss) => void; onClose: () => void }) {
  const [draft, set] = useState(initial), [amounts, setAmounts] = useState({ originalMinor: inputMoney(initial.originalMinor), usedBeforeMinor: inputMoney(initial.usedBeforeMinor), requestedMinor: inputMoney(initial.requestedMinor) }), [error, setError] = useState('');
  return <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && onClose()}><DialogTitle>Strata z wcześniejszego PIT-38</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <TextField type="number" label="Rok powstania straty" value={draft.year} onChange={e => set({ ...draft, year: Number(e.target.value) })} />
    {([['originalMinor', 'Pierwotna strata (PLN)'], ['usedBeforeMinor', 'Wykorzystano przed tym rokiem (PLN)'], ['requestedMinor', 'Odliczenie w tym roku (PLN)']] as const).map(([key, label]) => <TextField key={key} label={label} value={amounts[key]} onChange={e => setAmounts({ ...amounts, [key]: e.target.value })} />)}
    <TextField select label="Sposób odliczenia w tym roku" value={draft.method} onChange={e => set({ ...draft, method: e.target.value as Loss['method'] })}><MenuItem value="HALF">Limit 50% pierwotnej straty</MenuItem><MenuItem value="ONCE">Jednorazowo do 5 mln zł</MenuItem></TextField>
    <FormControlLabel control={<Checkbox checked={draft.onceUsed} onChange={e => set({ ...draft, onceUsed: e.target.checked })} />} label="Jednorazowe odliczenie było już wykorzystane." />
    <FormControlLabel control={<Checkbox checked={draft.confirmed} onChange={e => set({ ...draft, confirmed: e.target.checked })} />} label="Sprawdziłem zeznanie, źródło straty, wcześniejsze odliczenia i pięcioletni termin. Nie uwzględniam straty z kryptowalut." />
    {error && <Alert severity="error">{error}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>Anuluj</Button><Button disabled={busy} onClick={() => { try { onSave({ ...draft, originalMinor: parsePlanningMoney(amounts.originalMinor), usedBeforeMinor: parsePlanningMoney(amounts.usedBeforeMinor), requestedMinor: parsePlanningMoney(amounts.requestedMinor) }); } catch { setError('Sprawdź nieujemne kwoty.'); } }}>Zapisz stratę</Button></DialogActions></Dialog>;
}

const PENSION_READY = (e: AccountTaxEvidence | undefined) => !!e && e.pensionHistoryConfirmed && e.institutionTermsConfirmed && e.noPpeTransfers;
const SALE_READY = (e: AccountTaxEvidence | undefined) => !!e && e.institutionTermsConfirmed && !!e.availableOn;

/** Wypłata z IKE/IKZE: wybór rachunku, co chcesz zrobić, kwota → ile na konto, ile podatku od razu i w zeznaniu. */
function PensionSection({ year, personId, accounts, evidence, sources, onEdit }: { year: number; personId: string; accounts: Array<{ id: string; name: string; taxTreatment: string; ownerId: string | null }>; evidence: AccountTaxEvidence[]; sources: Array<{ id: string; label: string; accountId?: string | null; valueMinor: string | null; kind: string }>; onEdit: (accountId: string) => void }) {
  const pension = accounts.filter(a => a.ownerId === personId && ['IKE', 'IKZE'].includes(a.taxTreatment));
  return <Stack spacing={2} data-pension-section>
    <Alert severity="info" icon={false}>Tu sprawdzisz, <b>ile dostaniesz na konto</b>, gdy wypłacisz pieniądze z IKE lub IKZE, ile podatku pobierze instytucja od razu i ile dopłacisz w zeznaniu PIT. Dopłatę liczymy z Twoich zarobków ze ścieżki PIT-37.</Alert>
    <Card variant="outlined"><CardContent>
      <Typography sx={{ fontWeight: 650 }}>1. Twoje rachunki IKE i IKZE</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Zanim policzymy wypłatę, potwierdź trzy rzeczy o rachunku: pełną historię wpłat, warunki instytucji (opłata, termin) i brak transferów z PPE.</Typography>
      <Stack spacing={1}>{pension.map(a => { const ready = PENSION_READY(evidence.find(e => e.accountId === a.id)); return <Stack key={a.id} direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} justifyContent="space-between" sx={{ p: 1.25, borderRadius: 2, border: 1, borderColor: ready ? 'success.main' : 'divider' }}>
        <Stack direction="row" gap={1} alignItems="center"><Typography fontWeight={600}>{a.name}</Typography><Chip size="small" label={a.taxTreatment} color="success" variant="outlined" /><Chip size="small" label={ready ? 'gotowy do symulacji' : 'uzupełnij warunki'} color={ready ? 'success' : 'warning'} /></Stack>
        <Button size="small" variant={ready ? 'text' : 'outlined'} onClick={() => onEdit(a.id)}>{ready ? 'Zmień warunki' : 'Uzupełnij warunki'}</Button>
      </Stack>; })}
      {!pension.length && <Typography variant="body2">Ta osoba nie ma rachunków IKE ani IKZE. Oznacz je w kroku 1 (Rachunki i właściciele) albo w Ustawieniach → Konta.</Typography>}</Stack>
    </CardContent></Card>
    <PensionQuote key={personId} year={year} accounts={pension} sources={sources.filter(s => s.kind === 'PENSION' && pension.some(a => a.id === s.accountId))} />
  </Stack>;
}

const MODES: Array<{ value: 'RETURN' | 'PARTIAL' | 'RETIREMENT' | 'TRANSFER'; title: string; text: string; ikzeOk: boolean }> = [
  { value: 'RETURN', title: 'Wypłacić wszystko przed emeryturą', text: 'Zwrot całego rachunku. IKE: 19% od zysku pobiera instytucja. IKZE: cała kwota dochodzi do PIT według skali.', ikzeOk: true },
  { value: 'PARTIAL', title: 'Wypłacić część (tylko IKE)', text: '19% od zysku przypadającego na wypłacaną kwotę.', ikzeOk: false },
  { value: 'RETIREMENT', title: 'Wypłata na emeryturze', text: 'IKE po 60 r.ż. bez podatku; IKZE po 65 r.ż. 10% ryczałtu — gdy spełniasz warunki.', ikzeOk: true },
  { value: 'TRANSFER', title: 'Przenieść do innej instytucji', text: 'Bez podatku i bez gotówki — pieniądze zostają na IKE/IKZE.', ikzeOk: true }
];

function PensionQuote({ year, accounts, sources }: { year: number; accounts: Array<{ id: string; name: string; taxTreatment: string }>; sources: Array<{ id: string; label: string; accountId?: string | null; valueMinor: string | null }> }) {
  const quote = trpc.taxFunding.quotePension.useMutation();
  const [sourceId, setSource] = useState(sources[0]?.id ?? ''), [mode, setMode] = useState<'RETURN' | 'PARTIAL' | 'RETIREMENT' | 'TRANSFER'>('RETURN'), [amount, setAmount] = useState(sources[0]?.valueMinor ? inputMoney(sources[0].valueMinor) : ''), [on, setOn] = useState(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })), [error, setError] = useState('');
  const source = sources.find(s => s.id === sourceId);
  const treatment = accounts.find(a => a.id === source?.accountId)?.taxTreatment;
  const reset = () => { quote.reset(); setError(''); };
  const r = quote.data;
  const big = (label: string, value: string | null | undefined, tone?: 'good' | 'bad', note?: string) => <Box><Typography variant="body2" color="text.secondary">{label}</Typography><Typography sx={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: tone === 'good' ? 'success.main' : tone === 'bad' ? 'error.main' : undefined }}>{value === null || value === undefined ? '—' : planningMoney(value)}</Typography>{note && <Typography variant="caption" color="text.secondary">{note}</Typography>}</Box>;
  return <Card variant="outlined" data-pension-quote><CardContent><Stack spacing={2}>
    <Typography sx={{ fontWeight: 650 }}>2. Policz wypłatę</Typography>
    {!sources.length && <Typography variant="body2" color="text.secondary">Brak rachunku IKE/IKZE z wyceną do symulacji.</Typography>}
    {!!sources.length && <>
      <TextField select label="Z którego rachunku?" value={sourceId} onChange={e => { reset(); setSource(e.target.value); const s = sources.find(x => x.id === e.target.value); if (s?.valueMinor) setAmount(inputMoney(s.valueMinor)); }} sx={{ maxWidth: 420 }}>{sources.map(s => <MenuItem key={s.id} value={s.id}>{s.label} · {planningMoney(s.valueMinor)}</MenuItem>)}</TextField>
      <Box><Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>Co chcesz zrobić?</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' }, gap: 1 }}>{MODES.filter(m => treatment !== 'IKZE' || m.ikzeOk).map(m => <Box key={m.value} role="radio" aria-checked={mode === m.value} tabIndex={0} onClick={() => { reset(); setMode(m.value); if (m.value !== 'PARTIAL' && source?.valueMinor) setAmount(inputMoney(source.valueMinor)); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { reset(); setMode(m.value); } }} sx={{ p: 1.5, borderRadius: 2, border: 2, cursor: 'pointer', borderColor: mode === m.value ? 'primary.main' : 'divider' }}>
          <Typography fontWeight={650}>{m.title}</Typography><Typography variant="body2" color="text.secondary">{m.text}</Typography>
        </Box>)}</Box>
      </Box>
      <Box sx={grid}><TextField label="Kwota brutto (PLN)" value={amount} onChange={e => { reset(); setAmount(e.target.value); }} helperText={mode === 'PARTIAL' ? 'ile chcesz wypłacić' : 'zwykle cała wartość rachunku'} /><TextField type="date" label="Kiedy?" {...dateProps} value={on} onChange={e => { reset(); setOn(e.target.value); }} /></Box>
      <Button variant="contained" disabled={quote.isLoading || !sourceId} sx={{ alignSelf: 'flex-start' }} onClick={() => { try { setError(''); quote.mutate({ year, sourceId, mode, amountMinor: parsePlanningMoney(amount), on }); } catch { setError('Podaj prawidłową kwotę brutto.'); } }}>{quote.isLoading ? 'Liczę…' : 'Policz'}</Button>
    </>}
    {(error || quote.error) && <Alert severity="error">{error || quote.error?.message}</Alert>}
    {r && !!r.errors.length && <Alert severity="warning"><Typography variant="body2" fontWeight={600}>Nie da się jeszcze policzyć — brakuje:</Typography><Box component="ul" sx={{ m: 0, pl: 2 }}>{[...new Set(r.errors)].map(e => <li key={e}><Typography variant="body2">{e}</Typography></li>)}</Box></Alert>}
    {r && !r.errors.length && <Box data-pension-result sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(4,minmax(0,1fr))' }, gap: 2 }}>
        {big('Na konto trafi', r.cashMinor, undefined, mode === 'TRANSFER' ? 'transfer — bez gotówki' : 'po opłacie i podatku pobranym od razu')}
        {big('Podatek pobrany od razu', r.withheldTaxMinor, undefined, 'pobiera instytucja')}
        {big('Dopłata w zeznaniu PIT', r.scale?.individualMinor ?? (BigInt(r.scaleIncomeMinor ?? '0') > 0n ? null : '0'), BigInt(r.scale?.individualMinor ?? '0') > 0n ? 'bad' : undefined, r.scale?.jointMinor ? `wspólnie z małżonkiem: ${planningMoney(r.scale.jointMinor)}` : BigInt(r.scaleIncomeMinor ?? '0') > 0n ? 'indywidualnie' : 'nie dotyczy')}
        {big('Zostanie Ci po wszystkich podatkach', r.afterAllTaxMinor, 'good', r.afterAllTaxJointMinor ? `przy wspólnym rozliczeniu: ${planningMoney(r.afterAllTaxJointMinor)}` : undefined)}
      </Box>
      {BigInt(r.scaleIncomeMinor ?? '0') > 0n && <Typography variant="body2" sx={{ mt: 1.5 }}>Zwrot z IKZE ({planningMoney(r.scaleIncomeMinor)}) doliczamy do Twoich zarobków z PIT-37 i liczymy, ile wzrośnie podatek według skali. {r.scale?.basedOn === 'ENTERED' ? 'Ścieżka PIT-37 nie jest jeszcze potwierdzona — liczymy z wpisanych zarobków.' : ''}{r.scale?.error ? ` ${r.scale.error}` : ''}</Typography>}
      {treatment === 'IKE' && mode !== 'TRANSFER' && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>IKE: podatek liczony od całego zysku na rachunku (wartość − wpłaty), także z lat ubiegłych. Nie trafia do PIT-38 ani PIT-37.</Typography>}
    </Box>}
  </Stack></CardContent></Card>;
}

const VARIANT_TEXT: Record<string, { title: string; text: string }> = {
  'Najpierw gotówka, potem niższe koszty': { title: 'Najtaniej', text: 'Najpierw wolna gotówka, potem źródła z najmniejszym podatkiem i opłatami.' },
  'Chroń IKE i IKZE': { title: 'Bez ruszania IKE i IKZE', text: 'Emerytalne rachunki tylko wtedy, gdy inne źródła nie wystarczą.' },
  'Najwcześniejsza dostępność': { title: 'Najszybciej', text: 'Źródła, z których pieniądze będą dostępne najwcześniej.' }
};
const KIND_LABEL: Record<string, string> = { CASH: 'Gotówka', POSITION: 'Akcje / ETF', PENSION: 'IKE / IKZE', BOND: 'Obligacje', DEPOSIT: 'Lokata' };

/** Skąd wziąć pieniądze na cel: kwota, termin, źródła → trzy proste warianty z kwotą na rękę i podatkiem. */
function AutoPanel({ year, personId, sourceList, accounts, evidence, onEdit }: { year: number; personId: string; sourceList: Array<{ id: string; label: string; valueMinor: string | null; kind: string; accountId?: string | null }>; accounts: Array<{ id: string; name: string; taxTreatment: string; ownerId: string | null; type: string }>; evidence: AccountTaxEvidence[]; onEdit: (accountId: string) => void }) {
  const [target, setTarget] = useState(''), [reserve, setReserve] = useState(''), [day, setDay] = useState(`${year}-12-15`), [ids, setIds] = useState<string[]>([]), [settlement, setSettlement] = useState<'INDIVIDUAL' | 'JOINT'>('INDIVIDUAL'), [error, setError] = useState('');
  const compare = trpc.taxFunding.automaticFunding.useMutation(), preview = trpc.taxFunding.previewAutomatic.useMutation(), save = trpc.taxFunding.saveScenario.useMutation();
  const utils = trpc.useContext();
  const reset = () => { compare.reset(); preview.reset(); save.reset(); setError(''); };
  const mine = sourceList.filter(s => !s.accountId || accounts.some(a => a.id === s.accountId && a.ownerId === personId));
  const model = () => automaticFundingInput.parse({ year, personId, targetMinor: parsePlanningMoney(target), reserveMinor: parsePlanningMoney(reserve || '0'), neededOn: day, selectedSourceIds: ids, settlement });
  const saleAccounts = accounts.filter(a => a.ownerId === personId && a.taxTreatment === 'STANDARD' && a.type === 'INVESTMENT');
  const saveVariant = async (index: number) => { try { const p = await preview.mutateAsync({ input: compare.data!.input, variantIndex: index }); await save.mutateAsync({ previewId: p.previewId }); await utils.taxFunding.scenarios.invalidate(); } catch { /* błąd pokazany niżej */ } };
  return <Stack spacing={2} data-funding-auto>
    <Alert severity="info" icon={false}>Podaj, <b>ile pieniędzy potrzebujesz i na kiedy</b>, i zaznacz, skąd możemy je wziąć. Pokażemy trzy proste warianty: ile dostaniesz na rękę, ile podatku zapłacisz później i czy wystarczy.</Alert>
    <Card variant="outlined"><CardContent><Stack spacing={2}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,minmax(0,1fr))' }, gap: 2 }}>
        <TextField label="Ile potrzebujesz? (PLN)" value={target} onChange={e => { reset(); setTarget(e.target.value); }} />
        <TextField type="date" label="Na kiedy?" {...dateProps} value={day} onChange={e => { reset(); setDay(e.target.value); }} />
        <TextField label="Zapas na nieprzewidziane (PLN, opcjonalnie)" value={reserve} onChange={e => { reset(); setReserve(e.target.value); }} helperText="ta kwota ma zostać ponad cel" />
      </Box>
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Typography variant="body2">Rozliczenie PIT:</Typography>{([['INDIVIDUAL', 'osobno'], ['JOINT', 'wspólnie z małżonkiem']] as const).map(([v, l]) => <Chip key={v} label={l} color={settlement === v ? 'primary' : 'default'} variant={settlement === v ? 'filled' : 'outlined'} onClick={() => { reset(); setSettlement(v); }} />)}</Stack>
      <Box><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="body2" fontWeight={600}>Skąd możemy wziąć pieniądze?</Typography><Button size="small" onClick={() => { reset(); setIds(ids.length === mine.length ? [] : mine.map(s => s.id)); }}>{ids.length === mine.length && mine.length ? 'Odznacz wszystkie' : 'Zaznacz wszystkie'}</Button></Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' }, gap: 1, mt: 1 }}>{mine.map(s => { const on = ids.includes(s.id); return <Box key={s.id} role="checkbox" aria-checked={on} tabIndex={0} onClick={() => { reset(); setIds(on ? ids.filter(id => id !== s.id) : [...ids, s.id]); }} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { reset(); setIds(on ? ids.filter(id => id !== s.id) : [...ids, s.id]); } }} sx={{ p: 1.25, borderRadius: 2, border: 2, cursor: 'pointer', borderColor: on ? 'primary.main' : 'divider', display: 'flex', gap: 1, alignItems: 'center' }}>
          <Checkbox size="small" checked={on} tabIndex={-1} sx={{ p: 0 }} /><Box sx={{ minWidth: 0, flex: 1 }}><Typography variant="body2" fontWeight={600} noWrap title={s.label}>{s.label}</Typography><Typography variant="caption" color="text.secondary">{KIND_LABEL[s.kind] ?? s.kind}</Typography></Box><Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{planningMoney(s.valueMinor)}</Typography>
        </Box>; })}</Box>
        {!mine.length && <Typography variant="body2" color="text.secondary">Brak źródeł tej osoby.</Typography>}
      </Box>
      {!!saleAccounts.length && <Typography variant="caption" color="text.secondary">Sprzedaż akcji z rachunku wymaga podania opłaty i terminu rozliczenia: {saleAccounts.map((a, i) => <span key={a.id}>{i ? ', ' : ''}<Link component="button" onClick={() => onEdit(a.id)}>{a.name}{SALE_READY(evidence.find(e => e.accountId === a.id)) ? ' ✓' : ' — uzupełnij'}</Link></span>)}.</Typography>}
      <Button variant="contained" sx={{ alignSelf: 'flex-start' }} disabled={!personId || compare.isLoading} onClick={() => { try { setError(''); compare.mutate(model()); } catch { setError('Podaj kwotę, datę i zaznacz co najmniej jedno źródło.'); } }}>{compare.isLoading ? 'Liczę warianty…' : 'Pokaż warianty'}</Button>
      {(error || compare.error || preview.error || save.error) && <Alert severity="error">{error || compare.error?.message || preview.error?.message || save.error?.message}</Alert>}
    </Stack></CardContent></Card>
    {compare.data && <>
      {!!compare.data.blocked.length && <Accordion><AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="body2">Pominięte źródła ({compare.data.blocked.length}) — czego brakuje</Typography></AccordionSummary><AccordionDetails><Stack spacing={1}>{compare.data.blocked.map(s => <Box key={s.id}><Typography variant="body2" fontWeight={600}>{s.label}</Typography><Typography variant="body2" color="text.secondary">{s.reasons[0]}{s.reasons.length > 1 ? ` (+${s.reasons.length - 1})` : ''}</Typography></Box>)}</Stack></AccordionDetails></Accordion>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(3,minmax(0,1fr))' }, gap: 2 }}>{compare.data.variants.reduce((acc: Array<{ key: string; v: typeof compare.data.variants[number]; i: number; names: string[] }>, v, i) => { const key = `${v.sources.map(x => x.id).sort().join('|')}:${v.enough}:${v.taxLaterMinor}`; const g = acc.find(x => x.key === key); if (g) g.names.push(v.name); else acc.push({ key, v, i, names: [v.name] }); return acc; }, []).map(({ v, i, names }) => { const t = names.length > 1 ? { title: names.map(n => VARIANT_TEXT[n]?.title ?? n).join(' · '), text: 'Te warianty wybierają te same źródła — wynik jest taki sam.' } : VARIANT_TEXT[v.name] ?? { title: v.name, text: '' }; return <Card key={v.name} variant="outlined" sx={{ borderColor: v.enough ? 'success.main' : 'divider' }} data-funding-variant><CardContent><Stack spacing={1.25}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}><Typography sx={{ fontWeight: 650 }}>{t.title}</Typography><Chip size="small" color={v.enough ? 'success' : 'warning'} label={v.enough ? 'wystarczy' : 'za mało'} /></Stack>
        <Typography variant="body2" color="text.secondary">{t.text}</Typography>
        <Box><Typography variant="body2" color="text.secondary">Na rękę po kosztach i podatkach</Typography><Typography sx={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(v.netAfterTaxReserveMinor)}</Typography></Box>
        <Typography variant="body2">Podatek do zapłaty później: <b>{planningMoney(v.taxLaterMinor)}</b></Typography>
        {v.shortfallMinor && BigInt(v.shortfallMinor) > 0n && <Typography variant="body2" color="error.main">Brakuje: <b>{planningMoney(v.shortfallMinor)}</b></Typography>}
        <Box component="ul" sx={{ m: 0, pl: 2.25 }}>{v.sources.map(s => <Typography component="li" variant="body2" key={s.id}>{s.label}: {planningMoney(s.grossMinor)}{BigInt(s.withheldTaxMinor) > 0n ? `, podatek od razu ${planningMoney(s.withheldTaxMinor)}` : ''}{BigInt(s.feesMinor) > 0n ? `, opłaty ${planningMoney(s.feesMinor)}` : ''} · dostępne {s.availableOn}</Typography>)}</Box>
        {!!v.errors.length && <Typography variant="caption" color="warning.main">{v.errors[0]}</Typography>}
        <Button size="small" variant="outlined" sx={{ alignSelf: 'flex-start' }} disabled={!v.enough || preview.isLoading || save.isLoading} onClick={() => void saveVariant(i)}>Zapisz jako plan</Button>
      </Stack></CardContent></Card>; })}</Box>
      {save.isSuccess && <Alert severity="success">Zapisano. Plan znajdziesz w „Finansowanie celów”.</Alert>}
      <Typography variant="caption" color="text.secondary">Warianty to szacunek z bieżących cen — nie prognozujemy kursów. Podatek „później” to dopłata w zeznaniu (PIT-38 od sprzedaży akcji, PIT-37 od zwrotu IKZE). Nie jest to rekomendacja sprzedaży.</Typography>
      <ReportExportButtons baseName={`warianty-finansowania-${year}`} headers={['Wariant', 'Wystarczy', 'Na rękę PLN', 'Podatek później PLN', 'Brakuje PLN', 'Źródła']} rows={compare.data.variants.map(v => [VARIANT_TEXT[v.name]?.title ?? v.name, v.enough ? 'Tak' : 'Nie', v.netAfterTaxReserveMinor === null ? '' : inputMoney(v.netAfterTaxReserveMinor), v.taxLaterMinor === null ? '' : inputMoney(v.taxLaterMinor), v.shortfallMinor === null ? '' : inputMoney(v.shortfallMinor), v.sources.map(s => s.label).join('; ')])} />
    </>}
  </Stack>;
}

/** Straty z lat ubiegłych wyliczone z pełnej historii transakcji. */
function LossSuggestDialog({ year, personId, onClose, onApply, busy }: { year: number; personId: string; busy: boolean; onClose: () => void; onApply: (rows: Array<{ year: number; originalMinor: string; usedBeforeMinor: string; requestedMinor: string }>) => void }) {
  const q = trpc.taxFunding.lossSuggestions.useQuery({ year, personId }, { refetchOnWindowFocus: false });
  const [checked, setChecked] = useState(false);
  const d = q.data;
  return <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && onClose()}><DialogTitle>Straty z lat ubiegłych — z historii transakcji</DialogTitle><DialogContent><Stack spacing={2} pt={1} data-loss-suggest>
    <Typography variant="body2">Liczymy wynik sprzedaży akcji i ETF w każdym roku z zaimportowanej historii. Strata z roku zmniejsza dochód w 5 kolejnych latach, najwyżej o 50% straty rocznie. Zakładamy, że w latach z zyskiem odliczyłeś tyle, ile się dało.</Typography>
    {q.isLoading && <CircularProgress size={20} />}
    {q.error && <Alert severity="error">{q.error.message}</Alert>}
    {d && !d.full && <Alert severity="warning">Najpierw zaznacz w „Zakres PIT-38”, że historia obejmuje wszystkie rachunki od pierwszego zakupu (import całej historii). Bez tego straty mogą być wyliczone błędnie.</Alert>}
    {d && d.unconfirmedTrades > 0 && <Alert severity="warning">{d.unconfirmedTrades} {d.unconfirmedTrades === 1 ? 'transakcja nie ma' : 'transakcji nie ma'} potwierdzonych dat i kursów NBP. Użyj „Przygotuj transakcje z importu” w tabeli „Daty i kursy transakcji”, a potem wróć tutaj.</Alert>}
    {d && <Box><Typography variant="subtitle2">Wynik sprzedaży w kolejnych latach</Typography><Table size="small"><TableBody>{d.yearlyGains.map(g => <TableRow key={g.year}><TableCell>{g.year}</TableCell><TableCell>{g.sales} {g.sales === 1 ? 'sprzedaż' : 'sprzedaży'}</TableCell><TableCell align="right" sx={{ color: BigInt(g.gainMinor) < 0n ? 'error.main' : undefined, fontVariantNumeric: 'tabular-nums' }}>{BigInt(g.gainMinor) < 0n ? 'strata ' : 'zysk '}{planningMoney(String(BigInt(g.gainMinor) < 0n ? -BigInt(g.gainMinor) : BigInt(g.gainMinor)))}</TableCell></TableRow>)}</TableBody></Table>{!d.yearlyGains.length && <Typography variant="body2" color="text.secondary">Brak sprzedaży w historii.</Typography>}</Box>}
    {d && (d.suggestions.length ? <Box><Typography variant="subtitle2">Do odliczenia w {year}</Typography>{d.suggestions.map(s => <Typography key={s.year} variant="body2">Strata z {s.year}: {planningMoney(s.originalMinor)}, wykorzystano wcześniej {planningMoney(s.usedBeforeMinor)} → w {year} możesz odliczyć do <b>{planningMoney(s.requestedMinor)}</b>{d.existing.includes(s.year) ? ' (zastąpi obecny wpis)' : ''}</Typography>)}</Box> : <Alert severity="info">Nie ma strat z ostatnich 5 lat do odliczenia.</Alert>)}
    {d && !!d.suggestions.length && <FormControlLabel sx={{ alignItems: 'flex-start' }} control={<Checkbox checked={checked} onChange={e => setChecked(e.target.checked)} />} label="Porównałem z moimi zeznaniami PIT-38 z tych lat (straty i wcześniejsze odliczenia się zgadzają)." />}
  </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={busy || !checked || !d?.suggestions.length || !d.full} onClick={() => d && onApply(d.suggestions)}>Dodaj straty</Button></DialogActions></Dialog>;
}

type Blocker = { code: string; title: string; fix: string; step: 1 | 2; items: string[] };
/**
 * Co trzeba uzupełnić, żeby PIT-38 był policzony — każdy brak z przyciskiem, który od razu go naprawia
 * (zakres PIT-38, właściciel rachunku, warunki rachunku, daty i kursy z importu, straty, dane osoby).
 */
export function CapitalFixList({ year, personId, blockers, onGoStep, onOpenDetails }: { year: number; personId: string; blockers: Blocker[]; onGoStep?: (step: number) => void; onOpenDetails?: () => void }) {
  const context = trpc.taxFunding.advancedContext.useQuery({ year });
  const overview = trpc.taxFunding.overview.useQuery({ year });
  const sources = trpc.taxFunding.fundingSources.useQuery();
  const utils = trpc.useContext();
  const refreshAll = async () => { await Promise.all([utils.taxFunding.advancedContext.invalidate(), utils.taxFunding.capitalReport.invalidate(), utils.taxFunding.journey.invalidate(), utils.taxFunding.accountTaxBreakdown.invalidate(), utils.taxFunding.taxReport.invalidate(), utils.taxFunding.overview.invalidate()]); };
  const save = trpc.taxFunding.saveAdvanced.useMutation({ onSuccess: async () => { setAccount(null); await refreshAll(); } });
  const [account, setAccount] = useState<AccountTaxEvidence | null>(null);
  const [owner, setOwner] = useState<any>(null);
  const data = context.data, state = data?.state;
  if (!blockers.length) return null;
  const accountByName = (name: string) => data?.data.accounts.find(a => a.name === name);
  const patch = (value: Partial<AdvancedTaxState>) => { if (state) save.mutate({ ...state, ...value }); };
  const confirmation = state?.capitalConfirmations.find(c => c.personId === personId);
  const confirm = (value: { complete?: boolean; noOther?: boolean }) => {
    if (!state) return;
    const next = { personId, complete: confirmation?.complete ?? false, noOther: confirmation?.noOther ?? false, ...value };
    patch({ capitalConfirmations: [...state.capitalConfirmations.filter(c => c.personId !== personId), ...(next.complete || next.noOther ? [next] : [])] });
  };
  const openAccount = (id: string) => {
    const a = data?.data.accounts.find(x => x.id === id); if (!a) return;
    const e = state?.accounts.find(x => x.accountId === id) ?? defaultAccountEvidence(id);
    setAccount({ ...e, ownerId: a.ownerId, taxTreatment: a.taxTreatment as AccountTaxEvidence['taxTreatment'] });
  };
  const action = (b: Blocker) => {
    if (b.code === 'SCOPE') return <Stack sx={{ mt: 0.5 }}>
      <FormControlLabel sx={{ alignItems: 'flex-start' }} control={<Checkbox size="small" checked={confirmation?.complete ?? false} disabled={save.isLoading || !state} onChange={e => confirm({ complete: e.target.checked })} />} label={<Typography variant="body2" sx={{ pt: 0.6 }}>Mam pełną historię wszystkich rachunków tej osoby od pierwszego zakupu.</Typography>} />
      <FormControlLabel sx={{ alignItems: 'flex-start' }} control={<Checkbox size="small" checked={confirmation?.noOther ?? false} disabled={save.isLoading || !state} onChange={e => confirm({ noOther: e.target.checked })} />} label={<Typography variant="body2" sx={{ pt: 0.6 }}>Innych przychodów kapitałowych (fundusze, krypto, pochodne) nie ma albo rozliczę je osobno.</Typography>} />
    </Stack>;
    if (b.code === 'ACCOUNT') return <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 0.75 }}>{b.items.map(name => { const a = accountByName(name); return <Button key={name} size="small" variant="outlined" disabled={!a || !state} onClick={() => a && openAccount(a.id)}>Potwierdź historię: {name}</Button>; })}</Stack>;
    if (b.code === 'OWNERS') return <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 0.75 }}>{b.items.flatMap(list => list.split(', ')).map(name => { const a = overview.data?.accounts.find(x => x.name === name); return <Button key={name} size="small" variant="outlined" disabled={!a} onClick={() => a && setOwner({ accountId: a.id, ownerId: a.ownerId, taxTreatment: a.taxTreatment, openingDate: a.openingDate })}>Przypisz właściciela: {name}</Button>; })}</Stack>;
    if (b.code === 'TRADES') return <Box sx={{ mt: 0.75 }}><PrepareImportedTradesButton year={year} personId={personId} /></Box>;
    if (b.code === 'PERSON' && onGoStep) return <Button size="small" variant="outlined" sx={{ mt: 0.75 }} onClick={() => onGoStep(1)}>Uzupełnij w kroku 1</Button>;
    if (b.code === 'LOTS') return <MissingAcquisitions year={year} personId={personId} />;
    if ((b.code === 'LOSSES' || b.code === 'OTHER') && onOpenDetails) return <Button size="small" variant="outlined" sx={{ mt: 0.75 }} onClick={onOpenDetails}>Otwórz szczegóły PIT-38</Button>;
    return null;
  };
  return <Alert severity="warning" icon={false} data-capital-fixes sx={{ '& .MuiAlert-message': { width: '100%' } }}>
    <Typography variant="body2" fontWeight={650}>Co trzeba uzupełnić, żeby policzyć PIT-38 ({blockers.length}):</Typography>
    <Box component="ol" sx={{ m: 0, mt: 1, pl: 2.5 }}>{blockers.map(b => <li key={b.code} style={{ marginBottom: 10 }}>
      <Typography variant="body2"><b>{b.title}</b>{b.code !== 'SCOPE' && b.code !== 'ACCOUNT' && b.code !== 'OWNERS' && b.items.length && b.items[0] !== b.title ? ` (${b.items.length > 3 ? `${b.items.length} pozycji, np. ${b.items.slice(0, 3).join(', ')}` : b.items.join(', ')})` : ''}. {b.fix}</Typography>
      {action(b)}
    </li>)}</Box>
    {save.error && <Typography variant="body2" color="error">{save.error.message}</Typography>}
    {account && <AccountDialog initial={account} bonds={(sources.data?.sources ?? []).filter(s => s.accountId === account.accountId && s.kind === 'BOND').map(s => ({ id: s.id.slice(5), label: s.label }))} busy={save.isLoading} error={save.error?.message} onClose={() => setAccount(null)} onSave={value => patch({ accounts: [...state!.accounts.filter(a => a.accountId !== value.accountId), value] })} />}
    {owner && overview.data && <AccountForm draft={owner} data={overview.data} onClose={() => setOwner(null)} onSaved={refreshAll} />}
  </Alert>;
}
