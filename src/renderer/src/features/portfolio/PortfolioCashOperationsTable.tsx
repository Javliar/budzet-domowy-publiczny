import { Button, Card, CardContent, CardHeader, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { ColumnVisibilityControl, FilterHeader, toggleSort } from '../../ui/tableTools';
import { CASH_OPERATION_COLUMNS } from '../tables/columns';
import type { CashOperationFilterKey } from '../tables/columns';

export function PortfolioCashOperationsTable({
  displayedBrokerSummaries,
  cashOpsLimit,
  setCashOpsLimit,
  cashOperationFilters,
  setCashOperationFilters,
  cashOperationFilterOptions,
  cashOperationSort,
  setCashOperationSort,
  pagedCashOperations,
  cashOpsPage,
  setCashOpsPage,
  cashOpsPageCount,
  cashOperationVisibleColumns,
  setCashOperationVisibleColumns
}: any): JSX.Element | null {
  if (displayedBrokerSummaries.length === 0) return null;

  return (
    <Card variant="outlined" sx={{ width: '100%', minWidth: 0 }}>
      <CardHeader
        title="Ostatnie operacje gotówkowe brokera"
        subheader="Z importu: wpłaty, wypłaty, dywidendy, podatki, kupna i sprzedaże."
        action={<Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} useFlexGap flexWrap="wrap" alignItems={{ xs: 'stretch', sm: 'center' }}>
          <ColumnVisibilityControl columns={CASH_OPERATION_COLUMNS} value={cashOperationVisibleColumns} onChange={setCashOperationVisibleColumns} />
          <TextField select label="Na stronie" value={cashOpsLimit} onChange={(e) => setCashOpsLimit(Number(e.target.value))} size="small" sx={{ width: 130 }}>
            {[10, 25, 50, 100, 200, 500].map((limit) => <MenuItem key={limit} value={limit}>{limit}</MenuItem>)}
          </TextField>
        </Stack>}
      />
      <CardContent sx={{ p: 0, width: '100%', maxWidth: '100%', minWidth: 0, overflowX: 'auto' }}>
        <Table size="small" sx={{ width: '100%', maxWidth: '100%' }}>
          <TableHead>
            <TableRow>
              {CASH_OPERATION_COLUMNS.filter((column) => cashOperationVisibleColumns.includes(column.key)).map((column) => <FilterHeader key={column.key} label={column.label} field={column.key} value={cashOperationFilters[column.key]} options={cashOperationFilterOptions[column.key]} sortKey={cashOperationSort.key} sortDir={cashOperationSort.dir} onFilter={(field, value) => setCashOperationFilters((current: any) => ({ ...current, [field]: value }))} onSort={(field) => setCashOperationSort(toggleSort(cashOperationSort, field as CashOperationFilterKey))} align={column.key === 'amount' ? 'right' : undefined} />)}
            </TableRow>
          </TableHead>
          <TableBody>
            {pagedCashOperations.map((row: any) => (
              <TableRow key={row.source.id}>
                {cashOperationVisibleColumns.includes('date') && <TableCell>{row.date}</TableCell>}
                {cashOperationVisibleColumns.includes('account') && <TableCell>{row.account}</TableCell>}
                {cashOperationVisibleColumns.includes('type') && <TableCell>{row.type}</TableCell>}
                {cashOperationVisibleColumns.includes('ticker') && <TableCell>{row.ticker}</TableCell>}
                {cashOperationVisibleColumns.includes('description') && <TableCell sx={{ minWidth: 220, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{row.description}</TableCell>}
                {cashOperationVisibleColumns.includes('amount') && <TableCell align="right">{row.amount}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ p: 2 }}>
          <Typography variant="body2" color="text.secondary">Strona {Math.min(cashOpsPage + 1, cashOpsPageCount)} z {cashOpsPageCount}</Typography>
          <Button size="small" variant="outlined" disabled={cashOpsPage === 0} onClick={() => setCashOpsPage((page: number) => Math.max(0, page - 1))}>Poprzednia</Button>
          <Button size="small" variant="outlined" disabled={cashOpsPage + 1 >= cashOpsPageCount} onClick={() => setCashOpsPage((page: number) => Math.min(cashOpsPageCount - 1, page + 1))}>Następna</Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
