import { Alert,Stack,Typography } from '@mui/material';
import type { FxStatusDto } from '@shared/types/dto';

export function FxNotice({statuses}:{statuses:Array<FxStatusDto | undefined>}) {
  const warnings=[...new Set(statuses.flatMap(s=>s?.warnings ?? []))];
  const incomplete=statuses.some(s=>s && !s.complete);
  if (!warnings.length && !incomplete) return null;
  return <Stack spacing={1}>
    {(warnings.length>0 || incomplete) && <Alert severity="warning"><strong>{incomplete ? 'Podsumowanie niepełne' : 'Sprawdź daty kursów'}</strong>{warnings.map(w=><Typography variant="body2" key={w}>{w}</Typography>)}</Alert>}
  </Stack>;
}
