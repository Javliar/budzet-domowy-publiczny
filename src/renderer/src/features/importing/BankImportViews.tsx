import { Alert, Box, Card, CardContent, CardHeader, Chip, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material';
import type { ImportPreviewDto, TransactionTypeDto } from '@shared/contracts';
import { formatDateISO, formatMoney } from '../../lib/format';

const TRANSACTION_TYPE_LABELS: Record<TransactionTypeDto, string> = {
  EXPENSE: 'Wydatek',
  INCOME: 'Przychód',
  TRANSFER: 'Transfer',
  CORRECTION: 'Korekta'
};

export type BankImportResult = {
  importedCount: number;
  skippedCount: number;
  skippedRows: Array<{ rowNumber: number; description: string | null; reason: string; amountMinor: string | null; currency: string | null }>;
};

export function ImportMappingEditor({ preview, mapping, onChange }: { preview: ImportPreviewDto; mapping: ImportPreviewDto['mapping']; onChange: (mapping: ImportPreviewDto['mapping']) => void }): JSX.Element {
  if (!mapping) return <Alert severity="warning">Nie wykryto mapowania. Wskaż wymagane kolumny ręcznie.</Alert>;
  const fields: Array<{ key: keyof NonNullable<ImportPreviewDto['mapping']>; label: string; required?: boolean }> = [
    { key: 'operationDate', label: 'Data operacji', required: true },
    { key: 'bookingDate', label: 'Data księgowania' },
    { key: 'description', label: 'Tytuł', required: true },
    { key: 'counterpartyName', label: 'Odbiorca / nadawca' },
    { key: 'transactionTitle', label: 'Tytuł transakcji' },
    { key: 'operationType', label: 'Typ operacji z banku' },
    { key: 'amount', label: 'Kwota', required: true },
    { key: 'debit', label: 'Obciążenie' },
    { key: 'credit', label: 'Uznanie' },
    { key: 'currency', label: 'Waluta' },
    { key: 'type', label: 'Typ' },
    { key: 'category', label: 'Kategoria' }
  ];
  const setField = (key: keyof NonNullable<ImportPreviewDto['mapping']>, value: string): void => {
    onChange({ ...mapping, [key]: value || null } as NonNullable<ImportPreviewDto['mapping']>);
  };
  return (
    <Card variant="outlined">
      <CardHeader title="Mapowanie kolumn" subheader="Wskaż, która kolumna z pliku odpowiada polom transakcji bankowej." />
      <CardContent>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: 2 }}>
          {fields.map((field) => (
            <TextField key={field.key} select label={`${field.label}${field.required ? ' *' : ''}`} value={(mapping[field.key] as string | null | undefined) ?? ''} onChange={(event) => setField(field.key, event.target.value)} size="small">
              <MenuItem value="">brak</MenuItem>
              {preview.columns.map((column) => <MenuItem key={column} value={column}>{column}</MenuItem>)}
            </TextField>
          ))}
        </Box>
      </CardContent>
    </Card>
  );
}

export function ImportPreviewView({ preview, currency }: { preview: ImportPreviewDto; currency: string }): JSX.Element {
  return (
    <Box>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        <Chip size="small" color={preview.status === 'READY' ? 'success' : 'warning'} label={preview.status === 'READY' ? 'Gotowe' : 'Wymaga mapowania'} />
        <Chip size="small" variant="outlined" label={preview.parserName} />
        <Chip size="small" variant="outlined" label={`${preview.rows.length} wierszy podglądu`} />
      </Stack>
      {preview.errors.map((error) => <Alert key={error} severity="warning" sx={{ mb: 1 }}>{error}</Alert>)}
      {preview.rows.length > 0 && (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Wiersz</TableCell>
              <TableCell>Data</TableCell>
              <TableCell>Opis</TableCell>
              <TableCell>Odbiorca / nadawca</TableCell>
              <TableCell>Typ</TableCell>
              <TableCell align="right">Kwota</TableCell>
              <TableCell>Uwagi</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {preview.rows.slice(0, 12).map((row) => (
              <TableRow key={row.rowNumber} hover>
                <TableCell>{row.rowNumber}</TableCell>
                <TableCell>{row.operationDate ? formatDateISO(row.operationDate) : '-'}</TableCell>
                <TableCell>{row.description ?? '-'}</TableCell>
                <TableCell>{row.counterpartyName ?? '-'}</TableCell>
                <TableCell>{row.type ? TRANSACTION_TYPE_LABELS[row.type] : '-'}</TableCell>
                <TableCell align="right">{row.amountMinor ? formatMoney({ amountMinor: row.amountMinor, currency: row.currency ?? currency }) : '-'}</TableCell>
                <TableCell>{row.errors.join(', ') || '-'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Box>
  );
}

export function ImportResultView({ result, currency }: { result: BankImportResult; currency: string }): JSX.Element {
  return (
    <Card variant="outlined">
      <CardHeader title="Wynik importu" subheader={`Zaimportowano transakcji: ${result.importedCount}, pominięto: ${result.skippedCount}`} />
      <CardContent>
        {result.skippedRows.length === 0 && <Alert severity="success">Brak pominiętych wierszy.</Alert>}
        {result.skippedRows.length > 0 && result.importedCount === 0 && <Alert severity="info" sx={{ mb: 2 }}>Nie dodano nowych transakcji. Plik albo wskazane wiersze były już wcześniej zaimportowane.</Alert>}
        {result.skippedRows.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Wiersz</TableCell>
                <TableCell>Opis</TableCell>
                <TableCell>Powód</TableCell>
                <TableCell align="right">Kwota</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {result.skippedRows.slice(0, 25).map((row) => (
                <TableRow key={`${row.rowNumber}-${row.reason}`}>
                  <TableCell>{row.rowNumber}</TableCell>
                  <TableCell>{row.description ?? '-'}</TableCell>
                  <TableCell>{row.reason}</TableCell>
                  <TableCell align="right">{row.amountMinor ? formatMoney({ amountMinor: row.amountMinor, currency: row.currency ?? currency }) : '-'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
