import { Fragment, memo, useMemo, useState } from 'react';
import { Box, Button, Card, CardContent, CardHeader, Collapse, IconButton, LinearProgress, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import type { CategoryDto } from '@shared/contracts';
import { ReportExportButtons } from './ReportExportButtons';
import type { SortDir } from '../../ui/tableTools';

type CategoryTransactionRow = {
  id: string;
  categoryId: string | null;
  date: string;
  accountName: string;
  counterpartyName: string;
  title: string;
  operationType: string;
  amount: string;
  amountSort: number;
};

export type ReportCategoryRow = {
  categoryId?: string | null;
  categoryName: string;
  amount: string;
  amountSort: number;
  sharePct: number;
  transactions?: CategoryTransactionRow[];
};

type SortKey = 'categoryName' | 'amount' | 'share';
type TxSortKey = 'date' | 'accountName' | 'counterpartyName' | 'title' | 'operationType' | 'amount';
type TxFilterKey = TxSortKey;

const txFilterKeys: TxFilterKey[] = ['date', 'accountName', 'counterpartyName', 'title', 'operationType', 'amount'];

function HeaderSort({ label, active, dir, align, onClick }: { label: string; active: boolean; dir: SortDir; align?: 'left' | 'right'; onClick: () => void }): JSX.Element {
  return (
    <Button size="small" variant={active ? 'contained' : 'text'} onClick={onClick} sx={{ minWidth: 0, px: 0.6, minHeight: 28, fontSize: 11, justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
      {label}{active ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}
    </Button>
  );
}

function txValue(tx: CategoryTransactionRow, key: TxFilterKey): string {
  if (key === 'amount') return tx.amount;
  return tx[key] ?? '';
}

function txSortValue(tx: CategoryTransactionRow, key: TxSortKey): string | number {
  if (key === 'amount') return tx.amountSort;
  return txValue(tx, key).toLocaleLowerCase('pl');
}

function CategoryTransactionsTable({
  transactions,
  categories,
  updateTransaction
}: {
  transactions: CategoryTransactionRow[];
  categories: CategoryDto[];
  updateTransaction: any;
}): JSX.Element {
  const [sort, setSort] = useState<{ key: TxSortKey; dir: SortDir }>({ key: 'amount', dir: 'desc' });
  const [filters, setFilters] = useState<Record<TxFilterKey, string>>({
    date: '',
    accountName: '',
    counterpartyName: '',
    title: '',
    operationType: '',
    amount: ''
  });
  const toggle = (key: TxSortKey): void => setSort((current) => ({ key, dir: current.key === key && current.dir === 'desc' ? 'asc' : 'desc' }));

  const visibleTransactions = useMemo(() => {
    const normalized = Object.fromEntries(txFilterKeys.map((key) => [key, filters[key].trim().toLocaleLowerCase('pl')])) as Record<TxFilterKey, string>;
    const factor = sort.dir === 'asc' ? 1 : -1;
    return transactions
      .filter((tx) => txFilterKeys.every((key) => {
        const needle = normalized[key];
        return needle.length === 0 || txValue(tx, key).toLocaleLowerCase('pl').includes(needle);
      }))
      .sort((a, b) => {
        const left = txSortValue(a, sort.key);
        const right = txSortValue(b, sort.key);
        if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
        return String(left).localeCompare(String(right), 'pl', { numeric: true }) * factor;
      });
  }, [filters, sort, transactions]);

  return (
    <Table size="small" sx={{ minWidth: 1120 }}>
      <TableHead>
        <TableRow>
          <TableCell><HeaderSort label="Data" active={sort.key === 'date'} dir={sort.dir} onClick={() => toggle('date')} /></TableCell>
          <TableCell><HeaderSort label="Konto" active={sort.key === 'accountName'} dir={sort.dir} onClick={() => toggle('accountName')} /></TableCell>
          <TableCell><HeaderSort label="Odbiorca/Nadawca" active={sort.key === 'counterpartyName'} dir={sort.dir} onClick={() => toggle('counterpartyName')} /></TableCell>
          <TableCell><HeaderSort label="Tytuł" active={sort.key === 'title'} dir={sort.dir} onClick={() => toggle('title')} /></TableCell>
          <TableCell><HeaderSort label="Typ operacji" active={sort.key === 'operationType'} dir={sort.dir} onClick={() => toggle('operationType')} /></TableCell>
          <TableCell>Nowa kategoria</TableCell>
          <TableCell align="right"><HeaderSort label="Kwota" active={sort.key === 'amount'} dir={sort.dir} align="right" onClick={() => toggle('amount')} /></TableCell>
        </TableRow>
        <TableRow>
          {txFilterKeys.slice(0, 5).map((key) => (
            <TableCell key={key}>
              <TextField value={filters[key]} onChange={(event) => setFilters((current) => ({ ...current, [key]: event.target.value }))} placeholder="Szukaj" size="small" fullWidth />
            </TableCell>
          ))}
          <TableCell />
          <TableCell>
            <TextField value={filters.amount} onChange={(event) => setFilters((current) => ({ ...current, amount: event.target.value }))} placeholder="Szukaj" size="small" fullWidth />
          </TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {visibleTransactions.length === 0 ? (
          <TableRow>
            <TableCell colSpan={7}>
              <Typography variant="body2" color="text.secondary">Brak transakcji pasujących do filtrów.</Typography>
            </TableCell>
          </TableRow>
        ) : visibleTransactions.map((tx) => (
          <TableRow key={tx.id} hover>
            <TableCell>{tx.date}</TableCell>
            <TableCell>{tx.accountName}</TableCell>
            <TableCell>{tx.counterpartyName}</TableCell>
            <TableCell>{tx.title}</TableCell>
            <TableCell>{tx.operationType}</TableCell>
            <TableCell>
              <TextField
                select
                size="small"
                value={tx.categoryId ?? ''}
                onChange={(event) => updateTransaction.mutate({ id: tx.id, categoryId: event.target.value || null, learnRule: false })}
                disabled={updateTransaction.isLoading}
                sx={{ minWidth: 190 }}
              >
                <MenuItem value="">Bez kategorii</MenuItem>
                {categories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
              </TextField>
            </TableCell>
            <TableCell align="right" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{tx.amount}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export const ReportCategoryTable = memo(function ReportCategoryTable({
  rows,
  categories,
  updateTransaction,
  isLoading
}: {
  rows: ReportCategoryRow[];
  categories: CategoryDto[];
  updateTransaction: any;
  isLoading?: boolean;
}): JSX.Element {
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'amount', dir: 'desc' });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggle = (key: SortKey): void => setSort((current) => ({ key, dir: current.key === key && current.dir === 'desc' ? 'asc' : 'desc' }));

  const sorted = useMemo(() => {
    const factor = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sort.key === 'categoryName') return a.categoryName.localeCompare(b.categoryName, 'pl') * factor;
      if (sort.key === 'share') return (a.sharePct - b.sharePct) * factor;
      return (a.amountSort - b.amountSort) * factor;
    });
  }, [rows, sort]);

  const maxShare = useMemo(() => Math.max(1, ...rows.map((row) => row.sharePct)), [rows]);
  const exportRows = useMemo(() => sorted.map((row) => [row.categoryName, Number((row.amountSort / 100).toFixed(2)), Number(row.sharePct.toFixed(2))]), [sorted]);
  const exportAllRows = useMemo(() => sorted.flatMap((row) => {
    const transactions = row.transactions ?? [];
    if (!transactions.length) return [[row.categoryName, Number((row.amountSort / 100).toFixed(2)), Number(row.sharePct.toFixed(2)), '', '', '', '', '', '']];
    return transactions.map((transaction) => [
      row.categoryName,
      Number((row.amountSort / 100).toFixed(2)),
      Number(row.sharePct.toFixed(2)),
      transaction.date,
      transaction.accountName,
      transaction.counterpartyName,
      transaction.title,
      transaction.operationType,
      Number((transaction.amountSort / 100).toFixed(2))
    ]);
  }), [sorted]);

  return (
    <Card variant="outlined">
      <CardHeader
        title="Wydatki według kategorii"
        subheader={isLoading ? 'Ładowanie danych...' : `${rows.length} ${rows.length === 1 ? 'kategoria' : 'kategorii'}`}
        action={<ReportExportButtons baseName="raport-kategorie" headers={['Kategoria', 'Kwota (PLN)', 'Udział (%)']} rows={exportRows} allHeaders={['Kategoria', 'Suma kategorii (PLN)', 'Udział (%)', 'Data transakcji', 'Konto', 'Odbiorca/Nadawca', 'Tytuł', 'Typ operacji', 'Kwota transakcji (PLN)']} allRows={exportAllRows} summaryLabel="Eksportuj tylko kategorie" allLabel="Eksportuj wszystko" disabled={isLoading} />}
      />
      <CardContent sx={{ p: 0 }}>
        {rows.length === 0 ? (
          <Stack alignItems="center" justifyContent="center" spacing={0.5} sx={{ py: 5, px: 2 }}>
            <Typography variant="body2" color="text.secondary">Brak wydatków w wybranym okresie.</Typography>
            <Typography variant="caption" color="text.disabled">Zmień filtry powyżej lub dodaj transakcje.</Typography>
          </Stack>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell><HeaderSort label="Kategoria" active={sort.key === 'categoryName'} dir={sort.dir} onClick={() => toggle('categoryName')} /></TableCell>
                  <TableCell align="right"><HeaderSort label="Kwota" active={sort.key === 'amount'} dir={sort.dir} align="right" onClick={() => toggle('amount')} /></TableCell>
                  <TableCell sx={{ minWidth: 200 }}><HeaderSort label="Udział" active={sort.key === 'share'} dir={sort.dir} onClick={() => toggle('share')} /></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sorted.map((row) => {
                  const key = row.categoryId ?? row.categoryName;
                  const transactions = row.transactions ?? [];
                  const isOpen = Boolean(expanded[key]);
                  return (
                    <Fragment key={key}>
                      <TableRow hover>
                        <TableCell>
                          <Stack direction="row" alignItems="center" spacing={1}>
                            <IconButton size="small" disabled={transactions.length === 0} onClick={() => setExpanded((current) => ({ ...current, [key]: !current[key] }))} aria-label={isOpen ? 'Zwiń kategorię' : 'Rozwiń kategorię'}>
                              {isOpen ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
                            </IconButton>
                            <Typography variant="body2">{row.categoryName}</Typography>
                          </Stack>
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{row.amount}</TableCell>
                        <TableCell>
                          <Stack direction="row" alignItems="center" spacing={1}>
                            <LinearProgress variant="determinate" value={Math.min(100, (row.sharePct / maxShare) * 100)} sx={{ flexGrow: 1, height: 7, borderRadius: 4 }} />
                            <Typography variant="caption" color="text.secondary" sx={{ minWidth: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{row.sharePct.toFixed(1)}%</Typography>
                          </Stack>
                        </TableCell>
                      </TableRow>
                      <TableRow>
                        <TableCell colSpan={3} sx={{ p: 0, borderBottom: isOpen ? undefined : 0 }}>
                          <Collapse in={isOpen} timeout="auto" unmountOnExit>
                            <Box sx={{ px: 2, py: 1.5, bgcolor: 'action.hover' }}>
                              <Typography variant="subtitle2" sx={{ mb: 1 }}>Transakcje w kategorii</Typography>
                              <Box sx={{ overflowX: 'auto' }}>
                                <CategoryTransactionsTable transactions={transactions} categories={categories} updateTransaction={updateTransaction} />
                              </Box>
                            </Box>
                          </Collapse>
                        </TableCell>
                      </TableRow>
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        )}
      </CardContent>
    </Card>
  );
});
