import { useMemo, useState } from 'react';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography
} from '@mui/material';
import type { AccountDto, CategoryDto, ListTransactionsQuery, TransactionDto, TransactionTypeDto } from '@shared/contracts';
import { exportTable, type ExportCellValue, type ExportFormat } from '../../lib/export';
import { formatDateISO, formatMoney } from '../../lib/format';
import { trpc } from '../../trpc';

const HEADERS = ['Data', 'Konto', 'Odbiorca/Nadawca', 'Tytuł', 'Typ operacji', 'Typ', 'Kategoria', 'Kwota'];
const TRANSACTION_TYPE_LABELS: Record<TransactionTypeDto, string> = {
  EXPENSE: 'Wydatek',
  INCOME: 'Przychód',
  TRANSFER: 'Transfer',
  CORRECTION: 'Korekta'
};

type ExportQuery = Omit<ListTransactionsQuery, 'cursor' | 'limit'>;

export function TransactionExportButton({
  visibleTransactions,
  query,
  accounts,
  categories
}: {
  visibleTransactions: TransactionDto[];
  query: ExportQuery;
  accounts: AccountDto[];
  categories: CategoryDto[];
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<'VISIBLE' | 'ALL'>('VISIBLE');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [warning, setWarning] = useState<string | null>(null);
  const exportTransactions = trpc.banking.exportTransactions.useMutation();
  const accountNameById = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  const categoryNameById = useMemo(() => new Map(categories.map((category) => [category.id, category.name])), [categories]);

  const close = (): void => {
    if (exportTransactions.isLoading) return;
    setOpen(false);
    setWarning(null);
    exportTransactions.reset();
  };

  const exportSelected = async (): Promise<void> => {
    setWarning(null);
    try {
      const result = scope === 'ALL' ? await exportTransactions.mutateAsync(query) : null;
      const items = result?.items ?? visibleTransactions;
      await exportTable('transakcje', HEADERS, toExportRows(items, accountNameById, categoryNameById), format);
      if (result?.truncated) {
        setWarning(`Plik zawiera pierwsze ${result.maxRows.toLocaleString('pl-PL')} transakcji. Zawęź filtry i wykonaj kolejny eksport, aby pobrać pozostałe dane.`);
        return;
      }
      close();
    } catch (error) {
      setWarning(error instanceof Error ? error.message : 'Nie udało się przygotować pliku. Spróbuj ponownie.');
    }
  };

  return (
    <>
      <Button
        size="small"
        variant="outlined"
        startIcon={<DownloadOutlinedIcon fontSize="small" />}
        disabled={visibleTransactions.length === 0}
        onClick={() => setOpen(true)}
      >
        Eksportuj
      </Button>
      <Dialog open={open} onClose={close} fullWidth maxWidth="xs">
        <DialogTitle>Eksport transakcji</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 0.5 }}>
            <Stack spacing={0.5}>
              <Typography variant="subtitle2">Zakres danych</Typography>
              <RadioGroup value={scope} onChange={(event) => setScope(event.target.value as 'VISIBLE' | 'ALL')}>
                <FormControlLabel value="VISIBLE" control={<Radio />} label={`Tylko widoczne na tej stronie (${visibleTransactions.length})`} />
                <FormControlLabel value="ALL" control={<Radio />} label="Wszystkie pasujące do filtrów" />
              </RadioGroup>
            </Stack>
            <Stack spacing={0.5}>
              <Typography variant="subtitle2">Format pliku</Typography>
              <RadioGroup row value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
                <FormControlLabel value="xlsx" control={<Radio />} label="Excel (.xlsx)" />
                <FormControlLabel value="csv" control={<Radio />} label="CSV (.csv)" />
              </RadioGroup>
            </Stack>
            {exportTransactions.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Przygotowuję wszystkie pasujące transakcje…</Alert>}
            {warning && <Alert severity={exportTransactions.isError ? 'error' : 'warning'}>{warning}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={exportTransactions.isLoading}>Anuluj</Button>
          <Button variant="contained" onClick={() => void exportSelected()} disabled={exportTransactions.isLoading}>
            {exportTransactions.isLoading ? 'Przygotowuję…' : 'Eksportuj'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function toExportRows(
  transactions: TransactionDto[],
  accountNameById: Map<string, string>,
  categoryNameById: Map<string, string>
): ExportCellValue[][] {
  return transactions.map((transaction) => [
    formatDateISO(transaction.bookingDate),
    accountNameById.get(transaction.accountId) ?? '—',
    transaction.counterpartyName ?? '—',
    transaction.transactionTitle ?? transaction.description,
    transaction.operationType ?? '—',
    TRANSACTION_TYPE_LABELS[transaction.type],
    transaction.categoryId ? categoryNameById.get(transaction.categoryId) ?? 'Brak' : 'Brak',
    formatMoney(transaction.amount)
  ]);
}
