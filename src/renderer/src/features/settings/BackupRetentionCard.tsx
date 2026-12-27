// Automatyczne usuwanie starych kopii zapasowych — polityka wybierana przez użytkownika.
import { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, CardHeader, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { BackupRetentionDto } from '@shared/types/dto';
import { trpc } from '../../trpc';
import { formatDateISO } from '../../lib/format';

const DEFAULTS: BackupRetentionDto = { mode: 'OFF', keepLast: 10, maxAgeDays: 180 };

export function BackupRetentionCard(): JSX.Element {
  const utils = trpc.useContext();
  const schedule = trpc.finance.backupSchedule.useQuery();
  const saved = schedule.data?.retention ?? DEFAULTS;
  const [draft, setDraft] = useState<BackupRetentionDto>(saved);
  useEffect(() => { setDraft(schedule.data?.retention ?? DEFAULTS); }, [schedule.data?.retention?.mode, schedule.data?.retention?.keepLast, schedule.data?.retention?.maxAgeDays]);
  const valid = draft.keepLast >= 1 && draft.keepLast <= 100 && draft.maxAgeDays >= 7 && draft.maxAgeDays <= 3650;
  const preview = trpc.finance.backupRetentionPreview.useQuery(draft, { enabled: valid && draft.mode !== 'OFF' });
  const save = trpc.finance.updateBackupRetention.useMutation({ onSuccess: () => { void utils.finance.backupSchedule.invalidate(); void utils.finance.listBackups.invalidate(); void utils.finance.backupRetentionPreview.invalidate(); } });
  const toDelete = draft.mode === 'OFF' ? [] : preview.data ?? [];
  const changed = draft.mode !== saved.mode || draft.keepLast !== saved.keepLast || draft.maxAgeDays !== saved.maxAgeDays;
  const submit = () => {
    if (toDelete.length && !window.confirm(`Zapisać zasadę i od razu usunąć ${toDelete.length} ${toDelete.length === 1 ? 'starą kopię' : 'starych kopii'}? Tego nie można cofnąć.`)) return;
    save.mutate(draft);
  };
  return <Card variant="outlined" data-backup-retention>
    <CardHeader title="Usuwanie starych kopii" subheader="Kopie zajmują miejsce na dysku. Wybierz, ile ich trzymać — aplikacja usuwa nadmiarowe przy starcie i po każdej kopii cyklicznej." />
    <CardContent><Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        <TextField select label="Zasada" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as BackupRetentionDto['mode'] })} sx={{ minWidth: 260 }}>
          <MenuItem value="OFF">Nie usuwaj automatycznie</MenuItem>
          <MenuItem value="KEEP_LAST">Zostaw określoną liczbę najnowszych</MenuItem>
          <MenuItem value="MAX_AGE">Usuwaj kopie starsze niż…</MenuItem>
        </TextField>
        {draft.mode === 'KEEP_LAST' && <TextField type="number" label="Liczba kopii" value={draft.keepLast} onChange={(e) => setDraft({ ...draft, keepLast: Math.round(Number(e.target.value)) })} inputProps={{ min: 1, max: 100 }} helperText="od 1 do 100" sx={{ width: 160 }} />}
        {draft.mode === 'MAX_AGE' && <TextField type="number" label="Dni" value={draft.maxAgeDays} onChange={(e) => setDraft({ ...draft, maxAgeDays: Math.round(Number(e.target.value)) })} inputProps={{ min: 7, max: 3650 }} helperText="od 7 do 3650 dni" sx={{ width: 160 }} />}
      </Stack>
      <Typography variant="body2" color="text.secondary">Najnowsza kopia i kopia demonstracyjna nigdy nie są usuwane. Dotyczy kopii w folderze aplikacji, także tych sprzed przywrócenia — nie dotyczy plików .tbbackup zapisanych gdzie indziej.</Typography>
      {draft.mode !== 'OFF' && valid && (toDelete.length
        ? <Alert severity="warning">Według tej zasady do usunięcia: <b>{toDelete.length}</b> {toDelete.length === 1 ? 'kopia' : 'kopii'} (najstarsza z {formatDateISO(toDelete[toDelete.length - 1]!.createdAt)}, razem {(toDelete.reduce((n, b) => n + b.sizeBytes, 0) / 1048576).toFixed(1)} MB).</Alert>
        : <Alert severity="info">Według tej zasady nie ma teraz nic do usunięcia.</Alert>)}
      {!valid && <Alert severity="error">Sprawdź liczbę kopii (1–100) lub liczbę dni (7–3650).</Alert>}
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Button variant="contained" disableElevation disabled={!valid || save.isLoading || (!changed && !toDelete.length)} onClick={submit}>{save.isLoading ? 'Zapisuję…' : changed ? 'Zapisz zasadę' : 'Usuń teraz'}</Button>
        {save.isSuccess && <Typography variant="body2" color="success.main">Zapisano{save.data?.deleted.length ? ` · usunięto ${save.data.deleted.length}` : ''}.</Typography>}
      </Stack>
      {save.isError && <Alert severity="error">{save.error.message}</Alert>}
    </Stack></CardContent>
  </Card>;
}
