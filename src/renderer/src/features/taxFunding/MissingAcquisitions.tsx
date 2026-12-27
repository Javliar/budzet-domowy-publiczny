// Sprzedaż bez udokumentowanego zakupu (np. akcje otrzymane jako bonus): przydział akcji zapisywany jako transakcja
// nabycia w portfelu (bez ruchu gotówki) — poprawia pozycję w Portfelu i PIT-38. Awaryjnie: wykluczenie z PIT-38.
import { useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { parsePlanningMoney } from './TaxCalculatorPanel';

type Kind = 'BONUS' | 'SPINOFF' | 'GIFT' | 'INHERITANCE' | 'OTHER';
const KINDS: Array<{ value: Kind; label: string; hint: string }> = [
  { value: 'BONUS', label: 'Bonus dla akcjonariuszy (akcje przyznane bez płatności)', hint: 'Koszt zwykle 0 zł — cała kwota ze sprzedaży jest dochodem. Jeśli przy przydziale pobrano podatek (np. dywidenda w akcjach), wpisz wartość, od której go pobrano.' },
  { value: 'SPINOFF', label: 'Podział spółki (wydzielenie)', hint: 'Koszt to część kosztu akcji spółki dzielonej przypadająca na nowe akcje (według parytetu podziału). O tyle maleje koszt akcji spółki dzielonej — popraw go w portfelu.' },
  { value: 'GIFT', label: 'Darowizna', hint: 'Koszt zależy od zasad dla darowizny — jeśli go nie znasz, wpisz 0 zł i sprawdź z doradcą.' },
  { value: 'INHERITANCE', label: 'Spadek', hint: 'Koszt zależy od zasad dla spadku — jeśli go nie znasz, wpisz 0 zł i sprawdź z doradcą.' },
  { value: 'OTHER', label: 'Inne nabycie bez zakupu', hint: 'Wpisz koszt podatkowy z dokumentu (w walucie notowania akcji).' }
];
const dayBefore = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

export function MissingAcquisitions({ year, personId }: { year: number; personId: string }): JSX.Element {
  const missing = trpc.taxFunding.missingAcquisitions.useQuery({ year, personId }, { refetchOnWindowFocus: false });
  const context = trpc.taxFunding.advancedContext.useQuery({ year });
  const utils = trpc.useContext();
  const refreshAll = async () => { await Promise.all([utils.taxFunding.invalidate(), utils.finance.invalidate()]); };
  const add = trpc.taxFunding.addCorporateAcquisition.useMutation({ onSuccess: async () => { setOpen(null); await refreshAll(); } });
  const save = trpc.taxFunding.saveAdvanced.useMutation({ onSuccess: refreshAll });
  const [open, setOpen] = useState<null | { accountId: string; instrumentId: string; label: string; currency: string; quantity: string; date: string }>(null);
  const [kind, setKind] = useState<Kind>('BONUS');
  const [cost, setCost] = useState('0');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const state = context.data?.state;
  const excluded = state?.excludedInstruments ?? [];
  const exclude = (m: { accountId: string; instrumentId: string; label: string }) => { if (!state) return; save.mutate({ ...state, excludedInstruments: [...excluded.filter((x) => !(x.accountId === m.accountId && x.instrumentId === m.instrumentId)), { accountId: m.accountId, instrumentId: m.instrumentId, label: m.label, reason: 'Rozliczam osobno' }] }); };
  return <Stack spacing={1} sx={{ mt: 0.75 }} data-missing-acquisitions>
    {missing.isLoading && <Typography variant="body2">Sprawdzam brakujące zakupy…</Typography>}
    {(missing.data ?? []).map((m) => <Box key={`${m.accountId}:${m.instrumentId}`} sx={{ p: 1.25, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
      <Typography variant="body2"><b>{m.label}</b> · {m.accountName}: sprzedano o <b>{m.missingQuantity}</b> szt. więcej, niż kupiono (pierwsza taka sprzedaż {m.firstSaleDate}).</Typography>
      <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 0.75 }}>
        <Button size="small" variant="contained" onClick={() => { setKind('BONUS'); setCost('0'); setConfirmed(false); setError(''); setOpen({ accountId: m.accountId, instrumentId: m.instrumentId, label: m.label, currency: m.currency, quantity: m.missingQuantity, date: dayBefore(m.firstSaleDate) }); }}>Dodaj przydział akcji (bonus, podział, darowizna)</Button>
        <Button size="small" color="warning" disabled={save.isLoading || !state} onClick={() => exclude(m)}>Wyłącz z PIT-38 — rozliczę osobno</Button>
      </Stack>
    </Box>)}
    {save.error && <Typography variant="body2" color="error">{save.error.message}</Typography>}
    {!!excluded.length && state && <Typography variant="caption" color="text.secondary">Wyłączone z PIT-38: {excluded.map((x) => x.label || x.instrumentId).join(', ')} — <Link component="button" onClick={() => save.mutate({ ...state, excludedInstruments: [] })}>przywróć</Link></Typography>}
    {open && <Dialog open fullWidth maxWidth="sm" onClose={() => !add.isLoading && setOpen(null)}><DialogTitle>Przydział akcji — {open.label}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
      <Typography variant="body2">Zapiszemy nabycie w portfelu (bez ruchu gotówki), więc poprawi się pozycja w Portfelu i wyliczenie PIT-38. Ilość i data są podpowiedziane z historii — sprawdź je z informacją od brokera.</Typography>
      <TextField select label="Skąd masz te akcje?" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <MenuItem key={k.value} value={k.value}>{k.label}</MenuItem>)}</TextField>
      <Typography variant="body2" color="text.secondary">{KINDS.find((k) => k.value === kind)!.hint}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' }, gap: 2 }}>
        <TextField type="date" label="Data otrzymania" InputLabelProps={{ shrink: true }} value={open.date} onChange={(e) => setOpen({ ...open, date: e.target.value })} />
        <TextField label="Ilość akcji" value={open.quantity} onChange={(e) => setOpen({ ...open, quantity: e.target.value.replace(',', '.') })} />
        <TextField label={`Łączny koszt (${open.currency})`} value={cost} onChange={(e) => setCost(e.target.value)} helperText="0 = akcje bez kosztu" />
      </Box>
      <FormControlLabel sx={{ alignItems: 'flex-start' }} control={<Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />} label="Sprawdziłem ilość, datę i koszt z informacją od brokera lub spółki." />
      {(error || add.error) && <Alert severity="error">{error || add.error?.message}</Alert>}
    </Stack></DialogContent><DialogActions><Button disabled={add.isLoading} onClick={() => setOpen(null)}>Anuluj</Button><Button variant="contained" disabled={add.isLoading || !confirmed} onClick={() => { try { setError(''); add.mutate({ year, personId, accountId: open.accountId, instrumentId: open.instrumentId, date: open.date, quantity: open.quantity, costMinor: parsePlanningMoney(cost || '0'), kind }); } catch { setError('Sprawdź koszt: kwota nieujemna, najwyżej dwa miejsca po przecinku.'); } }}>{add.isLoading ? 'Zapisuję…' : 'Zapisz przydział'}</Button></DialogActions></Dialog>}
  </Stack>;
}
