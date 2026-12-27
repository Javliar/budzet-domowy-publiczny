// Wspólne elementy PIT-38 (Podatki → Inwestycje i Portfel → PIT-38): przygotowanie transakcji z importu
// jednym potwierdzeniem oraz sekcja dywidend zagranicznych, podatku u źródła i odsetek.
import { useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { planningMoney } from './TaxCalculatorPanel';

export function PrepareImportedTradesButton({ year, personId, disabled, label = 'Przygotuj transakcje z importu' }: { year: number; personId: string; disabled?: boolean; label?: string }): JSX.Element {
  const [open, setOpen] = useState(false), [checked, setChecked] = useState(false);
  const utils = trpc.useContext();
  const prepare = trpc.taxFunding.prepareImportedTrades.useMutation({ onSuccess: async () => { await Promise.all([utils.taxFunding.advancedContext.invalidate(), utils.taxFunding.capitalReport.invalidate(), utils.taxFunding.accountTaxBreakdown.invalidate(), utils.taxFunding.taxReport.invalidate(), utils.taxFunding.portfolioCapitalPreview.invalidate(), utils.taxFunding.journey.invalidate()]); } });
  const result = prepare.data;
  return <>
    <Button variant="contained" disabled={disabled || !personId} onClick={() => { prepare.reset(); setChecked(false); setOpen(true); }}>{label}</Button>
    <Dialog open={open} onClose={() => !prepare.isLoading && setOpen(false)} fullWidth maxWidth="sm"><DialogTitle>Przygotuj transakcje z importu brokera</DialogTitle><DialogContent><Stack spacing={2} pt={0.5}>
      <Typography variant="body2">Dla wszystkich kupna i sprzedaży ze zwykłych rachunków tej osoby (od pierwszego zakupu do końca roku) uzupełnimy:</Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.5, '& li': { mb: 0.5 } }}>
        <Typography component="li" variant="body2">datę przychodu i kosztu — datę operacji z historii brokera,</Typography>
        <Typography component="li" variant="body2">kurs NBP z ostatniego dnia roboczego przed tą datą (dla PLN: 1),</Typography>
        <Typography component="li" variant="body2">kolejność operacji z tego samego dnia — według godziny.</Typography>
      </Box>
      <Alert severity="info">Transakcje potwierdzone wcześniej ręcznie zostają bez zmian. Jeśli broker rozlicza sprzedaż później (T+1 / T+2, zwłaszcza na przełomie roku), popraw datę przy tej transakcji przyciskiem „Daty i NBP”.</Alert>
      <FormControlLabel sx={{ alignItems: 'flex-start' }} control={<Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)} />} label={<Typography variant="body2" sx={{ pt: 1 }}>Historia pochodzi z importu raportów mojego brokera. Wynik porównam z PIT-8C lub zestawieniem rocznym brokera.</Typography>} />
      {prepare.error && <Alert severity="error">{prepare.error.message}</Alert>}
      {result && <Alert severity={result.skipped.length ? 'warning' : 'success'}>Przygotowano {result.prepared} z {result.total} transakcji{result.kept ? `, ${result.kept} wcześniej potwierdzonych zostało bez zmian` : ''}.{result.skipped.length ? ` Pominięto ${result.skipped.length}: ${result.skipped.slice(0, 5).map((s) => `${s.label} — ${s.reason}`).join('; ')}${result.skipped.length > 5 ? '…' : ''}` : ''}</Alert>}
    </Stack></DialogContent><DialogActions><Button onClick={() => setOpen(false)} disabled={prepare.isLoading}>{result ? 'Zamknij' : 'Anuluj'}</Button>{!result && <Button variant="contained" disabled={!checked || prepare.isLoading} onClick={() => prepare.mutate({ year, personId })}>{prepare.isLoading ? 'Przygotowuję…' : 'Przygotuj'}</Button>}</DialogActions></Dialog>
  </>;
}

type Dividends = { lines: Array<{ date: string; ticker: string; grossPlnMinor: string; withheldPlnMinor: string; taxDueMinor: string; approximated: boolean }>; errors: string[]; warnings: string[]; totals: { grossMinor: string; withheldMinor: string; taxDueMinor: string | null }; domestic: { grossMinor: string; withheldMinor: string; count: number }; interest: { grossMinor: string; taxMinor: string }; reimportNeeded: number };

export function ReimportNotice({ count }: { count: number }): JSX.Element | null {
  if (!count) return null;
  return <Alert severity="warning"><b>{count} {count === 1 ? 'operacja' : 'operacji'} z raportów XTB</b> zapisano wcześniej jako „inne” (np. „Stock sale”, „DIVIDENT”, prowizje). Aplikacja rozpoznaje je już poprawnie — zaimportuj raport XTB ponownie (Portfel → Import), aby sprzedaże, dywidendy i prowizje trafiły do PIT-38. Ponowny import nie dubluje operacji.</Alert>;
}

export function DividendsSection({ dividends }: { dividends: Dividends }): JSX.Element {
  const d = dividends;
  const empty = !d.lines.length && !d.domestic.count && d.interest.grossMinor === '0';
  return <Stack spacing={1.5}>
    <Typography variant="subtitle1" fontWeight={600}>Dywidendy i odsetki</Typography>
    {empty ? <Typography variant="body2" color="text.secondary">Brak dywidend i odsetek w raportach XTB zwykłych rachunków za ten rok.</Typography> : <>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' }, gap: 1.5 }}>
        {([['Dywidendy zagraniczne', d.totals.grossMinor, 'przychód w PLN'], ['Podatek pobrany za granicą', d.totals.withheldMinor, 'odliczany do wysokości 19%'], ['Do dopłaty w Polsce', d.totals.taxDueMinor, '19% minus podatek pobrany']] as Array<[string, string | null, string]>).map(([label, value, caption]) => <Box key={label} sx={{ p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }}><Typography variant="body2" color="text.secondary">{label}</Typography><Typography sx={{ fontSize: 20, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(value)}</Typography><Typography variant="caption" color="text.secondary">{caption}</Typography></Box>)}
      </Box>
      {!!d.lines.length && <Box sx={{ overflowX: 'auto' }}><Table size="small"><TableHead><TableRow>{['Data', 'Instrument', 'Przychód PLN', 'Pobrano za granicą', 'Do dopłaty'].map((h) => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{d.lines.slice(0, 50).map((l, i) => <TableRow key={`${l.date}-${l.ticker}-${i}`}><TableCell>{l.date}</TableCell><TableCell>{l.ticker}{l.approximated ? ' *' : ''}</TableCell><TableCell>{planningMoney(l.grossPlnMinor)}</TableCell><TableCell>{planningMoney(l.withheldPlnMinor)}</TableCell><TableCell>{planningMoney(l.taxDueMinor)}</TableCell></TableRow>)}</TableBody></Table>{d.lines.length > 50 && <Typography variant="caption">Pokazano 50 z {d.lines.length}.</Typography>}</Box>}
      {d.domestic.count > 0 && <Typography variant="body2">Dywidendy z polskich spółek: {planningMoney(d.domestic.grossMinor)} ({d.domestic.count}) — podatek {planningMoney(d.domestic.withheldMinor)} pobrał płatnik, nie wpisujesz ich do PIT-38.</Typography>}
      {d.interest.grossMinor !== '0' && <Typography variant="body2">Odsetki od wolnych środków: {planningMoney(d.interest.grossMinor)} — podatek {planningMoney(d.interest.taxMinor)} pobrał broker, nie wpisujesz ich do PIT-38.</Typography>}
    </>}
    {[...d.errors, ...d.warnings].map((m) => <Alert key={m} severity={d.errors.includes(m) ? 'error' : 'info'}>{m}</Alert>)}
  </Stack>;
}

/** Dlaczego PIT-38 nie jest policzony — lista przyczyn z tym, co zrobić (zamiast długiej listy komunikatów). */
export function CapitalBlockers({ blockers, onGoStep }: { blockers: Array<{ code: string; title: string; fix: string; step: 1 | 2; items: string[] }>; onGoStep?: (step: 1 | 2) => void }): JSX.Element | null {
  if (!blockers.length) return null;
  return <Alert severity="warning" icon={false} data-capital-blockers>
    <Typography variant="body2" fontWeight={650}>PIT-38 ze sprzedaży nie jest jeszcze policzony. Brakuje {blockers.length === 1 ? 'jednej rzeczy' : `${blockers.length} rzeczy`}:</Typography>
    <Box component="ol" sx={{ m: 0, mt: 0.75, pl: 2.5 }}>{blockers.map((b) => <li key={b.code}><Typography variant="body2"><b>{b.title}</b>{b.items.length > 1 || (b.items[0] && b.items[0] !== b.title && !b.items[0].startsWith('Potwierdź')) ? ` (${b.items.length > 3 ? `${b.items.length} pozycji, np. ${b.items.slice(0, 3).join(', ')}` : b.items.join(', ')})` : ''}. {b.fix}{onGoStep && <Button size="small" sx={{ ml: 0.5, py: 0 }} onClick={() => onGoStep(b.step)}>Przejdź do kroku {b.step}</Button>}</Typography></li>)}</Box>
  </Alert>;
}
