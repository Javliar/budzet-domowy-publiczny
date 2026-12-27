import { useEffect, useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TablePagination, TextField, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { trpc } from '../../trpc';
import { formatMoney } from '../../lib/format';
import { DividendsSection, PrepareImportedTradesButton, ReimportNotice } from '../taxFunding/ImportedTradesTools';
import { CapitalFixList } from '../taxFunding/AdvancedTaxPanel';

const money = (value: string | null) => value === null ? 'Do uzupełnienia' : formatMoney({ amountMinor: value, currency: 'PLN' });
type Request = { year: number; personId: string; accountIds: string[]; selections: Array<{ id: string; quantity: string; feesMinor: string }> };
const feeMinor = (value: string) => {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(normalized)) throw new Error('Podaj prowizję w PLN dla każdej wybranej pozycji, także gdy wynosi 0.');
  const [whole, fraction = ''] = normalized.split('.');
  return String(BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0')));
};

/**
 * `contextAccountId` — rachunek wybrany kafelkiem u góry Portfela. Wtedy podgląd dotyczy tylko jego (i jego właściciela);
 * przy kafelku „Wszystkie konta” (null) rachunki i osobę wybiera się w panelu.
 */
export function PortfolioTaxPanel({ onOpenTax, contextAccountId = null }: { onOpenTax: () => void; contextAccountId?: string | null }) {
  const currentYear = new Date().getFullYear();
  const [open, setOpen] = useState(false), [year, setYear] = useState(currentYear), [personId, setPerson] = useState(''), [accountIds, setAccounts] = useState<string[]>([]);
  const [request, setRequest] = useState<Request | null>(null), [page, setPage] = useState(0), [size, setSize] = useState(10), [error, setError] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { quantity: string; fee: string }>>({});
  const [simulationDirty, setSimulationDirty] = useState(false);
  const context = trpc.taxFunding.advancedContext.useQuery({ year }, { enabled: open, refetchOnWindowFocus: false });
  const people = context.data?.data.people.filter(p => p.role !== 'CHILD') ?? [];
  const contextAccount = contextAccountId ? context.data?.data.accounts.find(a => a.id === contextAccountId) ?? null : null;
  const person = contextAccountId ? contextAccount?.ownerId ?? '' : personId || (people.length === 1 ? people[0]!.id : '');
  const accounts = context.data?.data.accounts.filter(a => a.type === 'INVESTMENT' && a.taxTreatment === 'STANDARD' && a.ownerId === person) ?? [];
  // Rachunek z kafelka, który nie podlega PIT-38 w tym panelu (IKE/IKZE, bez właściciela) — komunikat zamiast obliczeń.
  const contextProblem = !contextAccountId || !context.data ? null
    : !contextAccount ? 'Wybranego rachunku nie ma w module podatkowym. Wybierz kafel „Wszystkie konta”, aby wskazać rachunki ręcznie.'
    : contextAccount.taxTreatment !== 'STANDARD' ? `${contextAccount.name} to rachunek ${contextAccount.taxTreatment === 'UNKNOWN' ? 'bez ustalonego rodzaju podatkowego' : contextAccount.taxTreatment} — sprzedaż w nim nie trafia do PIT-38. Rozliczenie IKE/IKZE jest w module Podatki; kafel „Wszystkie konta” pokaże zwykłe rachunki.`
    : !contextAccount.ownerId ? `Przypisz właściciela rachunku ${contextAccount.name} w module podatkowym — bez tego nie wiadomo, czyj to PIT-38.`
    : null;
  const effectiveAccountIds = contextAccountId ? (contextProblem ? [] : [contextAccountId]) : accountIds;
  const preview = trpc.taxFunding.portfolioCapitalPreview.useQuery(request ?? { year, personId: '00000000-0000-4000-8000-000000000000', accountIds: [] }, { enabled: open && request !== null, refetchOnWindowFocus: false, retry: false });
  const reset = () => { setRequest(null); setDrafts({}); setPage(0); setError(''); };
  useEffect(() => { reset(); setAccounts([]); setPerson(''); }, [contextAccountId]);
  const calculate = (simulate = false) => {
    try {
      setError('');
      const next = { year, personId: person, accountIds: effectiveAccountIds, selections: simulate ? Object.entries(drafts).map(([id, d]) => ({ id, quantity: d.quantity.trim().replace(',', '.'), feesMinor: feeMinor(d.fee) })) : [] };
      if (simulate && !next.selections.length) throw new Error('Zaznacz pozycję do symulacji sprzedaży.');
      setSimulationDirty(false);
      if (JSON.stringify(next) === JSON.stringify(request)) void preview.refetch(); else setRequest(next);
    } catch (e) { setError(e instanceof Error ? e.message : 'Sprawdź dane symulacji.'); }
  };
  const data = request && !preview.isFetching && !preview.error ? preview.data : undefined;
  const safePage = Math.min(page, Math.max(0, Math.ceil((data?.sales.length ?? 0) / size) - 1));
  return <Accordion data-portfolio-tax expanded={open} onChange={(_, expanded) => setOpen(expanded)} disableGutters>
    <AccordionSummary expandIcon={<ExpandMoreIcon />}><Box><Typography variant="h6">PIT-38 — podsumowanie inwestycji</Typography><Typography variant="body2" color="text.secondary">Sprzedaż akcji i ETF ze zwykłych rachunków · szacunek w PLN</Typography></Box></AccordionSummary>
    <AccordionDetails><Stack spacing={3}>
      <Stack direction={{ xs: 'column', md: 'row' }} useFlexGap flexWrap="wrap" gap={2} alignItems={{ md: 'flex-start' }}>
        <TextField select label="Rok rozliczenia" value={year} onChange={e => { reset(); setYear(Number(e.target.value)); setAccounts([]); }} sx={{ minWidth: 144 }}>{Array.from({ length: 5 }, (_, i) => currentYear - i).map(y => <MenuItem key={y} value={y}>{y}</MenuItem>)}</TextField>
        <TextField select label="Osoba" value={person} disabled={!!contextAccountId} onChange={e => { reset(); setPerson(e.target.value); setAccounts([]); }} sx={{ minWidth: 200 }}><MenuItem value="">Wybierz osobę</MenuItem>{people.map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
        <TextField select label="Rachunki do podglądu" value={effectiveAccountIds} disabled={!!contextAccountId} helperText={contextAccountId ? 'Rachunek wybrany u góry. Kafel „Wszystkie konta” pozwala wybrać inne.' : undefined} SelectProps={{ multiple: true, displayEmpty: true, renderValue: value => contextAccountId ? contextAccount?.name ?? '—' : (value as string[]).length ? accounts.filter(a => (value as string[]).includes(a.id)).map(a => a.name).join(', ') : 'Wszystkie zwykłe rachunki osoby' }} InputLabelProps={{ shrink: true }} onChange={e => { reset(); setAccounts(typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value); }} sx={{ flex: { xs: 'none', md: '1 1 260px' }, minWidth: 0 }}>{accounts.map(a => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}</TextField>
        <Button variant="contained" disabled={!person || !accounts.length || !!contextProblem || preview.isFetching} onClick={() => calculate()}>Oblicz szacunek</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">Przychody i koszty przeliczamy osobno według potwierdzonych dat oraz historycznych kursów NBP. Wpłaty, wypłaty, otwarte zyski oraz IKE/IKZE nie są sprzedażą opodatkowaną w tym panelu.</Typography>
      {context.isLoading && <Typography role="status">Wczytuję osoby i rachunki…</Typography>}
      {context.error && <Alert severity="error">{context.error.message}</Alert>}
      {contextProblem && <Alert severity="info" data-portfolio-tax-context>{contextProblem}</Alert>}
      {context.data && !contextProblem && (!people.length || !accounts.length) && <Alert severity="info">W module podatkowym dodaj osobę i przypisz jej zwykłe rachunki inwestycyjne. IKE i IKZE mają osobne zasady.</Alert>}
      <Stack direction="row" gap={1} flexWrap="wrap"><PrepareImportedTradesButton year={year} personId={person} disabled={!accounts.length} /><Button onClick={onOpenTax}>Uzupełnij ewidencję podatkową</Button></Stack>
      {preview.isFetching && <Typography role="status">Sprawdzam partie zakupów i historyczne kursy NBP…</Typography>}
      {(error || preview.error) && <Alert severity="error">{error || preview.error?.message}</Alert>}
      {data && <>
        <Typography variant="body2" color="text.secondary">Podgląd: {data.selectedAccountCount} z {data.allAccountCount} rachunków osoby · obliczono {new Date(data.calculatedAt).toLocaleString('pl-PL')}</Typography>
        <ReimportNotice count={data.dividends.reimportNeeded} />
        {!data.complete && <Alert severity="warning">Wynik jest niepełny. Poniższe przychody i koszty obejmują tylko rozpoznane, potwierdzone operacje — nie są kompletnym rozliczeniem. Podatek i symulacja pozostają niedostępne do uzupełnienia ewidencji.</Alert>}
        {!data.complete && <CapitalFixList year={year} personId={person} blockers={(data.blockers ?? []) as any} />}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', xl: 'repeat(4,minmax(0,1fr))' }, gap: 2 }}>
          {[
            ['Przychód ze sprzedaży', data.totals.revenueMinor, 'Wybrane rachunki', undefined],
            ['Koszty z prowizjami', data.totals.costsMinor, 'Zakupy przypisane do sprzedaży, nie suma wpłat', undefined],
            ['Dochód / strata', data.totals.gainMinor, 'Przychód minus koszty wybranych rachunków', BigInt(data.totals.gainMinor) < 0n ? 'error.main' : 'success.main'],
            ['PIT-38 razem (sprzedaż + dywidendy)', data.pit38TotalMinor, `Sprzedaż: ${money(data.annual.taxMinor)} · dywidendy: ${money(data.dividends.totals.taxDueMinor)}`, undefined]
          ].map(([label, value, caption, color]) => <Box key={label} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2, minWidth: 0 }}><Typography variant="body2" color="text.secondary">{label}</Typography><Typography sx={{ my: 1, fontSize: 24, fontWeight: 500, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere', color }}>{money(value ?? null)}</Typography><Typography variant="caption" color="text.secondary">{caption}</Typography></Box>)}
        </Box>
        {data.selectedAccountCount < data.allAccountCount && <Alert severity="info">Filtr rachunków zmienia przychód, koszty i dochód w podglądzie. Kafel podatku nadal dotyczy całego rocznego rozliczenia osoby: dochód {money(data.annual.gainMinor)}, odliczenie strat {money(data.annual.deductionMinor)}.</Alert>}
        <Accordion disableGutters><AccordionSummary expandIcon={<ExpandMoreIcon />}>Transakcje tworzące wynik ({data.sales.length})</AccordionSummary><AccordionDetails>
          <Box sx={{ overflowX: 'auto' }}><Table size="small"><TableHead><TableRow>{['Data rozliczenia', 'Instrument', 'Przychód PLN', 'Koszty PLN', 'Dochód / strata PLN'].map(s => <TableCell key={s}>{s}</TableCell>)}</TableRow></TableHead><TableBody>{data.sales.slice(safePage * size, (safePage + 1) * size).map(s => <TableRow key={s.id}><TableCell>{s.date}</TableCell><TableCell>{s.label}</TableCell><TableCell>{money(s.revenueMinor)}</TableCell><TableCell>{money(s.costMinor)}</TableCell><TableCell sx={{ color: BigInt(s.gainMinor) < 0n ? 'error.main' : 'success.main' }}>{money(s.gainMinor)}</TableCell></TableRow>)}</TableBody></Table></Box>
          {!data.sales.length && <Typography>Brak potwierdzonych sprzedaży dla wybranego zakresu</Typography>}
          <TablePagination component="div" count={data.sales.length} page={safePage} rowsPerPage={size} rowsPerPageOptions={[10, 25, 50, 100]} onPageChange={(_, p) => setPage(p)} onRowsPerPageChange={e => { setSize(Number(e.target.value)); setPage(0); }} labelRowsPerPage="Na stronie" labelDisplayedRows={({ from, to, count }) => `${from}–${to} z ${count}`} />
        </AccordionDetails></Accordion>
        <DividendsSection dividends={data.dividends} />
        <Accordion disableGutters><AccordionSummary expandIcon={<ExpandMoreIcon />}>Braki danych i zakres szacunku</AccordionSummary><AccordionDetails><Stack spacing={1}>{[...data.errors, ...data.warnings].map(text => <Typography variant="body2" key={text}>{text}</Typography>)}</Stack></AccordionDetails></Accordion>
        {year === currentYear && data.complete && <Box><Typography variant="subtitle1">Co zmieniłaby sprzedaż otwartych pozycji?</Typography><Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Wybierz ilość i wpisz prowizję sprzedaży w PLN. Używamy bieżącej wyceny oraz potwierdzonych kosztów partii FIFO. To scenariusz, nie zalecenie ani zlecenie sprzedaży.</Typography>
          <Stack spacing={2}>{data.options.map(o => <Stack key={o.id} direction={{ xs: 'column', md: 'row' }} useFlexGap gap={2} alignItems={{ md: 'center' }}><Box sx={{ flex: 1, minWidth: 0 }}><FormControlLabel control={<Checkbox checked={!!drafts[o.id]} disabled={!!o.reason} onChange={e => { const next = { ...drafts }; if (e.target.checked) next[o.id] = { quantity: o.quantity, fee: '' }; else delete next[o.id]; setDrafts(next); setSimulationDirty(true); }} />} label={o.label} />{o.reason && <Typography variant="caption" color="text.secondary">{o.reason}</Typography>}</Box><TextField size="small" label={`Ilość (maks. ${o.quantity})`} value={drafts[o.id]?.quantity ?? ''} disabled={!drafts[o.id]} onChange={e => { setDrafts({ ...drafts, [o.id]: { ...drafts[o.id]!, quantity: e.target.value } }); setSimulationDirty(true); }} sx={{ width: { xs: '100%', md: 180 } }} /><TextField size="small" label="Prowizja sprzedaży PLN" value={drafts[o.id]?.fee ?? ''} disabled={!drafts[o.id]} onChange={e => { setDrafts({ ...drafts, [o.id]: { ...drafts[o.id]!, fee: e.target.value } }); setSimulationDirty(true); }} sx={{ width: { xs: '100%', md: 200 } }} /></Stack>)}</Stack>
          {!data.options.length && <Typography>Brak otwartych pozycji do symulacji na wybranych rachunkach</Typography>}
          <Button sx={{ mt: 2 }} variant="outlined" disabled={!Object.keys(drafts).length || preview.isFetching} onClick={() => calculate(true)}>Symuluj sprzedaż</Button>
        </Box>}
        {simulationDirty && data.simulation && <Typography variant="body2" color="text.secondary">Zmieniono dane — ponownie kliknij Symuluj sprzedaż</Typography>}
        {!simulationDirty && data.simulation && <Alert severity="info"><Typography>Podatek przed: {money(data.simulation.taxBeforeMinor)} · po sprzedaży: {money(data.simulation.taxAfterMinor)} · zmiana: {money(data.simulation.taxChangeMinor)}</Typography><Typography variant="body2">Wynik hipotetycznej sprzedaży: {money(data.simulation.extraGainMinor)}. Nie zmieniono transakcji, sald ani wykorzystania strat. Ostateczny wynik zależy od ceny wykonania, rzeczywistych prowizji i kursów właściwych dla operacji.</Typography>{data.simulation.solidarityReview && <Typography>Przekroczono 1 mln zł dochodu kapitałowego — wymagana jest odrębna kontrola daniny solidarnościowej. Sprawdź ją także z innymi dochodami.</Typography>}</Alert>}
      </>}
    </Stack></AccordionDetails>
  </Accordion>;
}
