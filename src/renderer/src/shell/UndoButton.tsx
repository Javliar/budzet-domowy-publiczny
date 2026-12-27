// „Cofnij” w górnym pasku: przywraca stan sprzed wybranej operacji (import, usunięcie, zmiana hurtowa, czyszczenie, reset).
// Domyślnie ostatnia; można wybrać starszą (np. import sprzed kilku usunięć) — wtedy cofają się też operacje późniejsze.
import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Radio, RadioGroup, Stack, Tooltip, Typography } from '@mui/material';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import { trpc } from '../trpc';

const when = (iso: string): string => new Date(iso).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
/** Dopisek przy dużych operacjach — ich kopie mają osobny limit, więc drobne zmiany ich nie wypychają. */
const kindNote = (p: { kind?: string; label: string }): string => { const kind = p.kind ?? (/^Import\b/.test(p.label) ? 'IMPORT' : 'OPERATION'); return kind === 'IMPORT' ? ' · import' : kind === 'MAJOR' ? ' · duża operacja' : ''; };

export function UndoButton({ sx }: { sx?: object }): JSX.Element | null {
  const points = trpc.finance.undoPoints.useQuery(undefined, { refetchInterval: 20_000, refetchOnWindowFocus: true });
  const undo = trpc.finance.undoLastOperation.useMutation();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const list = points.data ?? [];
  const last = list[0];
  if (!last) return null;
  const target = list.find((p) => p.id === chosen) ?? last;
  const later = list.slice(0, list.findIndex((p) => p.id === target.id));
  const label = `Cofnij: ${last.label}`;
  const close = () => { if (!undo.isLoading) { setOpen(false); setChosen(null); } };
  return <>
    <Tooltip title={`${label} (${when(last.createdAt)})`}><IconButton aria-label={label} data-undo-button data-tour="undo" onClick={() => setOpen(true)} sx={sx}><UndoRoundedIcon fontSize="small" /></IconButton></Tooltip>
    {open && <Dialog open fullWidth maxWidth="sm" onClose={close}>
      <DialogTitle>Cofnąć operację?</DialogTitle>
      <DialogContent><Stack spacing={1.5} pt={0.5}>
        <Typography variant="body2" color="text.secondary">Przed usunięciami, zmianami hurtowymi i importami aplikacja zapisuje zaszyfrowaną kopię bazy. Trzyma 10 ostatnich drobnych operacji, a osobno 3 ostatnie importy i 3 duże operacje (czyszczenie konta, reset, usunięcie konta).</Typography>
        <RadioGroup value={target.id} onChange={(e) => setChosen(e.target.value)} aria-label="Stan sprzed której operacji przywrócić">
          {list.map((p) => <FormControlLabel key={p.id} value={p.id} control={<Radio size="small" />} disabled={undo.isLoading || undo.isSuccess} sx={{ alignItems: 'flex-start', m: 0, py: 0.25 }}
            label={<Stack sx={{ pt: 0.75 }}><Typography variant="body2" fontWeight={p.id === target.id ? 650 : 400}>{p.label}{kindNote(p)}</Typography><Typography variant="caption" color="text.secondary">{when(p.createdAt)}</Typography></Stack>} />)}
        </RadioGroup>
        <Alert severity="warning">Przywrócimy dane do stanu sprzed „{target.label}” ({when(target.createdAt)}). Zmiany wprowadzone później także zostaną cofnięte{later.length ? <>, w tym {later.length} {later.length === 1 ? 'nowsza operacja' : later.length < 5 ? 'nowsze operacje' : 'nowszych operacji'} z listy</> : ''}.</Alert>
        <Typography variant="body2" color="text.secondary">Bieżący stan zapiszemy jako kopię „przed przywróceniem” — wrócisz do niego w Ustawieniach → Backup i dane. Aplikacja uruchomi się ponownie.</Typography>
        {undo.error && <Alert severity="error">{undo.error.message}</Alert>}
        {undo.isSuccess && <Alert severity="success">Cofnięto. Uruchamiam aplikację ponownie…</Alert>}
      </Stack></DialogContent>
      <DialogActions>
        <Button disabled={undo.isLoading || undo.isSuccess} onClick={close}>Anuluj</Button>
        <Button variant="contained" color="warning" disabled={undo.isLoading || undo.isSuccess} onClick={() => undo.mutate({ id: target.id, latestId: last.id, confirmation: 'Cofnij operację' })}>{undo.isLoading ? 'Cofam…' : 'Cofnij'}</Button>
      </DialogActions>
    </Dialog>}
  </>;
}
