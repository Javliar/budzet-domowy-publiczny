// Kontrola zapisanych notowań: lista instrumentów z podejrzanym ostatnim notowaniem i szybkie naprawy
// (odświeżenie ceny, poprawa symbolu/waluty/źródła, cena wpisana ręcznie).
import { useEffect, useState } from 'react';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { formatMoney } from '../../lib/format';

type Item = { instrumentId: string; ticker: string; name?: string; currency: string; providerSymbol?: string | null; exchange?: string | null; quoteProvider?: string; closeMinor?: string; source?: string; quoteDate: string; reason: string };
const toMinor = (v: string) => { const m = v.trim().replace(/\s/g, '').replace(',', '.').match(/^(\d{1,12})(?:\.(\d{1,2}))?$/); if (!m) throw new Error('Podaj cenę, np. 12,34.'); return String(BigInt(m[1]!) * 100n + BigInt((m[2] ?? '').padEnd(2, '0'))); };

function CloseButton({ onClick, label = 'Zamknij' }: { onClick: () => void; label?: string }): JSX.Element {
  return <IconButton size="small" color="inherit" aria-label={label} title={label} onClick={onClick}><CloseRoundedIcon fontSize="small" /></IconButton>;
}

export function QuoteIntegrityPanel() {
  const audit = trpc.finance.quoteIntegrityAudit.useQuery(undefined, { enabled: false, refetchOnWindowFocus: false });
  const utils = trpc.useContext();
  const after = async () => { await Promise.all([audit.refetch(), utils.finance.invalidate()]); };
  const refresh = trpc.finance.refreshMarketPrices.useMutation({ onSuccess: after });
  const update = trpc.finance.updateInstrument.useMutation({ onSuccess: async () => { setEdit(null); await after(); } });
  const saveQuote = trpc.finance.saveQuote.useMutation({ onSuccess: async () => { setManual(null); await after(); } });
  const [edit, setEdit] = useState<Item | null>(null);
  const [manual, setManual] = useState<(Item & { price: string }) | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const dialogOpen = Boolean(edit || manual);
  useEffect(() => {
    if (!open || dialogOpen) return;
    // Esc zużyty przez inną warstwę (menu, okno, wyszukiwarka) nie zamyka przy okazji wyniku.
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('.MuiModal-root')) setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dialogOpen]);
  const close = (): void => setOpen(false);
  const items: Item[] = (audit.data?.items ?? []) as Item[];
  return <Stack spacing={1} data-quote-integrity>
    <Button variant="text" size="small" sx={{ alignSelf: 'flex-start' }} disabled={audit.isFetching} onClick={() => { setOpen(true); void audit.refetch(); }}>{audit.isFetching ? 'Sprawdzam zapisane notowania…' : open && audit.data ? 'Sprawdź notowania ponownie' : 'Sprawdź spójność zapisanych notowań'}</Button>
    {open && audit.error && <Alert severity="error" action={<CloseButton onClick={close} />}>{audit.error.message}</Alert>}
    {open && audit.data && !items.length && <Alert severity="success" action={<CloseButton onClick={close} />}>Sprawdzono ostatnie notowania {audit.data.checked} instrumentów — nie znaleziono problemów.{!audit.data.complete && ' Lista przekracza 1000 instrumentów — kontrola jest częściowa.'}</Alert>}
    {open && !!items.length && <Alert severity="warning" icon={false} sx={{ '& .MuiAlert-message': { width: '100%' } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}><Typography variant="body2" fontWeight={650}>Notowania do sprawdzenia: {items.length} z {audit.data!.checked}</Typography><CloseButton onClick={close} label="Zamknij wynik sprawdzania" /></Stack>
      <Typography variant="body2" color="text.secondary">Najczęściej wystarczy „Odśwież”. Jeśli cena dalej jest zła, popraw symbol u dostawcy lub walutę albo wpisz cenę ręcznie.</Typography>
      <Box sx={{ overflowX: 'auto', mt: 1 }}><Table size="small" sx={{ minWidth: 760, '& td, & th': { whiteSpace: 'normal' } }}>
        <TableHead><TableRow><TableCell>Instrument</TableCell><TableCell align="right">Ostatnia cena</TableCell><TableCell>Data / źródło</TableCell><TableCell>Co jest nie tak</TableCell><TableCell align="right">Naprawa</TableCell></TableRow></TableHead>
        <TableBody>{items.map((item) => <TableRow key={item.instrumentId} data-quote-item={item.ticker}>
          <TableCell><Typography variant="body2" fontWeight={650}>{item.ticker}</Typography><Typography variant="caption" color="text.secondary">{item.name ?? ''}{item.providerSymbol ? ` · symbol ${item.providerSymbol}` : ''}</Typography></TableCell>
          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{item.closeMinor ? formatMoney({ amountMinor: item.closeMinor, currency: item.currency }) : '—'}</TableCell>
          <TableCell><Typography variant="body2">{new Date(item.quoteDate).toLocaleDateString('pl-PL')}</Typography><Chip size="small" label={item.source || 'nieznane'} /></TableCell>
          <TableCell><Typography variant="body2">{item.reason}</Typography></TableCell>
          <TableCell align="right"><Stack direction="row" gap={0.5} justifyContent="flex-end" flexWrap="wrap">
            <Button size="small" variant="outlined" disabled={refresh.isLoading} onClick={() => refresh.mutate({ instrumentIds: [item.instrumentId] })}>Odśwież</Button>
            <Button size="small" onClick={() => { setError(''); setEdit(item); }}>Popraw</Button>
            <Button size="small" onClick={() => { setError(''); setManual({ ...item, price: '' }); }}>Wpisz cenę</Button>
          </Stack></TableCell>
        </TableRow>)}</TableBody>
      </Table></Box>
      {!audit.data!.complete && <Typography variant="body2" sx={{ mt: 1 }}>Lista przekracza 1000 instrumentów — kontrola jest częściowa.</Typography>}
      {(refresh.error || update.error || saveQuote.error) && <Typography variant="body2" color="error" sx={{ mt: 1 }}>{refresh.error?.message || update.error?.message || saveQuote.error?.message}</Typography>}
      {refresh.data && <Typography variant="body2" sx={{ mt: 1 }}>Odświeżono: {refresh.data.refreshedCount}.{refresh.data.items?.filter((i: any) => i.message).map((i: any) => ` ${i.ticker}: ${i.message}`).join('')}</Typography>}
    </Alert>}
    {edit && <Dialog open fullWidth maxWidth="sm" onClose={() => setEdit(null)}><DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>Popraw notowanie — {edit.ticker}<CloseButton onClick={() => setEdit(null)} /></DialogTitle><DialogContent><Stack spacing={2} pt={1}>
      <Typography variant="body2" color="text.secondary">{edit.reason}</Typography>
      <TextField label="Symbol u dostawcy" value={edit.providerSymbol ?? ''} onChange={(e) => setEdit({ ...edit, providerSymbol: e.target.value })} helperText="np. AAPL.US dla Stooq, AAPL dla Yahoo, VUSA.L dla Londynu" />
      <TextField select label="Waluta notowania" value={edit.currency} onChange={(e) => setEdit({ ...edit, currency: e.target.value })}>{['PLN', 'USD', 'EUR', 'GBP', 'CHF'].map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>
      <TextField select label="Źródło cen" value={edit.quoteProvider ?? 'AUTO'} onChange={(e) => setEdit({ ...edit, quoteProvider: e.target.value })}>{[['AUTO', 'Automatycznie'], ['STOOQ', 'Stooq'], ['YAHOO', 'Yahoo'], ['BIZNESRADAR', 'BiznesRadar'], ['MANUAL', 'Ręcznie']].map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}</TextField>
    </Stack></DialogContent><DialogActions><Button onClick={() => setEdit(null)}>Anuluj</Button><Button variant="contained" disabled={update.isLoading} onClick={() => update.mutate({ id: edit.instrumentId, providerSymbol: edit.providerSymbol?.trim() || null, currency: edit.currency as never, quoteProvider: (edit.quoteProvider ?? 'AUTO') as never }, { onSuccess: () => refresh.mutate({ instrumentIds: [edit.instrumentId] }) })}>Zapisz i odśwież</Button></DialogActions></Dialog>}
    {manual && <Dialog open fullWidth maxWidth="xs" onClose={() => setManual(null)}><DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>Cena ręczna — {manual.ticker}<CloseButton onClick={() => setManual(null)} /></DialogTitle><DialogContent><Stack spacing={2} pt={1}>
      <TextField label={`Cena zamknięcia (${manual.currency})`} value={manual.price} onChange={(e) => setManual({ ...manual, price: e.target.value })} inputProps={{ inputMode: 'decimal' }} helperText="Zapiszemy jako dzisiejsze notowanie ze źródłem „ręcznie”." />
      {error && <Alert severity="error">{error}</Alert>}
    </Stack></DialogContent><DialogActions><Button onClick={() => setManual(null)}>Anuluj</Button><Button variant="contained" disabled={saveQuote.isLoading} onClick={() => { try { setError(''); saveQuote.mutate({ ticker: manual.ticker, currency: manual.currency as never, closeMinor: toMinor(manual.price), date: new Date().toISOString(), source: 'MANUAL' }); } catch (e) { setError(e instanceof Error ? e.message : 'Sprawdź cenę.'); } }}>Zapisz cenę</Button></DialogActions></Dialog>}
  </Stack>;
}
