// Dodawanie reguły w jednym rzędzie: wzorzec, gdzie szukać, kategoria z wyszukiwaniem, „Dodaj”.
// Typ dopasowania i priorytet są pod „Więcej opcji”. Pod rzędem: podgląd trafień i ostrzeżenie o duplikacie.
import { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { CategorizationRuleDto, CategoryDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { findDuplicatesOf } from './ruleIssues';

type Field = CategorizationRuleDto['field'];
type MatchType = CategorizationRuleDto['matchType'];
export type RuleFieldSelection = Field | 'COUNTERPARTY_AND_DESCRIPTION';

export function RuleAddRow({ pattern, setPattern, fieldSelection, setFieldSelection, matchType, setMatchType, priority, setPriority, categoryId, setCategoryId, categories, rules, fieldLabels, matchTypeLabels, saving, onAdd }: {
  pattern: string; setPattern: (v: string) => void;
  fieldSelection: RuleFieldSelection; setFieldSelection: (v: RuleFieldSelection) => void;
  matchType: MatchType; setMatchType: (v: MatchType) => void;
  priority: string; setPriority: (v: string) => void;
  categoryId: string; setCategoryId: (v: string) => void;
  categories: CategoryDto[]; rules: CategorizationRuleDto[];
  fieldLabels: Record<string, string>; matchTypeLabels: Record<string, string>;
  saving: boolean; onAdd: (fields: Field[]) => void;
}): JSX.Element {
  const [more, setMore] = useState(matchType !== 'CONTAINS' || priority !== '100');
  const fields: Field[] = fieldSelection === 'COUNTERPARTY_AND_DESCRIPTION' ? ['COUNTERPARTY', 'DESCRIPTION'] : [fieldSelection];
  const [debounced, setDebounced] = useState({ pattern, matchType, fields: fields.join(','), categoryId });
  useEffect(() => { const t = window.setTimeout(() => setDebounced({ pattern, matchType, fields: fields.join(','), categoryId }), 350); return () => window.clearTimeout(t); }, [pattern, matchType, fields.join(','), categoryId]);
  const previewFields = debounced.fields.split(',') as Field[];
  const enabled = debounced.pattern.trim().length > 0;
  const previewA = trpc.finance.previewCategorizationRule.useQuery({ field: previewFields[0]!, matchType: debounced.matchType, pattern: debounced.pattern, categoryId: debounced.categoryId || null }, { enabled, retry: false, keepPreviousData: true });
  const previewB = trpc.finance.previewCategorizationRule.useQuery({ field: previewFields[1] ?? previewFields[0]!, matchType: debounced.matchType, pattern: debounced.pattern, categoryId: debounced.categoryId || null }, { enabled: enabled && previewFields.length > 1, retry: false, keepPreviousData: true });
  const options = categories.filter((c) => c.isActive || c.id === categoryId);
  const selected = options.find((c) => c.id === categoryId) ?? null;
  const duplicates = findDuplicatesOf({ fields, matchType, pattern }, rules);
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  const previewText = (() => {
    if (!pattern.trim()) return null;
    const error = previewA.error ?? previewB.error;
    if (error) return <Typography variant="body2" color="error.main">{error.message}</Typography>;
    const parts = previewFields.length > 1 ? [previewA.data, previewB.data] : [previewA.data];
    const stale = debounced.pattern !== pattern || debounced.matchType !== matchType || debounced.fields !== fields.join(',') || previewA.isFetching || previewB.isFetching;
    if (stale || parts.some((p) => !p)) return <Typography variant="body2" color="text.secondary">Sprawdzam transakcje…</Typography>;
    const label = (i: number) => previewFields.length > 1 ? `${fieldLabels[previewFields[i]!] ?? previewFields[i]}: ` : '';
    return <Typography variant="body2" color={parts.every((p) => p!.matchCount === 0) ? 'warning.main' : 'text.secondary'} data-rule-add-preview>
      Pasuje — {parts.map((p, i) => `${label(i)}${p!.matchCount} transakcji${p!.uncategorizedCount ? ` (${p!.uncategorizedCount} bez kategorii)` : ''}`).join(' · ')}
      {parts.every((p) => p!.matchCount === 0) ? '. Sprawdź pisownię albo pole.' : '.'}
    </Typography>;
  })();
  return <Stack spacing={1} data-rule-add-row>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(180px, 1.4fr) minmax(200px, 1.2fr) minmax(200px, 1.4fr) auto auto' }, gap: 1.5, alignItems: 'start' }}>
      <TextField label="Wzorzec" placeholder="np. BIEDRONKA" value={pattern} onChange={(e) => setPattern(e.target.value)} size="small" />
      <TextField select label="Gdzie szukać" value={fieldSelection} onChange={(e) => setFieldSelection(e.target.value as RuleFieldSelection)} size="small">
        <MenuItem value="COUNTERPARTY_AND_DESCRIPTION">Odbiorca/Nadawca oraz Tytuł/Opis</MenuItem>
        {Object.entries(fieldLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>
      <Autocomplete size="small" options={options} value={selected} onChange={(_, c) => setCategoryId(c?.id ?? '')} getOptionLabel={(c) => c.name} isOptionEqualToValue={(a, b) => a.id === b.id}
        renderInput={(params) => <TextField {...params} label="Kategoria" placeholder="Szukaj kategorii" />} />
      <Button variant="contained" disabled={!pattern.trim() || !categoryId || saving} onClick={() => onAdd(fields)} sx={{ whiteSpace: 'nowrap' }}>Dodaj regułę</Button>
      <Button size="small" onClick={() => setMore((v) => !v)} sx={{ whiteSpace: 'nowrap', alignSelf: 'center' }}>{more ? 'Mniej opcji' : 'Więcej opcji'}</Button>
    </Box>
    {more && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
      <TextField select label="Jak dopasować" value={matchType} onChange={(e) => setMatchType(e.target.value as MatchType)} size="small" sx={{ minWidth: 220 }} helperText={matchType === 'REGEX' ? 'Zaawansowany wzorzec, np. ^NETFLIX.*PL$.' : undefined}>
        {Object.entries(matchTypeLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>
      <TextField label="Priorytet" type="number" value={priority} onChange={(e) => setPriority(e.target.value)} size="small" sx={{ width: 140 }} helperText="Mniejsza liczba wygrywa." />
    </Stack>}
    {previewText}
    {duplicates.length > 0 && <Alert severity="warning" sx={{ py: 0 }}>Taki wzorzec już jest: {duplicates.map((d) => `${fieldLabels[d.field] ?? d.field} → ${categoryName(d.categoryId)}`).join(', ')}. {duplicates.some((d) => d.categoryId !== categoryId) ? 'Z inną kategorią to konflikt — wygra reguła z niższym priorytetem.' : 'Dodanie utworzy duplikat.'}</Alert>}
  </Stack>;
}
