import { useState } from 'react';
import { Alert, Button, MenuItem, Stack, TextField } from '@mui/material';
import { trpc } from '../trpc';

export function ListOrderControl({ kind, rows, onOrderChange }: { kind: 'categories' | 'rules'; rows: { id: string; name?: string; pattern?: string }[]; onOrderChange?: () => void }): JSX.Element {
  const [selected, setSelected] = useState('');
  const utils = trpc.useContext();
  const order = trpc.finance.displayOrder.useQuery(kind);
  const save = trpc.finance.saveDisplayOrder.useMutation({ onSuccess: async () => {
    onOrderChange?.();
    await Promise.all([utils.finance.displayOrder.invalidate(kind), utils.finance.listCategories.invalidate(), utils.finance.listCategorizationRules.invalidate()]);
  } });
  const move = (delta: number): void => {
    const ids = rows.map((row) => row.id);
    const index = ids.indexOf(selected);
    if (index < 0 || index + delta < 0 || index + delta >= ids.length) return;
    [ids[index], ids[index + delta]] = [ids[index + delta]!, ids[index]!];
    save.mutate({ key: kind, mode: 'MANUAL', ids });
  };
  const index = rows.findIndex((row) => row.id === selected);
  return <Stack spacing={1} sx={{ mb: 2 }}>
    <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
      <TextField select size="small" label="Kolejność listy" value={order.data?.mode ?? 'MANUAL'} disabled={save.isLoading} sx={{ minWidth: 180 }} onChange={(event) => save.mutate({ key: kind, mode: event.target.value as 'MANUAL' | 'ALPHA', ids: rows.map((row) => row.id) })}>
        <MenuItem value="MANUAL">Ręczna</MenuItem><MenuItem value="ALPHA">Alfabetyczna</MenuItem>
      </TextField>
      {order.data?.mode !== 'ALPHA' && <>
        <TextField select size="small" label="Przenieś na liście" value={index < 0 ? '' : selected} sx={{ minWidth: 220, maxWidth: 360 }} onChange={(event) => setSelected(event.target.value)}><MenuItem value="">Wybierz pozycję</MenuItem>{rows.map((row) => <MenuItem key={row.id} value={row.id}>{row.name ?? row.pattern}</MenuItem>)}</TextField>
        <Button disabled={index <= 0 || save.isLoading} onClick={() => move(-1)} aria-label="Przenieś w górę">↑ W górę</Button>
        <Button disabled={index < 0 || index >= rows.length - 1 || save.isLoading} onClick={() => move(1)} aria-label="Przenieś w dół">↓ W dół</Button>
      </>}
    </Stack>
    {kind === 'rules' && <Alert severity="info">Kolejność listy nie zmienia priorytetów dopasowania reguł.</Alert>}
    {save.error && <Alert severity="error">{save.error.message}</Alert>}
  </Stack>;
}
