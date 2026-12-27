// Edycja reguły kategoryzacji w oknie: pola reguły, opis priorytetu i podgląd, do ilu transakcji reguła pasuje.
import { useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import type { CategorizationRuleDto, CategoryDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { formatMoneyMinor } from '../../lib/format';

type Field = CategorizationRuleDto['field'];
type MatchType = CategorizationRuleDto['matchType'];

export type RuleDraft = { pattern: string; field: Field; matchType: MatchType; priority: string; categoryId: string; isEnabled: boolean };

export function RuleEditDialog({ open, draft, setDraft, categories, fieldLabels, matchTypeLabels, saving, error, onSave, onClose }: {
  open: boolean;
  draft: RuleDraft;
  setDraft: (patch: Partial<RuleDraft>) => void;
  categories: CategoryDto[];
  fieldLabels: Record<string, string>;
  matchTypeLabels: Record<string, string>;
  saving: boolean;
  error: string | null;
  onSave: () => void;
  onClose: () => void;
}): JSX.Element {
  // Podgląd liczony po krótkiej przerwie w pisaniu, żeby nie przeszukiwać transakcji przy każdym znaku.
  const [debounced, setDebounced] = useState(draft);
  useEffect(() => { const t = window.setTimeout(() => setDebounced(draft), 300); return () => window.clearTimeout(t); }, [draft]);
  const preview = trpc.finance.previewCategorizationRule.useQuery(
    { field: debounced.field, matchType: debounced.matchType, pattern: debounced.pattern, categoryId: debounced.categoryId || null },
    { enabled: open && debounced.pattern.trim().length > 0, retry: false, keepPreviousData: true }
  );
  const options = categories.filter((c) => c.isActive || c.id === draft.categoryId);
  const categoryName = (id: string | null) => (id ? categories.find((c) => c.id === id)?.name ?? '—' : 'Bez kategorii');
  const missing = !draft.pattern.trim() ? 'Wpisz wzorzec.' : !draft.categoryId ? 'Wybierz kategorię.' : null;
  const p = preview.data;

  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" data-rule-edit-dialog>
    <DialogTitle>Edytuj regułę</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 0.5 }}>
        <TextField label="Wzorzec" value={draft.pattern} onChange={(e) => setDraft({ pattern: e.target.value })} size="small" fullWidth autoFocus
          helperText={draft.matchType === 'REGEX' ? 'Wyrażenie regularne: wielkość liter bez znaczenia, polskie znaki mają znaczenie.' : 'Wielkość liter i polskie znaki bez znaczenia.'} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField select label="Gdzie szukać" value={draft.field} onChange={(e) => setDraft({ field: e.target.value as Field })} size="small">
            {Object.entries(fieldLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <TextField select label="Jak dopasować" value={draft.matchType} onChange={(e) => setDraft({ matchType: e.target.value as MatchType })} size="small">
            {Object.entries(matchTypeLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <TextField select label="Kategoria" value={draft.categoryId} onChange={(e) => setDraft({ categoryId: e.target.value })} size="small">
            {options.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
          </TextField>
          <TextField label="Priorytet" type="number" value={draft.priority} onChange={(e) => setDraft({ priority: e.target.value })} size="small"
            helperText="Mniejsza liczba wygrywa, gdy pasuje kilka reguł." />
        </Box>
        <FormControlLabel control={<Switch checked={draft.isEnabled} onChange={(e) => setDraft({ isEnabled: e.target.checked })} />} label={draft.isEnabled ? 'Reguła aktywna' : 'Reguła wyłączona'} />

        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }} data-rule-preview>
          <Typography variant="body2" fontWeight={650}>Podgląd</Typography>
          {!draft.pattern.trim() ? <Typography variant="body2" color="text.secondary">Wpisz wzorzec, aby zobaczyć pasujące transakcje.</Typography>
            : preview.error ? <Typography variant="body2" color="error.main">{preview.error.message}</Typography>
            : !p ? <Typography variant="body2" color="text.secondary">Sprawdzam transakcje…</Typography>
            : <>
              <Typography variant="body2">
                Pasuje do <b>{p.matchCount}</b> {p.matchCount === 1 ? 'transakcji' : 'transakcji'}{p.scanned >= 20000 ? ' (z ostatnich 20 000)' : ''}.
                {p.uncategorizedCount > 0 ? <> Bez kategorii: <b>{p.uncategorizedCount}</b> — „Zastosuj” przypisze im „{categoryName(draft.categoryId || null)}”.</> : null}
              </Typography>
              {p.otherCategoryCount > 0 && <Typography variant="caption" color="text.secondary" display="block">{p.otherCategoryCount} pasujących ma już inną kategorię — reguła ich nie zmieni.</Typography>}
              {p.matchCount === 0 && <Typography variant="caption" color="warning.main" display="block">Żadna transakcja nie pasuje — sprawdź pisownię, pole lub typ dopasowania.</Typography>}
              <Stack spacing={0.25} sx={{ mt: 1 }}>
                {p.examples.map((ex) => <Stack key={ex.id} direction="row" gap={1} sx={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                  <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{ex.bookingDate}</Typography>
                  <Typography variant="caption" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ex.label}>{ex.label}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>{categoryName(ex.categoryId)}</Typography>
                  <Typography variant="caption" sx={{ flexShrink: 0 }}>{formatMoneyMinor(ex.amountMinor, ex.currency)}</Typography>
                </Stack>)}
              </Stack>
            </>}
        </Box>
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      {missing && <Typography variant="caption" color="warning.main" sx={{ mr: 'auto', pl: 1 }}>{missing}</Typography>}
      <Button onClick={onClose}>Anuluj</Button>
      <Button variant="contained" disabled={!!missing || saving} onClick={onSave}>Zapisz</Button>
    </DialogActions>
  </Dialog>;
}
