import { useState } from 'react';
import { Alert, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import RemoveCircleOutlineRoundedIcon from '@mui/icons-material/RemoveCircleOutlineRounded';
import { TableActionButton } from '../../ui/tableTools';
import type { SavingsPayoutDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { formatMoney, formatDateISO, majorToMinor } from '../../lib/format';

export function SavingsPayoutButton({ kind, productId, name, value, payout, withdrawals = [], disabled = false }: {
  kind: SavingsPayoutDto['kind']; productId: string; name: string; value: { amountMinor: string; currency: string }; payout?: SavingsPayoutDto; withdrawals?: SavingsPayoutDto[]; disabled?: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [method, setMethod] = useState<'MANUAL' | 'HISTORY'>('MANUAL');
  const [closeProduct, setCloseProduct] = useState(false);
  const [requestId, setRequestId] = useState('');
  const utils = trpc.useContext();
  const accounts = trpc.banking.listAccounts.useQuery(undefined, { enabled: open });
  let amountMinor = '';
  try { if (/^\d+([.,]\d{1,2})?$/.test(amount.trim())) amountMinor = majorToMinor(amount, value.currency); } catch { /* Pole jest uzupełniane. */ }
  const candidates = trpc.finance.savingsPayoutCandidates.useQuery({ accountId, ...(payout ? { amountMinor: payout.amountMinor } : {}), currency: value.currency }, { enabled: open && !!accountId && method === 'HISTORY' });
  const withdraw = trpc.finance.withdrawSaving.useMutation({ onSuccess: async () => { setOpen(false); await utils.invalidate(); } });
  const openDialog = (): void => {
    setRequestId(crypto.randomUUID());
    const digits = BigInt(payout?.amountMinor ?? value.amountMinor).toString().padStart(3, '0');
    setAmount(value.currency === 'JPY' ? digits.replace(/^0+(?=\d)/, '') : `${digits.slice(0, -2)}.${digits.slice(-2)}`);
    const now = new Date(); setDate(payout ? payout.date.slice(0, 10) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
    setAccountId(payout?.accountId ?? ''); setTransactionId(''); setMethod(payout ? 'HISTORY' : 'MANUAL'); setCloseProduct(kind !== 'DEPOSIT'); withdraw.reset(); setOpen(true);
  };
  return <>
    {payout ? <Chip size="small" color="success" variant="outlined" label="Wypłacona" onClick={openDialog} title={`${formatDateISO(payout.date)} · ${formatMoney({ amountMinor: payout.amountMinor, currency: payout.currency })} · kliknij, aby powiązać przelew`} /> : <TableActionButton label="Wypłać" icon={<RemoveCircleOutlineRoundedIcon fontSize="small" />} color="warning" disabled={disabled} onClick={openDialog} />}
    <Dialog open={open} onClose={() => { if (!withdraw.isLoading) setOpen(false); }} fullWidth maxWidth="sm">
      <DialogTitle>Wypłać: {name}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        <Alert severity="info">{kind === 'DEPOSIT' && !payout ? 'Wpisz faktycznie wypłaconą kwotę albo wybierz przelew z historii konta. Częściowa wypłata pomniejszy pozostałą wartość lokaty. Przelewu z historii nie dodamy ponownie.' : 'Wpisz kwotę faktycznie otrzymaną po podatku i opłatach albo wybierz istniejący przelew. Rozliczasz cały produkt.'}</Alert>
        {payout && <Alert severity="info">Możesz połączyć zapis wypłaty z istniejącym przelewem z banku, jeśli import nie rozpoznał go automatycznie. Zastąpi to wcześniejszy zapis wypłaty jednym przelewem.</Alert>}
        {!payout && <TextField select label="Sposób rozliczenia" value={method} onChange={event => { setMethod(event.target.value as 'MANUAL' | 'HISTORY'); setTransactionId(''); setAmount(''); }}><MenuItem value="MANUAL">Wpisz kwotę wypłaty</MenuItem><MenuItem value="HISTORY">Wybierz transakcję z historii</MenuItem></TextField>}
        <TextField select label="Konto docelowe" disabled={!!payout} value={accountId} onChange={e => { setAccountId(e.target.value); setTransactionId(''); }}>
          {(accounts.data ?? []).filter(a => a.isActive && !['INVESTMENT', 'BOND'].includes(a.type) && a.currency === value.currency).map(a => <MenuItem key={a.id} value={a.id}>{a.name} · {a.currency}</MenuItem>)}
        </TextField>
        {method === 'HISTORY' && <TextField select label="Przelew w historii konta" value={transactionId} onChange={e => { setTransactionId(e.target.value); const row = candidates.data?.find(c => c.id === e.target.value); if (row) { setDate(row.date.slice(0, 10)); setAmount((Number(row.amountMinor) / (value.currency === 'JPY' ? 1 : 100)).toFixed(value.currency === 'JPY' ? 0 : 2)); } else setAmount(''); }} disabled={!accountId || candidates.isFetching}>
          <MenuItem value="">Wybierz istniejący przelew</MenuItem>
          {(candidates.data ?? []).map(row => <MenuItem key={row.id} value={row.id} sx={{ whiteSpace: 'normal' }}>{formatDateISO(row.date)} · {formatMoney({ amountMinor: row.amountMinor, currency: value.currency })} · {row.description}</MenuItem>)}
        </TextField>}
        {method === 'HISTORY' && accountId && !candidates.isFetching && !candidates.data?.length && <Alert severity="info">Brak dostępnych przelewów przychodzących na tym koncie. Zaimportuj historię albo wpisz kwotę ręcznie.</Alert>}
        {candidates.error && method === 'HISTORY' && <Alert severity="error">{candidates.error.message}</Alert>}
        <TextField label={`Kwota wypłaty (${value.currency})`} disabled={!!payout || method === 'HISTORY'} value={amount} onChange={e => { setAmount(e.target.value); setTransactionId(''); }} inputProps={{ inputMode: 'decimal' }} />
        <TextField label="Data otrzymania pieniędzy" type="date" disabled={method === 'HISTORY'} value={date} onChange={e => setDate(e.target.value)} InputLabelProps={{ shrink: true }} />
        {kind === 'DEPOSIT' && !payout && <>
          <FormControlLabel control={<Checkbox checked={closeProduct} onChange={event => setCloseProduct(event.target.checked)} />} label="To końcowe rozliczenie — zamknij lokatę w całości" />
          <Typography variant="body2">Pozostała wartość po wypłacie: {formatMoney({ currency: value.currency, amountMinor: (closeProduct ? 0n : BigInt(value.amountMinor) > BigInt(amountMinor || '0') ? BigInt(value.amountMinor) - BigInt(amountMinor || '0') : 0n).toString() })}</Typography>
          {withdrawals.length > 0 && <Stack spacing={0.5}><Typography variant="subtitle2">Dotychczasowe wypłaty</Typography>{withdrawals.map(item => <Typography key={item.transactionId} variant="body2">{formatDateISO(item.date)} · {formatMoney({ amountMinor: item.amountMinor, currency: item.currency })}</Typography>)}</Stack>}
        </>}
        <Alert severity="info">Import bankowy połączy zapis z przelewem, jeśli konto, waluta i kwota pasują, opis wskazuje oszczędności, a data różni się najwyżej o 7 dni. Przy kilku pasujących operacjach nie wybiera przelewu automatycznie.</Alert>
        {withdraw.error && <Alert severity="error">{withdraw.error.message}</Alert>}
      </Stack></DialogContent>
      <DialogActions><Button disabled={withdraw.isLoading} onClick={() => setOpen(false)}>Anuluj</Button><Button variant="contained" disabled={!accountId || !date || BigInt(amountMinor || '0') <= 0n || (method === 'HISTORY' && !transactionId) || withdraw.isLoading || (method === 'HISTORY' && candidates.isFetching) || (!payout && kind === 'DEPOSIT' && !closeProduct && BigInt(amountMinor || '0') > BigInt(value.amountMinor))} onClick={() => withdraw.mutate({ kind, productId, accountId, amountMinor, requestId, closeProduct: payout ? true : closeProduct, date: new Date(`${date}T00:00:00`).toISOString(), transactionId: transactionId || null })}>{withdraw.isLoading ? 'Zapisuję…' : payout ? 'Połącz z przelewem' : 'Potwierdź wypłatę'}</Button></DialogActions>
    </Dialog>
  </>;
}
