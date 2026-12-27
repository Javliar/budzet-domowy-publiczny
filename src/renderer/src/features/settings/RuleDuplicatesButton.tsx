import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import CleaningServicesOutlinedIcon from '@mui/icons-material/CleaningServicesOutlined';
import { useMemo, useState } from 'react';
import type { CategorizationRuleDto } from '@shared/contracts';
import { duplicateRuleRemovals } from '@shared/ruleDuplicates';
import { trpc } from '../../trpc';

/** Odmiana: 1 duplikat reguły, 2–4 duplikaty reguł, 5+ (i 12–14) duplikatów reguł. */
export function duplicateNoun(n: number): string {
  if (n === 1) return 'duplikat reguły';
  const last = n % 10, lastTwo = n % 100;
  return last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14) ? 'duplikaty reguł' : 'duplikatów reguł';
}

const wrapCell = { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', maxWidth: 'none', overflowWrap: 'anywhere' } as const;

/** Usuwa duplikaty reguł (ten sam wzorzec, pole, typ i kategoria). Najpierw pokazuje, co zniknie, a co zostaje. */
export function RuleDuplicatesButton({ rules, categoryNameById, fieldLabels, matchTypeLabels }: { rules: CategorizationRuleDto[]; categoryNameById: Map<string, string>; fieldLabels: Record<string, string>; matchTypeLabels: Record<string, string> }): JSX.Element {
  const [open, setOpen] = useState(false);
  const removals = useMemo(() => duplicateRuleRemovals(rules), [rules]);
  const utils = trpc.useContext();
  const remove = trpc.finance.deleteDuplicateCategorizationRules.useMutation({
    onSuccess: () => { void utils.finance.listCategorizationRules.invalidate(); void utils.finance.undoPoints.invalidate(); setOpen(false); }
  });
  const close = (): void => { if (!remove.isLoading) { setOpen(false); remove.reset(); } };
  return <>
    <Button variant="outlined" color="warning" startIcon={<CleaningServicesOutlinedIcon fontSize="small" />} disabled={!removals.length} onClick={() => setOpen(true)} sx={{ whiteSpace: 'nowrap' }} data-remove-duplicate-rules>
      {removals.length ? `Usuń duplikaty (${removals.length})` : 'Brak duplikatów'}
    </Button>
    {remove.isSuccess && !open && <Typography variant="body2" color="success.main" sx={{ whiteSpace: 'nowrap' }}>Usunięto {remove.data.deleted}</Typography>}
    <Dialog open={open} onClose={close} maxWidth="md" fullWidth>
      <DialogTitle>Usunąć {removals.length} {duplicateNoun(removals.length)}?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Duplikat to reguła z tym samym polem, typem dopasowania, wzorcem i kategorią co inna. Z każdej grupy zostaje jedna — włączona, z największą liczbą trafień. Reguły w konflikcie (inna kategoria) zostają bez zmian. Przed usunięciem zapiszemy punkt cofnięcia (przycisk „Cofnij”).
        </Typography>
        <Table size="small" sx={{ tableLayout: 'auto', minWidth: 0 }}>
          <TableHead><TableRow><TableCell sx={wrapCell}>Do usunięcia</TableCell><TableCell sx={wrapCell}>Kategoria</TableCell><TableCell sx={wrapCell} align="right">Trafienia</TableCell><TableCell sx={wrapCell}>Zostaje</TableCell></TableRow></TableHead>
          <TableBody>
            {removals.map(({ remove: r, keep }) => <TableRow key={r.id}>
              <TableCell sx={wrapCell}><Typography variant="body2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{r.pattern}</Typography><Typography variant="caption" color="text.secondary">{fieldLabels[r.field] ?? r.field} · {matchTypeLabels[r.matchType] ?? r.matchType}{r.isEnabled ? '' : ' · wyłączona'}</Typography></TableCell>
              <TableCell sx={wrapCell}>{categoryNameById.get(r.categoryId) ?? '—'}</TableCell>
              <TableCell sx={wrapCell} align="right">{r.hitCount}</TableCell>
              <TableCell sx={wrapCell}><Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{keep.pattern}</Typography><Typography variant="caption" color="text.secondary">{keep.hitCount} trafień{keep.isEnabled ? '' : ' · wyłączona'}</Typography></TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
        {remove.error && <Alert severity="error" sx={{ mt: 1.5 }}>{remove.error.message}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={remove.isLoading}>Anuluj</Button>
        <Button variant="contained" color="error" disabled={remove.isLoading || !removals.length} onClick={() => remove.mutate({ ids: removals.map((o) => o.remove.id) })}>Usuń {removals.length}</Button>
      </DialogActions>
    </Dialog>
  </>;
}
