import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { Box, Button, IconButton, MenuItem, Stack, TableCell, TextField, Tooltip } from '@mui/material';

export type SortDir = 'asc' | 'desc';
export type TableCellValue = string | number;
export type ColumnDef<K extends string> = { key: K; label: string };
export type ColumnFilterState = { values: string[]; search: string; from: string; to: string };

export function usePersistentVisibleColumns<K extends string>(storageKey: string, columns: Array<ColumnDef<K>>): [K[], (value: K[]) => void] {
  const available = columns.map((column) => column.key);
  const [value, setValue] = useState<K[]>(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]') as unknown;
      if (!Array.isArray(stored)) return available;
      const valid = stored.filter((key): key is K => typeof key === 'string' && available.includes(key as K));
      return valid.length > 0 ? valid : available;
    } catch {
      return available;
    }
  });
  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify(value));
  }, [storageKey, value]);
  return [value, setValue];
}

export function ColumnVisibilityControl<K extends string>({ columns, value, onChange }: { columns: Array<ColumnDef<K>>; value: K[]; onChange: (value: K[]) => void }): JSX.Element {
  return (
    <TextField
      select
      label="Kolumny"
      value={value}
      onChange={(e) => {
        const next = typeof e.target.value === 'string' ? e.target.value.split(',') as K[] : e.target.value as K[];
        onChange(next.length > 0 ? next : columns.map((column) => column.key));
      }}
      size="small"
      SelectProps={{ multiple: true, renderValue: (selected) => `${(selected as K[]).length}/${columns.length}` }}
      sx={{ width: 122 }}
    >
      {columns.map((column) => <MenuItem key={column.key} value={column.key}>{column.label}</MenuItem>)}
    </TextField>
  );
}

export function TableActionButton({ label, icon, color = 'inherit', disabled, onClick }: { label: string; icon: ReactNode; color?: 'inherit' | 'primary' | 'secondary' | 'success' | 'error' | 'info' | 'warning'; disabled?: boolean; onClick: () => void }): JSX.Element {
  return (
    <Tooltip title={label}>
      <span>
        <IconButton size="small" color={color} disabled={disabled} onClick={onClick} aria-label={label}>
          {icon}
        </IconButton>
      </span>
    </Tooltip>
  );
}

export function FilterHeader({ label, field, value, options, sortKey, sortDir, onFilter, onSort, align, compact = true, width }: { label: string; field: string; value: string; options: string[]; sortKey: string; sortDir: SortDir; onFilter: (field: string, value: string) => void; onSort: (field: string) => void; align?: 'left' | 'right' | 'center'; compact?: boolean; /** Szerokość kolumny w tabeli o stałym układzie (np. szersza kategoria). */ width?: number }): JSX.Element {
  const activeSort = sortKey === field;
  const [filter, setLocalFilter] = useState<ColumnFilterState>(() => parseColumnFilter(value));
  const [, startTransition] = useTransition();
  useEffect(() => {
    setLocalFilter(parseColumnFilter(value));
  }, [value]);
  const isDate = isDateFilterField(field);
  const fieldMinWidth = compact ? (isDate ? 132 : align === 'right' ? 136 : 132) : isDate ? 148 : align === 'right' ? 164 : 148;
  const setFilter = (patch: Partial<ColumnFilterState>): void => {
    const nextFilter = { ...filter, ...patch };
    setLocalFilter(nextFilter);
    startTransition(() => onFilter(field, encodeColumnFilter(nextFilter)));
  };
  const selectOptions = Array.from(new Set([...filter.values, ...options].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }));
  const setSelectValues = (rawValue: string | string[]): void => {
    const values = Array.isArray(rawValue) ? rawValue : rawValue.split(',');
    setFilter({ values: values.includes('__ALL__') ? [] : values.filter((item) => item !== '__ALL__') });
  };
  return (
    <TableCell align={align} sx={{ minWidth: fieldMinWidth, ...(width ? { width } : {}), overflow: 'hidden!important', boxSizing: 'border-box' }}>
      <Stack spacing={1.5} alignItems="stretch" sx={{ width: '100%', minWidth: 0 }}>
        <Button size="small" variant={activeSort ? 'contained' : 'text'} onClick={() => onSort(field)} sx={{ justifyContent: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start', px: 1, minWidth: 0, minHeight: 28, maxWidth: '100%', fontSize: 12, whiteSpace: 'normal', lineHeight: 1.4, overflowWrap: 'anywhere' }}>
          {label}{activeSort ? ` ${sortDir === 'asc' ? '↑' : '↓'}` : ''}
        </Button>
        {isDate ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: compact ? 1.5 : 2, width: '100%', minWidth: 0 }}>
            <TextField fullWidth label="Od" type="date" value={filter.from} onChange={(e) => setFilter({ from: e.target.value })} InputLabelProps={{ shrink: true }} />
            <TextField fullWidth label="Do" type="date" value={filter.to} onChange={(e) => setFilter({ to: e.target.value })} InputLabelProps={{ shrink: true }} />
          </Box>
        ) : (
          <>
            <TextField fullWidth label="Szukaj" value={filter.search} onChange={(e) => setFilter({ search: e.target.value })} />
            <TextField fullWidth select label="Wybierz" value={filter.values} onChange={(e) => setSelectValues(e.target.value as string | string[])} SelectProps={{ multiple: true, renderValue: (selected) => (selected as string[]).join(', ') || 'Wszystkie' }}>
              <MenuItem value="__ALL__">Wszystkie</MenuItem>
              {selectOptions.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
            </TextField>
          </>
        )}
      </Stack>
    </TableCell>
  );
}

export function ProfitLossSignFilterHeader({ value, sortKey, sortDir, onFilter, onSort }: { value: string; sortKey: string; sortDir: SortDir; onFilter: (field: string, value: string) => void; onSort: (field: string) => void }): JSX.Element {
  const field = 'profitLoss';
  const activeSort = sortKey === field;
  const [filter, setLocalFilter] = useState<ColumnFilterState>(() => parseColumnFilter(value));
  const [, startTransition] = useTransition();
  useEffect(() => {
    setLocalFilter(parseColumnFilter(value));
  }, [value]);
  const setValues = (values: string[]): void => {
    const nextFilter = { ...filter, values };
    setLocalFilter(nextFilter);
    startTransition(() => onFilter(field, encodeColumnFilter(nextFilter)));
  };
  return (
    <TableCell align="right" sx={{ minWidth: 150 }}>
      <Stack spacing={0.75} alignItems="flex-end">
        <Button size="small" variant={activeSort ? 'contained' : 'text'} onClick={() => onSort(field)} sx={{ justifyContent: 'flex-end', px: 0.6, minWidth: 0, minHeight: 28, fontSize: 11 }}>
          Wynik{activeSort ? ` ${sortDir === 'asc' ? '↑' : '↓'}` : ''}
        </Button>
        <TextField select label="Wybierz" value={filter.values} onChange={(e) => setValues(typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value)} SelectProps={{ multiple: true, renderValue: (selected) => (selected as string[]).map((item) => item === 'NEGATIVE' ? 'Ujemny' : 'Dodatni').join(', ') || 'Wszystkie' }} sx={{ minWidth: 154 }}>
          <MenuItem value="NEGATIVE">Ujemny</MenuItem>
          <MenuItem value="POSITIVE">Dodatni</MenuItem>
        </TextField>
      </Stack>
    </TableCell>
  );
}

export function ReturnPctRangeFilterHeader({ value, sortKey, sortDir, onFilter, onSort }: { value: string; sortKey: string; sortDir: SortDir; onFilter: (field: string, value: string) => void; onSort: (field: string) => void }): JSX.Element {
  const field = 'returnPct';
  const activeSort = sortKey === field;
  const [filter, setLocalFilter] = useState<ColumnFilterState>(() => parseColumnFilter(value));
  const [, startTransition] = useTransition();
  useEffect(() => {
    setLocalFilter(parseColumnFilter(value));
  }, [value]);
  const setRange = (patch: Partial<Pick<ColumnFilterState, 'from' | 'to'>>): void => {
    const nextFilter = { ...filter, values: [], search: '', ...patch };
    setLocalFilter(nextFilter);
    startTransition(() => onFilter(field, encodeColumnFilter(nextFilter)));
  };
  return (
    <TableCell align="right" sx={{ minWidth: 112 }}>
      <Stack spacing={0.75} alignItems="flex-end">
        <Button size="small" variant={activeSort ? 'contained' : 'text'} onClick={() => onSort(field)} sx={{ justifyContent: 'flex-end', px: 0.6, minWidth: 0, minHeight: 28, fontSize: 11 }}>
          Stopa{activeSort ? ` ${sortDir === 'asc' ? '↑' : '↓'}` : ''}
        </Button>
        <Stack spacing={0.75}>
          <TextField label="Od %" type="number" value={filter.from} onChange={(e) => setRange({ from: e.target.value })} inputProps={{ step: 5 }} sx={{ width: 96 }} />
          <TextField label="Do %" type="number" value={filter.to} onChange={(e) => setRange({ to: e.target.value })} inputProps={{ step: 5 }} sx={{ width: 96 }} />
        </Stack>
      </Stack>
    </TableCell>
  );
}

export function parseColumnFilter(value: string): ColumnFilterState {
  if (!value) return { values: [], search: '', from: '', to: '' };
  try {
    const parsed = JSON.parse(value) as Partial<ColumnFilterState>;
    return {
      values: Array.isArray(parsed.values) ? parsed.values.map(String) : [],
      search: parsed.search ?? '',
      from: parsed.from ?? '',
      to: parsed.to ?? ''
    };
  } catch {
    return { values: value ? [value] : [], search: '', from: '', to: '' };
  }
}

export function encodeColumnFilter(value: ColumnFilterState): string {
  if (value.values.length === 0 && !value.search && !value.from && !value.to) return '';
  return JSON.stringify(value);
}

export function buildColumnOptions<T extends Record<string, unknown>, K extends string>(rows: T[], columns: Array<ColumnDef<K>>): Record<K, string[]> {
  return Object.fromEntries(columns.map((column) => [column.key, uniqueOptions(rows, column.key)])) as Record<K, string[]>;
}

export function matchesReturnPctRangeFilter(value: number, encodedFilter: string): boolean {
  const filter = parseColumnFilter(encodedFilter);
  const min = filter.from === '' ? null : Number(filter.from);
  const max = filter.to === '' ? null : Number(filter.to);
  if (min !== null && Number.isFinite(min) && value < min) return false;
  if (max !== null && Number.isFinite(max) && value > max) return false;
  return true;
}

export function matchesProfitLossSignFilter(valueMinor: number, encodedFilter: string): boolean {
  const selected = parseColumnFilter(encodedFilter).values;
  if (selected.length === 0) return true;
  return selected.some((value) => (value === 'NEGATIVE' && valueMinor < 0) || (value === 'POSITIVE' && valueMinor > 0));
}

export function filterSortRows<T extends Record<string, unknown>>(rows: T[], filters: Record<string, string>, sortKey: string, sortDir: SortDir, valueGetter: (row: T, key: string) => TableCellValue): T[] {
  const filtered = rows.filter((row) => Object.entries(filters).every(([key, filter]) => matchesColumnFilter(String(valueGetter(row, key) ?? ''), filter, key)));
  return [...filtered].sort((a, b) => compareCellValues(valueGetter(a, sortKey), valueGetter(b, sortKey), sortDir));
}

export function virtualWindow<T>(rows: T[], scrollTop: number, rowHeight: number, viewportHeight: number, overscan: number): { rows: T[]; topHeight: number; bottomHeight: number } {
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
  const end = Math.min(rows.length, start + visibleCount);
  return {
    rows: rows.slice(start, end),
    topHeight: start * rowHeight,
    bottomHeight: Math.max(0, (rows.length - end) * rowHeight)
  };
}

export function readCellValue(row: Record<string, unknown>, key: string): TableCellValue {
  const value = row[key];
  return typeof value === 'number' || typeof value === 'string' ? value : String(value ?? '');
}

export function toggleSort<T extends string>(current: { key: T | string; dir: SortDir }, key: T): { key: T; dir: SortDir } {
  return { key, dir: current.key === key && current.dir === 'asc' ? 'desc' : 'asc' };
}

function uniqueOptions<T extends Record<string, unknown>>(rows: T[], key: keyof T): string[] {
  return Array.from(new Set(rows.map((row) => String(row[key] ?? '')).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }));
}

function isDateFilterField(field: string): boolean {
  return ['date', 'openedAt', 'openTime', 'closeTime'].includes(field);
}

function matchesColumnFilter(cellValue: string, encodedFilter: string, key: string): boolean {
  const filter = parseColumnFilter(encodedFilter);
  if (filter.values.length > 0 && !filter.values.includes(cellValue)) return false;
  if (filter.search && !cellValue.toLowerCase().includes(filter.search.toLowerCase())) return false;
  if (isDateFilterField(key) && (filter.from || filter.to)) {
    const date = parseFilterDate(cellValue);
    if (!date) return false;
    const effectiveTo = filter.to || (filter.from ? todayIsoDate() : '');
    if (filter.from && date < filter.from) return false;
    if (effectiveTo && date > effectiveTo) return false;
  }
  return true;
}

function parseFilterDate(value: string): string | null {
  const raw = value.trim().toLocaleLowerCase('pl-PL');
  const normalized = raw.replace(/\./g, '');
  const iso = normalized.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (iso) return iso;
  const pl = raw.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})/);
  if (pl) return `${pl[3]}-${pl[2]!.padStart(2, '0')}-${pl[1]!.padStart(2, '0')}`;
  const polishMonths: Record<string, string> = {
    sty: '01', stycznia: '01', lut: '02', lutego: '02', mar: '03', marca: '03',
    kwi: '04', kwietnia: '04', maj: '05', maja: '05', cze: '06', czerwca: '06',
    lip: '07', lipca: '07', sie: '08', sierpnia: '08', wrz: '09', wrzesnia: '09',
    paź: '10', paz: '10', października: '10', pazdziernika: '10', lis: '11', listopada: '11',
    gru: '12', grudnia: '12'
  };
  const named = normalized.match(/^(\d{1,2})\s+([\p{L}]+)\s+(\d{4})/u);
  if (named) {
    const month = polishMonths[named[2]!];
    if (month) return `${named[3]}-${month}-${named[1]!.padStart(2, '0')}`;
  }
  return null;
}

function todayIsoDate(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function compareCellValues(a: TableCellValue, b: TableCellValue, dir: SortDir): number {
  const factor = dir === 'asc' ? 1 : -1;
  const dateA = typeof a === 'string' ? parseFilterDate(a) : null;
  const dateB = typeof b === 'string' ? parseFilterDate(b) : null;
  const value = dateA && dateB
    ? dateA.localeCompare(dateB)
    : typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), 'pl', { numeric: true });
  return value * factor;
}
