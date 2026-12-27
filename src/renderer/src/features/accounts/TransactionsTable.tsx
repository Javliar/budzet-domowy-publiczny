import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Alert, Checkbox, alpha } from '@mui/material';
import { trpc } from '../../trpc';
import { Box, Button, Card, CardContent, CardHeader, CircularProgress, Divider, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type { AccountDto, CategoryDto, ListTransactionsQuery, TransactionDto, TransactionTypeDto } from '@shared/contracts';
import { formatDateISO, formatMoney, formatMoneyMinor } from '../../lib/format';
import { ColumnVisibilityControl, FilterHeader, TableActionButton, toggleSort, virtualWindow, type SortDir } from '../../ui/tableTools';
import { TRANSACTION_COLUMNS, type TransactionFilterKey } from '../tables/columns';
import { TransactionExportButton } from './TransactionExportButton';
import { rememberCategorized, withRecentlyCategorized, type StickyRow } from './recentlyCategorized';

const TRANSACTION_TYPE_LABELS: Record<TransactionTypeDto, string> = {
  EXPENSE: 'Wydatek',
  INCOME: 'Przychód',
  TRANSFER: 'Transfer',
  CORRECTION: 'Korekta'
};

type TransactionTableRow = {
  source: TransactionDto;
  account: string;
  title: string;
  counterparty: string;
  operationType: string;
};

export function TransactionsTable({
  transactions,
  transactionLimit,
  setTransactionLimit,
  transactionVisibleColumns,
  setTransactionVisibleColumns,
  transactionFilters,
  setTransactionFilters,
  transactionFilterOptions,
  transactionSort,
  setTransactionSort,
  transactionTableRows,
  transactionTableScrollTop,
  setTransactionTableScrollTop,
  transactionCursor,
  setTransactionCursor,
  transactionCursorStack,
  setTransactionCursorStack,
  transactionExportQuery,
  transactionExportAccounts,
  transactionExportCategories,
  activeCategories,
  updateTransaction,
  deleteTransaction
}: {
  transactions: any;
  transactionLimit: number;
  setTransactionLimit: (value: number) => void;
  transactionVisibleColumns: TransactionFilterKey[];
  setTransactionVisibleColumns: (value: TransactionFilterKey[]) => void;
  transactionFilters: Record<TransactionFilterKey, string>;
  setTransactionFilters: Dispatch<SetStateAction<Record<TransactionFilterKey, string>>>;
  transactionFilterOptions: Record<TransactionFilterKey, string[]>;
  transactionSort: { key: TransactionFilterKey; dir: SortDir };
  setTransactionSort: Dispatch<SetStateAction<{ key: TransactionFilterKey; dir: SortDir }>>;
  transactionTableRows: TransactionTableRow[];
  transactionTableScrollTop: number;
  setTransactionTableScrollTop: (value: number) => void;
  transactionCursor: string | null;
  setTransactionCursor: (value: string | null) => void;
  transactionCursorStack: string[];
  setTransactionCursorStack: Dispatch<SetStateAction<string[]>>;
  transactionExportQuery: Omit<ListTransactionsQuery, 'cursor' | 'limit'>;
  transactionExportAccounts: AccountDto[];
  transactionExportCategories: CategoryDto[];
  activeCategories: CategoryDto[];
  updateTransaction: any;
  deleteTransaction: any;
}): JSX.Element {
  // Przypisane w tej sesji zostają widoczne (z różdżką), dopóki nie zmienisz filtrów, sortowania lub strony.
  const [sticky, setSticky] = useState<Map<string, StickyRow<TransactionTableRow>>>(() => new Map());
  const stickyKey = JSON.stringify([transactionFilters, transactionSort, transactionCursor, transactionLimit]);
  useEffect(() => { setSticky(new Map()); }, [stickyKey]);
  const safeRows = withRecentlyCategorized(transactionTableRows ?? [], sticky);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [bulkCategory, setBulkCategory] = useState('');
  const utils = trpc.useContext();
  const bulk = trpc.finance.categorizeTransactions.useMutation({ onSuccess: async () => {
    setSelected([]);
    await utils.invalidate();
  } });
  const rowIds = safeRows.map((row) => row.source.id);
  const pageKey = rowIds.join('|');
  useEffect(() => { setSelected([]); }, [pageKey]);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; setTransactionTableScrollTop(0); }, [transactionCursor, transactionLimit]);
  const safeVisibleColumns = transactionVisibleColumns ?? [];
  const safeFilters = transactionFilters ?? {};
  const safeFilterOptions = transactionFilterOptions ?? {};
  const safeSort = transactionSort ?? { key: 'date', dir: 'desc' };
  const safeActiveCategories = activeCategories ?? [];
  const safeCursorStack = transactionCursorStack ?? [];
  const amountByCurrency = Array.from(safeRows.reduce((totals, row: any) => {
    const currency = row.source?.amount?.currency ?? 'PLN';
    const amountMinor = BigInt(row.source?.amount?.amountMinor ?? '0');
    totals.set(currency, (totals.get(currency) ?? 0n) + amountMinor);
    return totals;
  }, new Map<string, bigint>()).entries()).map(([currency, amountMinor]) => ({ currency, amountMinor: amountMinor.toString() }));
  const transactionVirtualWindow = virtualWindow(safeRows, transactionTableScrollTop, 64, 620, 8);
  const summaryText = amountByCurrency.length
    ? amountByCurrency.map((item: { currency: string; amountMinor: string }) => formatMoneyMinor(item.amountMinor, item.currency)).join(' / ')
    : formatMoneyMinor('0', 'PLN');
  const hasActiveFilters = Object.values(safeFilters).some(Boolean);

  const handleFilter = (field: string, value: string): void => {
    setTransactionCursorStack([]);
    setTransactionCursor(null);
    setTransactionTableScrollTop(0);
    setTransactionFilters((current) => ({ ...current, [field]: value }));
  };
  const clearFilters = (): void => {
    setTransactionFilters(Object.fromEntries(TRANSACTION_COLUMNS.map((column) => [column.key, ''])) as Record<TransactionFilterKey, string>);
    setTransactionCursorStack([]);
    setTransactionCursor(null);
    setTransactionTableScrollTop(0);
  };

  const handleSort = (field: string): void => {
    setTransactionCursorStack([]);
    setTransactionCursor(null);
    setTransactionTableScrollTop(0);
    setTransactionSort((current) => toggleSort(current, field as TransactionFilterKey));
  };

  return (
    <Card variant="outlined" data-tour="transactions" sx={{ width: '100%', minWidth: 0 }}>
      <CardHeader
        title="Transakcje"
        sx={{ '& .MuiCardHeader-action': { flex: '1 1 420px' } }}
        action={
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent="flex-end" sx={{ width: '100%', minWidth: 0 }}>
            <TransactionExportButton
              visibleTransactions={safeRows.map((row) => row.source)}
              query={transactionExportQuery}
              accounts={transactionExportAccounts}
              categories={transactionExportCategories}
            />
            <Button size="small" variant={selectionMode ? 'contained' : 'outlined'} onClick={() => { setSelectionMode(!selectionMode); setSelected([]); bulk.reset(); }}> {selectionMode ? 'Zakończ zaznaczanie' : 'Zaznacz kilka'} </Button>
            <ColumnVisibilityControl columns={TRANSACTION_COLUMNS} value={safeVisibleColumns} onChange={setTransactionVisibleColumns} />
            <TextField select label="Na stronie" value={transactionLimit} onChange={(e) => setTransactionLimit(Number(e.target.value))} size="small" sx={{ width: 130 }}>
              {[10, 25, 50, 100, 200, 500].map((limit) => <MenuItem key={limit} value={limit}>{limit}</MenuItem>)}
            </TextField>
          </Stack>
        }
      />
      <Divider />
      {selectionMode && <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" sx={{ px: 2, py: 1.5 }}>
        <Typography variant="body2">Zaznaczone: {selected.length}</Typography>
        <TextField select size="small" label="Przypisz kategorię" value={bulkCategory} onChange={(event) => setBulkCategory(event.target.value)} sx={{ minWidth: 220 }} disabled={bulk.isLoading}>
          <MenuItem value="">Wybierz kategorię</MenuItem>{safeActiveCategories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
        </TextField>
        <Button variant="contained" disabled={!selected.length || !bulkCategory || bulk.isLoading} onClick={() => bulk.mutate({ ids: selected, categoryId: bulkCategory })}>Przypisz zaznaczonym</Button>
        <Button disabled={!selected.length || bulk.isLoading} onClick={() => setSelected([])}>Odznacz</Button>
      </Stack>}
      {bulk.error && <Alert severity="error">{bulk.error.message}</Alert>}
      {bulk.isSuccess && <Alert severity="success">Przypisano kategorię do {bulk.data.count} transakcji.</Alert>}
      <CardContent ref={scrollRef} sx={{ p: 0, width: '100%', maxWidth: '100%', minWidth: 0, overflow: 'auto', maxHeight: 'calc(100vh - 300px)' }} onScroll={(event) => setTransactionTableScrollTop(event.currentTarget.scrollTop)}>
        {transactions?.isLoading ? (
          <Box sx={{ p: 3 }}><CircularProgress size={22} /></Box>
        ) : transactions?.data ? (
          <>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
              <Button size="small" variant="outlined" disabled={!hasActiveFilters} onClick={clearFilters}>
                Wyczyść filtry
              </Button>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                Suma: {summaryText}
              </Typography>
            </Stack>
            <Table size="small" sx={{ width: '100%', maxWidth: '100%', '& .transaction-selection-cell': { width: '48px!important', minWidth: '48px!important', maxWidth: '48px!important', p: '4px!important', overflow: 'visible' }, '& .transaction-actions-cell': { width: '56px!important', minWidth: '56px!important', maxWidth: '56px!important', px: '4px!important' } }}>
              <TableHead>
                <TableRow>
                  {selectionMode && <TableCell className="transaction-selection-cell" padding="checkbox"><Checkbox inputProps={{ 'aria-label': 'Zaznacz wszystkie transakcje na stronie' }} disabled={!rowIds.length || bulk.isLoading} checked={rowIds.length > 0 && selected.length === rowIds.length} indeterminate={selected.length > 0 && selected.length < rowIds.length} onChange={(event) => setSelected(event.target.checked ? rowIds : [])} /></TableCell>}
                  {safeVisibleColumns.includes('date') && <FilterHeader label="Data" field="date" value={safeFilters.date} options={safeFilterOptions.date} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('account') && <FilterHeader label="Konto" field="account" value={safeFilters.account} options={safeFilterOptions.account} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('counterparty') && <FilterHeader label="Odbiorca/Nadawca" field="counterparty" value={safeFilters.counterparty} options={safeFilterOptions.counterparty} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('title') && <FilterHeader label="Tytuł" field="title" value={safeFilters.title} options={safeFilterOptions.title} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('operationType') && <FilterHeader label="Typ operacji" field="operationType" value={safeFilters.operationType} options={safeFilterOptions.operationType} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('type') && <FilterHeader label="Typ" field="type" value={safeFilters.type} options={safeFilterOptions.type} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('category') && <FilterHeader label="Kategoria" field="category" width={230} value={safeFilters.category} options={safeFilterOptions.category} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} />}
                  {safeVisibleColumns.includes('amount') && <FilterHeader label="Kwota" field="amount" value={safeFilters.amount} options={safeFilterOptions.amount} sortKey={safeSort.key} sortDir={safeSort.dir} onFilter={handleFilter} onSort={handleSort} align="right" />}
                  <TableCell className="transaction-actions-cell" align="right">Akcje</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {safeRows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={safeVisibleColumns.length + 1 + Number(selectionMode)} sx={{ py: 3 }}>
                      <Typography color="text.secondary">Brak transakcji pasujących do filtrów.</Typography>
                    </TableCell>
                  </TableRow>
                )}
                {transactionVirtualWindow.topHeight > 0 && <TableRow><TableCell colSpan={safeVisibleColumns.length + 1 + Number(selectionMode)} sx={{ height: transactionVirtualWindow.topHeight, p: 0, border: 0 }} /></TableRow>}
                {transactionVirtualWindow.rows.map(({ source: tx, account, title, counterparty, operationType }) => {
                  const negative = tx.amount.amountMinor.startsWith('-');
                  return (
                    <TableRow key={tx.id} hover selected={selected.includes(tx.id)}>
                      {selectionMode && <TableCell className="transaction-selection-cell" padding="checkbox"><Checkbox disabled={bulk.isLoading} checked={selected.includes(tx.id)} inputProps={{ 'aria-label': `Zaznacz transakcję: ${title}` }} onChange={(event) => setSelected((ids) => event.target.checked ? [...ids, tx.id] : ids.filter((id) => id !== tx.id))} /></TableCell>}
                      {safeVisibleColumns.includes('date') && <TableCell>{formatDateISO(tx.bookingDate)}</TableCell>}
                      {safeVisibleColumns.includes('account') && <TableCell>{account}</TableCell>}
                      {safeVisibleColumns.includes('counterparty') && <TableCell>{counterparty}</TableCell>}
                      {safeVisibleColumns.includes('title') && <TableCell sx={{ whiteSpace: 'normal!important', overflowWrap: 'anywhere', lineHeight: 1.35, minWidth: 190, maxWidth: 340 }}>{title}</TableCell>}
                      {safeVisibleColumns.includes('operationType') && <TableCell sx={{ whiteSpace: 'normal!important', overflowWrap: 'anywhere', lineHeight: 1.35, minWidth: 150, maxWidth: 260 }}>{operationType}</TableCell>}
                      {safeVisibleColumns.includes('type') && (
                        <TableCell>
                          <TextField select size="small" value={tx.type} onChange={(e) => updateTransaction.mutate({ id: tx.id, type: e.target.value as TransactionTypeDto })} sx={{ minWidth: 130 }}>
                            {Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
                          </TextField>
                        </TableCell>
                      )}
                      {safeVisibleColumns.includes('category') && (
                        <TableCell>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <TextField
                              select
                              size="small"
                              value={tx.categoryId ?? ''}
                              onChange={(e) => {
                                const categoryId = e.target.value || null;
                                const index = safeRows.findIndex((row) => row.source.id === tx.id);
                                if (categoryId && index >= 0) setSticky((current) => rememberCategorized(current, safeRows[index]!, index, categoryId));
                                updateTransaction.mutate({ id: tx.id, categoryId, learnRule: false });
                              }}
                              SelectProps={{ displayEmpty: true }}
                              inputProps={{ 'aria-label': `Kategoria: ${title}` }}
                              sx={{
                                // Pole wypełnia kolumnę, a długa nazwa kategorii zawija się po słowach (motyw tabeli zeruje minWidth pól).
                                flex: 1, minWidth: 0,
                                // transakcja bez kategorii wyróżniona kolorem ostrzeżenia (wybór działa jak dotąd).
                                ...(!tx.categoryId ? {
                                  '& .MuiOutlinedInput-root': { bgcolor: (t) => alpha(t.palette.warning.main, t.palette.mode === 'dark' ? 0.14 : 0.1), color: 'warning.main', fontWeight: 650 },
                                  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'warning.main' }
                                } : {})
                              }}
                            >
                              <MenuItem value="">Bez kategorii</MenuItem>
                              {safeActiveCategories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
                            </TextField>
                            <TableActionButton label="Zapisz jako regułę" icon={<AutoFixHighOutlinedIcon fontSize="small" />} color="primary" disabled={!tx.categoryId || updateTransaction.isLoading} onClick={() => updateTransaction.mutate({ id: tx.id, categoryId: tx.categoryId, learnRule: true })} />
                          </Stack>
                        </TableCell>
                      )}
                      {safeVisibleColumns.includes('amount') && <TableCell align="right" sx={{ color: negative ? 'error.main' : 'success.main', fontWeight: 600 }}>{formatMoney(tx.amount)}</TableCell>}
                      <TableCell className="transaction-actions-cell" align="right">
                        <TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" onClick={() => deleteTransaction.mutate({ id: tx.id })} />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {transactionVirtualWindow.bottomHeight > 0 && <TableRow><TableCell colSpan={safeVisibleColumns.length + 1 + Number(selectionMode)} sx={{ height: transactionVirtualWindow.bottomHeight, p: 0, border: 0 }} /></TableRow>}
              </TableBody>
            </Table>
            <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ p: 2 }}>
              <Typography variant="body2" color="text.secondary">Strona {safeCursorStack.length + 1}</Typography>
              <Button
                size="small"
                variant="outlined"
                disabled={safeCursorStack.length === 0 || transactions?.isFetching}
                onClick={() => {
                  const previous = [...safeCursorStack];
                  const cursor = previous.pop();
                  setTransactionCursorStack(previous);
                  setTransactionCursor(cursor || null);
                }}
              >
                Poprzednia
              </Button>
              <Button
                size="small"
                variant="outlined"
                disabled={!transactions?.data?.nextCursor || transactions?.isFetching}
                onClick={() => {
                  if (!transactions?.data?.nextCursor) return;
                  setTransactionCursorStack((current) => [...current, transactionCursor ?? '']);
                  setTransactionCursor(transactions.data.nextCursor);
                }}
              >
                Następna
              </Button>
            </Stack>
          </>
        ) : (
          <Box sx={{ p: 3 }}><Typography color="text.secondary">Brak transakcji.</Typography></Box>
        )}
      </CardContent>
    </Card>
  );
}

