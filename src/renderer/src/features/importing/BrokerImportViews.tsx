import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, Chip, Divider, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type { BrokerAutofillRuleDto, BrokerTradeImportMappingDto, BrokerTradeImportPreviewDto, BrokerTradeImportResultDto } from '@shared/contracts';
import { TableActionButton } from '../../ui/tableTools';

type MappingField = 'executedAt' | 'ticker' | 'instrumentName' | 'isin' | 'instrumentType' | 'providerSymbol' | 'exchange' | 'side' | 'quantity' | 'price' | 'commission' | 'tax' | 'currency';
import { formatDateISO, formatMoney } from '../../lib/format';

export function BrokerImportMappingEditor({ preview, mapping, onChange }: { preview: BrokerTradeImportPreviewDto; mapping: BrokerTradeImportPreviewDto['mapping']; onChange: (mapping: BrokerTradeImportPreviewDto['mapping']) => void }): JSX.Element {
  const fields: Array<{ key: MappingField; label: string; required?: boolean }> = [
    { key: 'executedAt', label: 'Data transakcji', required: true },
    { key: 'ticker', label: 'Ticker' },
    { key: 'instrumentName', label: 'Nazwa instrumentu' },
    { key: 'isin', label: 'ISIN' },
    { key: 'instrumentType', label: 'Typ instrumentu' },
    { key: 'providerSymbol', label: 'Symbol dostawcy' },
    { key: 'exchange', label: 'Giełda' },
    { key: 'side', label: 'Kupno/sprzedaż', required: true },
    { key: 'quantity', label: 'Ilość', required: true },
    { key: 'price', label: 'Cena', required: true },
    { key: 'commission', label: 'Prowizja' },
    { key: 'tax', label: 'Podatek' },
    { key: 'currency', label: 'Waluta' }
  ];
  const current: Partial<BrokerTradeImportMappingDto> = mapping ?? {};
  const setField = (key: MappingField, value: string): void => {
    const defaults = { ...current.defaults };
    if (value === '__MANUAL__') defaults[key] = defaults[key] ?? '';
    else if (key !== 'ticker' || !value) delete defaults[key];
    onChange({ ...current, [key]: value === '__MANUAL__' ? '' : value, defaults } as BrokerTradeImportMappingDto);
  };

  return (
    <Card variant="outlined">
      <CardHeader title="Mapowanie kolumn brokera" subheader="Wskaż kolumnę albo wybierz „Wpisz ręcznie”. Wpisana wartość dotyczy wszystkich wierszy pliku. Mapowanie zostanie zapisane dla wybranego rachunku." />
      <CardContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: 2 }}>
          {fields.map((field) => (
            <Stack key={field.key} spacing={1.5} sx={{ minWidth: 0 }}>
            <TextField select label={`${field.label}${field.required ? ' *' : ''}`} value={Object.prototype.hasOwnProperty.call(current.defaults ?? {}, field.key) && !current[field.key] ? '__MANUAL__' : (current[field.key] ?? '')} onChange={(event) => setField(field.key, event.target.value)} size="small">
              <MenuItem value="">brak</MenuItem>
              <MenuItem value="__MANUAL__">Wpisz ręcznie</MenuItem>
              {preview.columns.map((column) => <MenuItem key={column} value={column}>{column}</MenuItem>)}
            </TextField>
            {Object.prototype.hasOwnProperty.call(current.defaults ?? {}, field.key) && !current[field.key] && <TextField size="small" label={`Wartość: ${field.label}`} value={current.defaults?.[field.key] ?? ''} onChange={(event) => onChange({ ...current, defaults: { ...current.defaults, [field.key]: event.target.value } } as BrokerTradeImportMappingDto)} helperText={field.key === 'side' ? 'BUY = kupno, SELL = sprzedaż' : field.key === 'executedAt' ? 'Data w formacie RRRR-MM-DD' : field.key === 'ticker' ? 'Dla wszystkich wierszy; pojedyncze zmienisz w podglądzie.' : 'Ta sama wartość we wszystkich wierszach.'} />}
            </Stack>
          ))}
        </Box>
        {current.side && <SideValuesEditor column={current.side} values={preview.columnValues?.[current.side] ?? []} mapping={current} onChange={(next) => onChange(next as BrokerTradeImportMappingDto)} />}
        <Divider sx={{ my: 2.5 }} />
        <BrokerAutofillEditor columns={preview.columns} mapping={current} onChange={(next) => onChange(next as BrokerTradeImportMappingDto)} />
      </CardContent>
    </Card>
  );
}

const SIGN_VALUES = ['+', '-'];
const isNumberish = (v: string) => /^[-+(]?\s*\d[\d\s.,]*\)?-?$/.test(v.trim());

/** Co oznaczają wartości w kolumnie „Kupno/sprzedaż”: np. „+” = kupno, „-” = sprzedaż, „K” = kupno. */
function SideValuesEditor({ column, values, mapping, onChange }: { column: string; values: string[]; mapping: Partial<BrokerTradeImportMappingDto>; onChange: (m: Partial<BrokerTradeImportMappingDto>) => void }): JSX.Element {
  const dict = mapping.sideValues ?? [];
  const numeric = values.length > 0 && values.every(isNumberish);
  const texts = numeric ? [] : values.filter((v) => !SIGN_VALUES.includes(v.trim()));
  const shown = [...new Set([...SIGN_VALUES, ...texts, ...dict.map((d) => d.value)])];
  const [custom, setCustom] = useState('');
  const sideOf = (value: string) => dict.find((d) => d.value === value)?.side ?? '';
  const setSide = (value: string, side: string) => onChange({ ...mapping, sideValues: [...dict.filter((d) => d.value !== value), ...(side ? [{ value, side: side as 'BUY' | 'SELL' }] : [])] });
  const label = (v: string) => v === '+' ? (numeric ? '+ (liczby dodatnie)' : '+') : v === '-' ? (numeric ? '− (liczby ujemne)' : '−') : `„${v}”`;
  return <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider' }} data-side-values>
    <Typography variant="body2" fontWeight={650}>Co oznaczają wartości w kolumnie „{column}”</Typography>
    <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>Przypisz kupno lub sprzedaż. „+” i „−” obejmują też liczby dodatnie i ujemne. Bez przypisania rozpoznajemy słowa typu BUY, SELL, kupno, sprzedaż.</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0,1fr))', lg: 'repeat(4, minmax(0,1fr))' }, gap: 1.25 }}>
      {shown.map((v) => <TextField key={v} select size="small" label={label(v)} value={sideOf(v)} onChange={(e) => setSide(v, e.target.value)}>
        <MenuItem value="">rozpoznaj samodzielnie</MenuItem><MenuItem value="BUY">kupno (BUY)</MenuItem><MenuItem value="SELL">sprzedaż (SELL)</MenuItem>
      </TextField>)}
      <Stack direction="row" spacing={1}><TextField size="small" label="Inna wartość" value={custom} onChange={(e) => setCustom(e.target.value)} sx={{ flex: 1 }} /><Button size="small" disabled={!custom.trim() || shown.includes(custom.trim())} onClick={() => { setSide(custom.trim(), 'BUY'); setCustom(''); }}>Dodaj</Button></Stack>
    </Box>
  </Box>;
}

/** Gdy plik nie ma tickera lub operacji: reguły konta, operacja ze znaku kwoty, dopasowanie instrumentów. Zapisuje się w profilu rachunku. */
function BrokerAutofillEditor({ columns, mapping, onChange }: { columns: string[]; mapping: Partial<BrokerTradeImportMappingDto>; onChange: (mapping: Partial<BrokerTradeImportMappingDto>) => void }): JSX.Element {
  const rules = mapping.rules ?? [];
  const [draft, setDraft] = useState<BrokerAutofillRuleDto>({ contains: '', column: '', ticker: '', side: null });
  const setRules = (next: BrokerAutofillRuleDto[]) => onChange({ ...mapping, rules: next });
  const canAdd = draft.contains.trim() && (draft.ticker?.trim() || draft.side);
  return <Stack spacing={2} data-broker-autofill>
    <Stack direction="row" spacing={1} alignItems="center"><AutoFixHighOutlinedIcon fontSize="small" color="primary" /><Typography fontWeight={650}>Automatyczne uzupełnianie</Typography></Stack>
    <Typography variant="body2" color="text.secondary">Dla plików bez tickera albo bez kolumny kupno/sprzedaż. Kolejność: wartość z pliku → reguła → znak kwoty → wartość wpisana ręcznie → dopasowanie do instrumentów w aplikacji. Uzupełnione pola są oznaczone w podglądzie.</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,1fr) minmax(0,1fr)' }, gap: 2 }}>
      <Stack direction="row" spacing={1.5}>
        <TextField select size="small" label="Operacja ze znaku kolumny" value={mapping.sideSign?.column ?? ''} onChange={(e) => onChange({ ...mapping, sideSign: e.target.value ? { column: e.target.value, negativeIs: mapping.sideSign?.negativeIs ?? 'BUY' } : null })} sx={{ flex: 1 }}>
          <MenuItem value="">nie używaj</MenuItem>
          {columns.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
        {mapping.sideSign?.column && <TextField select size="small" label="Wartość ujemna to" value={mapping.sideSign.negativeIs} onChange={(e) => onChange({ ...mapping, sideSign: { column: mapping.sideSign!.column, negativeIs: e.target.value as 'BUY' | 'SELL' } })} sx={{ width: 170 }}><MenuItem value="BUY">kupno (BUY)</MenuItem><MenuItem value="SELL">sprzedaż (SELL)</MenuItem></TextField>}
      </Stack>
      <FormControlLabel sx={{ alignItems: 'center' }} control={<Checkbox checked={mapping.matchInstruments !== false} onChange={(e) => onChange({ ...mapping, matchInstruments: e.target.checked })} />} label={<Typography variant="body2">Brakujący ticker dopasuj do instrumentów w aplikacji (ISIN albo nazwa; tylko jednoznacznie)</Typography>} />
    </Box>
    <Box>
      <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>Reguły tego rachunku</Typography>
      {rules.length > 0 && <Table size="small" sx={{ minWidth: 0, tableLayout: 'auto', mb: 1.5 }} data-autofill-rules><TableHead><TableRow><TableCell>Jeśli zawiera</TableCell><TableCell>W kolumnie</TableCell><TableCell>Ticker</TableCell><TableCell>Operacja</TableCell><TableCell /></TableRow></TableHead><TableBody>
        {rules.map((r, i) => <TableRow key={`${r.contains}-${i}`}><TableCell>„{r.contains}”</TableCell><TableCell>{r.column || 'dowolnej'}</TableCell><TableCell>{r.ticker || '—'}</TableCell><TableCell>{r.side === 'BUY' ? 'kupno' : r.side === 'SELL' ? 'sprzedaż' : '—'}</TableCell><TableCell align="right" sx={{ width: '1%' }}><TableActionButton label="Usuń regułę" icon={<DeleteOutlineIcon fontSize="small" />} color="error" onClick={() => setRules(rules.filter((_, j) => j !== i))} /></TableCell></TableRow>)}
      </TableBody></Table>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0,1.4fr) minmax(0,1fr) minmax(0,0.8fr) minmax(0,0.9fr) auto' }, gap: 1.5, alignItems: 'start' }}>
        <TextField size="small" label="Jeśli wiersz zawiera" placeholder="np. KUPNO albo Orlen" value={draft.contains} onChange={(e) => setDraft({ ...draft, contains: e.target.value })} />
        <TextField select size="small" label="W kolumnie" value={draft.column ?? ''} onChange={(e) => setDraft({ ...draft, column: e.target.value })}><MenuItem value="">dowolnej</MenuItem>{columns.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>
        <TextField size="small" label="Ustaw ticker" value={draft.ticker ?? ''} onChange={(e) => setDraft({ ...draft, ticker: e.target.value.toUpperCase() })} />
        <TextField select size="small" label="Ustaw operację" value={draft.side ?? ''} onChange={(e) => setDraft({ ...draft, side: (e.target.value || null) as 'BUY' | 'SELL' | null })}><MenuItem value="">bez zmian</MenuItem><MenuItem value="BUY">kupno (BUY)</MenuItem><MenuItem value="SELL">sprzedaż (SELL)</MenuItem></TextField>
        <Tooltip title={canAdd ? '' : 'Podaj tekst oraz ticker lub operację'}><span><Button variant="outlined" disabled={!canAdd} onClick={() => { setRules([...rules, { contains: draft.contains.trim(), column: draft.column || null, ticker: draft.ticker?.trim() || null, side: draft.side || null }]); setDraft({ contains: '', column: draft.column, ticker: '', side: null }); }}>Dodaj regułę</Button></span></Tooltip>
      </Box>
    </Box>
  </Stack>;
}

export function BrokerImportPreviewView({ preview, currency, mapping, onMappingChange }: { preview: BrokerTradeImportPreviewDto; currency: string; mapping?: BrokerTradeImportPreviewDto['mapping']; onMappingChange?: (m: BrokerTradeImportPreviewDto['mapping']) => void }): JSX.Element {
  const [onlyMissing, setOnlyMissing] = useState(false);
  const rowTickers = mapping?.rowTickers ?? {};
  const editable = Boolean(mapping && onMappingChange);
  const setRowTicker = (rowNumbers: number[], ticker: string) => { if (!mapping || !onMappingChange) return; const next = { ...rowTickers }; for (const n of rowNumbers) { if (ticker.trim()) next[String(n)] = ticker.trim().toUpperCase(); else delete next[String(n)]; } onMappingChange({ ...mapping, rowTickers: next }); };
  const effective = preview.rows.map((row) => { const typed = rowTickers[String(row.rowNumber)]; return typed ? { ...row, ticker: typed, errors: row.errors.filter((e) => e !== 'Brak tickera') } : row; });
  const missing = effective.filter((r) => r.errors.length).length;
  const visible = onlyMissing ? effective.filter((r) => r.errors.length) : effective;
  return (
    <Box>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <Chip size="small" color={preview.status === 'READY' ? 'success' : 'warning'} label={preview.status === 'READY' ? 'Gotowe' : 'Wymaga mapowania'} />
        <Chip size="small" variant="outlined" label={preview.parserName} />
        <Chip size="small" variant="outlined" label={`${preview.rows.length} wierszy podglądu`} />
        {preview.rows.some((r) => r.autofilled?.length) && <Chip size="small" color="info" variant="outlined" icon={<AutoFixHighOutlinedIcon />} label={`uzupełniono automatycznie: ${preview.rows.filter((r) => r.autofilled?.length).length}`} />}
      </Stack>
      {preview.errors.map((error) => <Alert key={error} severity="warning" sx={{ mb: 1 }}>{error}</Alert>)}
      {editable && preview.rows.length > 0 && <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 1.5 }}>
        <TextField size="small" label="Ticker dla wszystkich wierszy bez tickera" value={mapping?.defaults?.ticker ?? ''} onChange={(e) => onMappingChange!({ ...mapping!, defaults: { ...mapping!.defaults, ticker: e.target.value.toUpperCase() } })} helperText="Po zmianie kliknij Odśwież podgląd. Pojedynczy wiersz zmienisz w kolumnie Ticker." sx={{ minWidth: 300 }} data-global-ticker />
        <FormControlLabel sx={{ alignItems: 'center' }} control={<Checkbox checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />} label={<Typography variant="body2">Tylko wiersze z brakami ({missing})</Typography>} />
      </Stack>}
      {preview.rows.length > 0 && (
        <Box sx={{ maxHeight: 460, overflow: 'auto', border: 1, borderColor: 'divider', borderRadius: 2 }}>
        <Table size="small" stickyHeader sx={{ minWidth: 900, tableLayout: 'auto' }}>
          <TableHead>
            <TableRow>
              <TableCell>Wiersz</TableCell>
              <TableCell>Data</TableCell>
              <TableCell>Ticker</TableCell>
              <TableCell>Nazwa</TableCell>
              <TableCell>Operacja</TableCell>
              <TableCell align="right">Ilość</TableCell>
              <TableCell align="right">Cena</TableCell>
              <TableCell>Waluta</TableCell>
              <TableCell>Uwagi</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.map((row) => (
              <TableRow key={row.rowNumber} hover>
                <TableCell>{row.rowNumber}</TableCell>
                <TableCell>{row.executedAt ? formatDateISO(row.executedAt) : '-'}</TableCell>
                <TableCell sx={{ minWidth: 150 }}>{editable ? <RowTicker key={row.rowNumber + ":" + (rowTickers[String(row.rowNumber)] ?? "")} row={row} typed={rowTickers[String(row.rowNumber)] ?? ''} sameName={effective.filter((r) => r.rowNumber !== row.rowNumber && r.instrumentName && r.instrumentName === row.instrumentName && !rowTickers[String(r.rowNumber)]).map((r) => r.rowNumber)} onSet={setRowTicker} /> : row.ticker ?? '-'}{row.autofilled?.some((a) => a.startsWith('ticker')) && !rowTickers[String(row.rowNumber)] && <AutoMark text={row.autofilled.filter((a) => a.startsWith('ticker')).join(', ')} />}</TableCell>
                <TableCell>{row.instrumentName ?? '-'}</TableCell>
                <TableCell>{row.side ?? '-'}{row.autofilled?.some((a) => a.startsWith('operacja')) && <AutoMark text={row.autofilled.filter((a) => a.startsWith('operacja')).join(', ')} />}</TableCell>
                <TableCell align="right">{row.quantity ?? '-'}</TableCell>
                <TableCell align="right">{row.priceMinor ? formatMoney({ amountMinor: row.priceMinor, currency: row.currency ?? currency }) : '-'}</TableCell>
                <TableCell>{row.currency ?? currency}</TableCell>
                <TableCell sx={{ color: row.errors.length ? 'error.main' : 'text.secondary' }}>{row.errors.join(', ') || '-'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </Box>
      )}
      {(preview.totalRows ?? 0) > preview.rows.length && <Typography variant="caption" color="text.secondary">Podgląd pokazuje {preview.rows.length} z {preview.totalRows} wierszy; import obejmie wszystkie.</Typography>}
    </Box>
  );
}

export function BrokerImportResultView({ result, currency }: { result: BrokerTradeImportResultDto; currency: string }): JSX.Element {
  return (
    <Card variant="outlined">
      <CardHeader title="Wynik importu brokera" subheader={`Zaimportowano transakcji: ${result.importedTrades}, pominięto: ${result.skippedCount}`} />
      <CardContent>
        {result.errors.map((error) => <Alert key={error} severity="warning" sx={{ mb: 1 }}>{error}</Alert>)}
        {result.skippedRows.length === 0 && <Alert severity="success">Brak pominiętych wierszy.</Alert>}
        {result.skippedRows.length > 0 && result.importedTrades === 0 && <Alert severity="info" sx={{ mb: 2 }}>Nie dodano nowych transakcji. Plik albo wskazane wiersze były już wcześniej zaimportowane.</Alert>}
        {result.skippedRows.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Wiersz</TableCell>
                <TableCell>Ticker</TableCell>
                <TableCell>Powód</TableCell>
                <TableCell align="right">Cena</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {result.skippedRows.slice(0, 25).map((row) => (
                <TableRow key={`${row.rowNumber}-${row.reason}`}>
                  <TableCell>{row.rowNumber}</TableCell>
                  <TableCell>{row.ticker ?? '-'}</TableCell>
                  <TableCell>{row.reason}</TableCell>
                  <TableCell align="right">{row.priceMinor ? formatMoney({ amountMinor: row.priceMinor, currency: row.currency ?? currency }) : '-'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function AutoMark({ text }: { text: string }): JSX.Element {
  return <Tooltip title={`Uzupełnione automatycznie — ${text}`} arrow><AutoFixHighOutlinedIcon data-autofilled sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle', color: 'info.main' }} aria-label={`uzupełnione automatycznie: ${text}`} /></Tooltip>;
}

/** Ticker pojedynczego wiersza: pole do wpisania + „to samo dla innych wierszy o tej nazwie”. */
function RowTicker({ row, typed, sameName, onSet }: { row: { rowNumber: number; ticker: string | null; instrumentName: string | null }; typed: string; sameName: number[]; onSet: (rows: number[], ticker: string) => void }): JSX.Element {
  const [value, setValue] = useState(typed);
  return <Stack direction="row" spacing={0.5} alignItems="center">
    <TextField size="small" variant="standard" value={value} placeholder={row.ticker ?? 'wpisz'} onChange={(e) => setValue(e.target.value.toUpperCase())} onBlur={() => value !== typed && onSet([row.rowNumber], value)} onKeyDown={(e) => { if (e.key === 'Enter') onSet([row.rowNumber], value); }} inputProps={{ 'aria-label': `Ticker — wiersz ${row.rowNumber}`, style: { width: 80 } }} />
    {value && sameName.length > 0 && <Tooltip title={`Ustaw ${value} także dla ${sameName.length} innych wierszy „${row.instrumentName}”`} arrow><Button size="small" sx={{ minWidth: 0, px: 0.75 }} onClick={() => onSet([row.rowNumber, ...sameName], value)}>+{sameName.length}</Button></Tooltip>}
  </Stack>;
}
