import { useState } from 'react';
import { Alert, Button, MenuItem, Stack, TextField } from '@mui/material';
import type { ImportColumnMappingDto, ImportFileFormatDto } from '@shared/contracts';
import { trpc } from '../../trpc';

export function SavedParsersPanel({ accountId, format, mapping, onSelect }: { accountId: string; format?: ImportFileFormatDto; mapping: ImportColumnMappingDto | null; onSelect: (name: string, mapping: ImportColumnMappingDto) => void }): JSX.Element {
  const [name, setName] = useState('');
  const utils = trpc.useContext();
  const parsers = trpc.banking.listSavedParsers.useQuery({ accountId }, { enabled: !!accountId });
  const save = trpc.banking.saveParser.useMutation({ onSuccess: () => { void utils.banking.listSavedParsers.invalidate(); if (mapping) onSelect(name.trim(), mapping); } });
  const select = trpc.banking.selectParser.useMutation({ onSuccess: parser => { setName(parser.name); onSelect(parser.name, parser.mapping); void utils.banking.listSavedParsers.invalidate(); } });
  const ready = mapping && mapping.operationDate && mapping.description && (mapping.amount || mapping.debit || mapping.credit);
  return <Stack spacing={1.5}>
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} useFlexGap flexWrap="wrap">
      <TextField select size="small" label="Zapisane parsery tego konta" value="" onChange={e => select.mutate({ accountId, id: e.target.value })} sx={{ minWidth: 240 }} disabled={select.isLoading}>
        <MenuItem value="">Wybierz parser</MenuItem>
        {(parsers.data ?? []).filter(p => !format || p.format === format).map(p => <MenuItem key={p.id} value={p.id}>{p.name} · {p.format}{p.isDefault ? ' · domyślny' : ''}</MenuItem>)}
      </TextField>
      <TextField size="small" label="Nazwa własnego parsera" value={name} onChange={e => setName(e.target.value)} inputProps={{ maxLength: 80 }} />
      <Button variant="outlined" disabled={!ready || !format || !name.trim() || save.isLoading} onClick={() => { if (mapping && format) save.mutate({ accountId, profileName: name.trim(), format, mapping }); }}>Zapisz parser</Button>
    </Stack>
    {save.isSuccess && <Alert severity="success">Parser zapisany. Możesz go wybrać przy kolejnym imporcie na tym koncie.</Alert>}
    {(save.error || select.error) && <Alert severity="error">{save.error?.message || select.error?.message}</Alert>}
  </Stack>;
}
