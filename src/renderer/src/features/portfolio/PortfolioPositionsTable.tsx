import { Fragment, useEffect, useState } from 'react';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import { alpha, Alert, Box, Button, Card, CardContent, CardHeader, Chip, CircularProgress, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton, MenuItem, Stack, Switch, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, Tooltip, Typography } from '@mui/material';
import { formatMoney } from '../../lib/format';

/** Suma kwot z wielu walut: „1 234,00 zł + 56,00 USD”. */
function sumByCurrency(values: Array<{ amountMinor: string; currency: string } | null | undefined>): string {
  const map = new Map<string, bigint>();
  for (const v of values) if (v && v.amountMinor !== undefined) map.set(v.currency, (map.get(v.currency) ?? 0n) + BigInt(v.amountMinor));
  return map.size ? [...map.entries()].map(([currency, amountMinor]) => formatMoney({ amountMinor: amountMinor.toString(), currency })).join(' + ') : '—';
}
function SumBar({ items }: { items: Array<[string, string]> }): JSX.Element {
  return <Stack direction="row" gap={2.5} flexWrap="wrap" justifyContent="flex-end" sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider' }} data-positions-sum>{items.map(([label, value]) => <Typography key={label} variant="body2" sx={{ fontWeight: 600 }}>{label}: <Box component="span" sx={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Box></Typography>)}</Stack>;
}
import { ColumnVisibilityControl, FilterHeader, ProfitLossSignFilterHeader, TableActionButton, toggleSort } from '../../ui/tableTools';
import { CLOSED_POSITION_COLUMNS, OPEN_POSITION_COLUMNS, type ClosedPositionFilterKey, type OpenPositionFilterKey } from '../tables/columns';

export function PortfolioPositionsTable({
  portfolioPositionView,
  setPortfolioPositionView,
  openPositionVisibleColumns,
  setOpenPositionVisibleColumns,
  closedPositionVisibleColumns,
  setClosedPositionVisibleColumns,
  refreshMarketPrices,
  marketRefreshInput,
  lastMarketRefreshAt,
  openPositionFilters,
  setOpenPositionFilters,
  openPositionFilterOptions,
  closedPositionFilters,
  setClosedPositionFilters,
  closedPositionFilterOptions,
  positionSort,
  setPositionSort,
  filteredOpenPortfolioRows,
  filteredClosedPortfolioRows,
  editingTickerInstrumentId,
  editingTickerValue,
  setEditingTickerValue,
  editingProviderSymbol,
  setEditingProviderSymbol,
  editingQuoteProvider,
  setEditingQuoteProvider,
  updateInstrument,
  deleteOpenPosition,
  deleteTrade,
  handleSaveTicker,
  handleStartTickerEdit,
  handleDeleteOpenPosition,
  handleDeletePositionLot,
  setEditingTickerInstrumentId,
  negativeColor,
  positiveColor
}: any): JSX.Element {
  const openFilter = (field: string, value: string): void => setOpenPositionFilters((current: any) => ({ ...current, [field]: value }));
  const closedFilter = (field: string, value: string): void => setClosedPositionFilters((current: any) => ({ ...current, [field]: value }));
  const sort = (field: string): void => setPositionSort(toggleSort(positionSort, field));
  const [expandedOpenPositionIds, setExpandedOpenPositionIds] = useState<Record<string, boolean>>({});
  const [rowLimit, setRowLimit] = useState(() => Number(window.localStorage.getItem('budzet-domowy:portfolio-row-limit')) || 25);
  const [page, setPage] = useState(0);
  useEffect(() => { window.localStorage.setItem('budzet-domowy:portfolio-row-limit', String(rowLimit)); setPage(0); }, [rowLimit, portfolioPositionView]);
  const currentRows = portfolioPositionView === 'OPEN' ? filteredOpenPortfolioRows : filteredClosedPortfolioRows;
  const pageCount = Math.max(1, Math.ceil(currentRows.length / rowLimit));
  const pagedOpenRows = filteredOpenPortfolioRows.slice(page * rowLimit, (page + 1) * rowLimit);
  const pagedClosedRows = filteredClosedPortfolioRows.slice(page * rowLimit, (page + 1) * rowLimit);
  const toggleOpenPosition = (id: string): void => setExpandedOpenPositionIds((current) => ({ ...current, [id]: !current[id] }));
  const openColumnCount = openPositionVisibleColumns.length + 2;
  const marketRefreshIssues = (refreshMarketPrices.data?.items ?? []).filter((item: any) => item.status !== 'OK');
  const renderMarketPrice = (value: string): JSX.Element | string => value === 'popraw ticker'
    ? (
      <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="flex-end" component="span" sx={{ color: 'error.main', fontWeight: 600, textTransform: 'none', letterSpacing: 0.2 }}>
        <ReportProblemOutlinedIcon fontSize="inherit" />
        <span>POPRAW TICKER</span>
      </Stack>
    )
    : value;
  return (
    <Card variant="outlined" sx={{ width: '100%', minWidth: 0 }}>
      <CardHeader
        title="Pozycje"
        subheader="Osobne widoki: otwarte pozycje z aktualną wyceną oraz zamknięte pozycje z importu brokera."
        action={(
          <Stack spacing={0.45} alignItems="flex-end">
            <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1} useFlexGap flexWrap="wrap" justifyContent="flex-end">
              <ColumnVisibilityControl
                columns={portfolioPositionView === 'OPEN' ? OPEN_POSITION_COLUMNS : CLOSED_POSITION_COLUMNS}
                value={portfolioPositionView === 'OPEN' ? openPositionVisibleColumns : closedPositionVisibleColumns}
                onChange={(value) => portfolioPositionView === 'OPEN' ? setOpenPositionVisibleColumns(value as OpenPositionFilterKey[]) : setClosedPositionVisibleColumns(value as ClosedPositionFilterKey[])}
              />
              <TextField select label="Wierszy" value={rowLimit} onChange={(event) => setRowLimit(Number(event.target.value))} size="small" sx={{ width: 96 }}>{[10, 25, 50, 100, 200, 500].map((limit) => <MenuItem key={limit} value={limit}>{limit}</MenuItem>)}</TextField>
              <Button size="small" variant="outlined" sx={{ px: 1.5, minWidth: 0 }} disabled={refreshMarketPrices.isLoading} onClick={() => refreshMarketPrices.mutate(marketRefreshInput)}>
                Odśwież ceny z rynku
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary">Ostatnie odświeżenie: {refreshMarketPrices.data?.updatedAt ? new Date(refreshMarketPrices.data.updatedAt).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : lastMarketRefreshAt ? new Date(lastMarketRefreshAt).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'brak'}</Typography>
          </Stack>
        )}
      />
      <CardContent sx={{ p: 0, width: '100%', maxWidth: '100%', minWidth: 0, overflowX: 'auto' }}>
        <Box sx={{ px: 2, pt: 2, pb: 2 }}>
          <Stack spacing={2}>
            <Tabs value={portfolioPositionView} onChange={(_, value: 'OPEN' | 'CLOSED') => setPortfolioPositionView(value)}>
              <Tab value="OPEN" label="Otwarte" />
              <Tab value="CLOSED" label="Zamknięte" />
            </Tabs>
            {refreshMarketPrices.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa odświeżanie cen z rynku...</Alert>}
            {refreshMarketPrices.data && (
              <Alert severity={marketRefreshIssues.length > 0 ? 'warning' : 'success'}>
                <Typography variant="body2">
                  Odświeżono ceny: {refreshMarketPrices.data.refreshedCount}. {marketRefreshIssues.length > 0 ? `Nie udało się odświeżyć ${marketRefreshIssues.length} pozycji.` : 'Wszystkie rozpoznane tickery zaktualizowane.'}
                </Typography>
                {marketRefreshIssues.slice(0, 5).map((item: any) => (
                  <Typography key={item.instrumentId} variant="caption" component="div" sx={{ mt: 0.4 }}>
                    {item.ticker}: {item.message ?? 'Brak ceny. Sprawdź symbol i źródło danych.'}
                  </Typography>
                ))}
                {marketRefreshIssues.length > 5 && <Typography variant="caption" component="div" sx={{ mt: 0.4 }}>Pozostałe problemy: {marketRefreshIssues.length - 5}.</Typography>}
              </Alert>
            )}
            {updateInstrument.isError && <Alert severity="error">{updateInstrument.error?.message ?? 'Nie udało się zapisać tickera.'}</Alert>}
            {deleteTrade.isError && <Alert severity="error">{deleteTrade.error?.message ?? 'Nie udało się usunąć partii zakupowej.'}</Alert>}
          </Stack>
        </Box>

        {portfolioPositionView === 'OPEN' && <SumBar items={[[`Suma (${filteredOpenPortfolioRows.length} poz.) — wartość`, sumByCurrency(filteredOpenPortfolioRows.map((r: any) => r.source.value))], ['P/L', sumByCurrency(filteredOpenPortfolioRows.map((r: any) => r.source.pnl))]]} />}
        {portfolioPositionView === 'OPEN' && (
          <Table size="small" sx={{ width: '100%', maxWidth: '100%' }}>
            <TableHead sx={{ '& th, & th *': { whiteSpace: 'nowrap !important', overflowWrap: 'normal !important', wordBreak: 'keep-all !important' }, '& th': { maxWidth: 'none !important', verticalAlign: 'bottom' } }}>
              <TableRow>
                <TableCell sx={{ width: 48 }} />
                {openPositionVisibleColumns.includes('status') && <FilterHeader label="Status" field="status" value={openPositionFilters.status} options={openPositionFilterOptions.status} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} />}
                {openPositionVisibleColumns.includes('account') && <FilterHeader label="Konto" field="account" value={openPositionFilters.account} options={openPositionFilterOptions.account} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} />}
                {openPositionVisibleColumns.includes('ticker') && <FilterHeader label="Ticker" field="ticker" value={openPositionFilters.ticker} options={openPositionFilterOptions.ticker} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} />}
                {openPositionVisibleColumns.includes('name') && <FilterHeader label="Nazwa" field="name" value={openPositionFilters.name} options={openPositionFilterOptions.name} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} />}
                {openPositionVisibleColumns.includes('pnl') && <FilterHeader label="P/L" field="pnl" value={openPositionFilters.pnl} options={openPositionFilterOptions.pnl} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                {openPositionVisibleColumns.includes('returnPct') && <FilterHeader label="Zwrot" field="returnPct" value={openPositionFilters.returnPct} options={openPositionFilterOptions.returnPct} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                {openPositionVisibleColumns.includes('dailyChangePct') && <FilterHeader label="Dziś" field="dailyChangePct" value={openPositionFilters.dailyChangePct} options={openPositionFilterOptions.dailyChangePct} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                {openPositionVisibleColumns.includes('openedAt') && <FilterHeader label="Od" field="openedAt" value={openPositionFilters.openedAt} options={openPositionFilterOptions.openedAt} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} />}
                {openPositionVisibleColumns.includes('quantity') && <FilterHeader label="Ilość" field="quantity" value={openPositionFilters.quantity} options={openPositionFilterOptions.quantity} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                {openPositionVisibleColumns.includes('avgPrice') && <FilterHeader label="Śr. cena" field="avgPrice" value={openPositionFilters.avgPrice} options={openPositionFilterOptions.avgPrice} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                {openPositionVisibleColumns.includes('currentPrice') && <FilterHeader label="Cena" field="currentPrice" value={openPositionFilters.currentPrice} options={openPositionFilterOptions.currentPrice} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                {openPositionVisibleColumns.includes('value') && <FilterHeader label="Wartość" field="value" value={openPositionFilters.value} options={openPositionFilterOptions.value} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={openFilter} onSort={sort} align="right" />}
                <TableCell align="right">Akcje</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {pagedOpenRows.map((row: any) => {
                const position = row.source;
                const isTickerEditing = editingTickerInstrumentId === position.instrumentId;
                const lots = row.lots ?? [];
                const expanded = Boolean(expandedOpenPositionIds[position.id]);
                return (
                  <Fragment key={position.id}>
                    <TableRow>
                      <TableCell>
                        <IconButton size="small" disabled={lots.length === 0} aria-label={expanded ? 'Zwiń partie zakupowe' : 'Rozwiń partie zakupowe'} onClick={() => toggleOpenPosition(position.id)}>
                          {expanded ? <KeyboardArrowDownIcon fontSize="small" /> : <KeyboardArrowRightIcon fontSize="small" />}
                        </IconButton>
                      </TableCell>
                      {openPositionVisibleColumns.includes('status') && <TableCell><Chip size="small" variant="outlined" label={row.status} /></TableCell>}
                      {openPositionVisibleColumns.includes('account') && <TableCell>{row.account}</TableCell>}
                      {openPositionVisibleColumns.includes('ticker') && <TableCell>{isTickerEditing ? <Stack spacing={1} sx={{ minWidth: 220 }}><TextField size="small" label="Ticker w aplikacji" value={editingTickerValue} onChange={(event) => {
                        const nextTicker = event.target.value.toUpperCase();
                        setEditingTickerValue(nextTicker);
                        if (!editingProviderSymbol.trim() || editingProviderSymbol === editingTickerValue) setEditingProviderSymbol(nextTicker);
                      }} /><TextField select size="small" label="Źródło notowań" value={editingQuoteProvider} onChange={(event) => setEditingQuoteProvider(event.target.value)}>
                        <MenuItem value="AUTO">Automatycznie</MenuItem>
                        <MenuItem value="YAHOO">Yahoo Finance</MenuItem>
                        <MenuItem value="STOOQ">Stooq</MenuItem>
                        <MenuItem value="BIZNESRADAR">BiznesRadar</MenuItem>
                        <MenuItem value="MANUAL">Cena ręczna</MenuItem>
                      </TextField><TextField size="small" label="Symbol w wybranym źródle" helperText="Np. AAPL.US w Stooq albo AAPL w Yahoo" value={editingProviderSymbol} onChange={(event) => setEditingProviderSymbol(event.target.value.toUpperCase())} /></Stack> : <Stack direction="row" alignItems="center" gap={0.75} useFlexGap flexWrap="wrap"><Tooltip title={<span style={{ whiteSpace: 'pre-line' }}>{row.tickerTooltip}</span>} arrow><Box component="span" sx={{ cursor: 'help' }}>{row.ticker}</Box></Tooltip>{!row.source.currentPrice && <Tooltip title="Brak notowania — wycena szacunkowa po cenie zakupu. Odśwież ceny albo popraw ticker." arrow><Box component="span" sx={{ fontSize: 11.5, fontWeight: 650, px: 1, py: 0.25, borderRadius: 999, bgcolor: (t) => alpha(t.palette.warning.main, t.palette.mode === 'dark' ? 0.2 : 0.12), color: 'warning.main', whiteSpace: 'nowrap' }}>Brak notowania</Box></Tooltip>}</Stack>}</TableCell>}
                      {openPositionVisibleColumns.includes('name') && <TableCell>{row.name}</TableCell>}
                      {openPositionVisibleColumns.includes('pnl') && <TableCell align="right" sx={{ color: row.pnlSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{row.pnl}</TableCell>}
                      {openPositionVisibleColumns.includes('returnPct') && <TableCell align="right" sx={{ color: row.returnPctSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{row.returnPct}</TableCell>}
                      {openPositionVisibleColumns.includes('dailyChangePct') && <TableCell align="right" sx={{ color: row.dailyChangePctSort < 0 ? negativeColor : row.dailyChangePctSort > 0 ? positiveColor : 'text.secondary', fontWeight: 600 }}>{row.dailyChangePct}</TableCell>}
                      {openPositionVisibleColumns.includes('openedAt') && <TableCell>{row.openedAt}</TableCell>}
                      {openPositionVisibleColumns.includes('quantity') && <TableCell align="right">{row.quantity}</TableCell>}
                      {openPositionVisibleColumns.includes('avgPrice') && <TableCell align="right">{row.avgPrice}</TableCell>}
                      {openPositionVisibleColumns.includes('currentPrice') && <TableCell align="right">{renderMarketPrice(row.currentPrice)}</TableCell>}
                      {openPositionVisibleColumns.includes('value') && <TableCell align="right">{row.value}</TableCell>}
                      <TableCell align="right">
                        {isTickerEditing ? (
                          <Stack direction="row" spacing={1} justifyContent="flex-end">
                            <Button size="small" variant="contained" disabled={!editingTickerValue.trim() || updateInstrument.isLoading} onClick={() => handleSaveTicker(position)}>Zapisz</Button>
                            <Button size="small" onClick={() => setEditingTickerInstrumentId(null)}>Anuluj</Button>
                          </Stack>
                        ) : (
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                            <TableActionButton label="Edytuj ticker" icon={<EditOutlinedIcon fontSize="small" />} disabled={updateInstrument.isLoading} onClick={() => handleStartTickerEdit(position)} />
                            <TableActionButton label="Usuń pozycję" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteOpenPosition.isLoading} onClick={() => handleDeleteOpenPosition(position)} />
                          </Stack>
                        )}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={openColumnCount} sx={{ p: 0, borderBottom: expanded ? undefined : 0 }}>
                        <Collapse in={expanded} timeout="auto" unmountOnExit>
                          <Box sx={{ px: 3, py: 2, bgcolor: 'action.hover' }}>
                            <Typography variant="subtitle2" sx={{ mb: 1 }}>Otwarte partie zakupowe</Typography>
                            <Table size="small" sx={{ width: '100%' }}>
                              <TableHead>
                                <TableRow>
                                  <TableCell>Data zakupu</TableCell>
                                  <TableCell>Typ</TableCell>
                                  <TableCell align="right">Ilość</TableCell>
                                  <TableCell align="right">Cena zakupu</TableCell>
                                  <TableCell align="right">Kwota zakupu</TableCell>
                                  <TableCell align="right">P/L</TableCell>
                                  <TableCell align="right">Zwrot</TableCell>
                                  <TableCell align="right">Zmiana dzienna</TableCell>
                                  <TableCell align="right">Cena aktualna</TableCell>
                                  <TableCell align="right">Wartość</TableCell>
                                  <TableCell align="right">Prowizja</TableCell>
                                  <TableCell align="right">Podatek</TableCell>
                                  <TableCell align="right">Akcje</TableCell>
                                </TableRow>
                              </TableHead>
                              <TableBody>
                                {lots.map((lot: any) => (
                                  <TableRow key={lot.id}>
                                    <TableCell>{lot.executedAt}</TableCell>
                                    <TableCell>{lot.side}</TableCell>
                                    <TableCell align="right">{lot.quantity}</TableCell>
                                    <TableCell align="right">{lot.price}</TableCell>
                                    <TableCell align="right">{lot.purchaseAmount}</TableCell>
                                    <TableCell align="right" sx={{ color: lot.pnlSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{lot.pnl}</TableCell>
                                    <TableCell align="right" sx={{ color: lot.returnPctSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{lot.returnPct}</TableCell>
                                    <TableCell align="right" sx={{ color: lot.dailyChangePctSort < 0 ? negativeColor : lot.dailyChangePctSort > 0 ? positiveColor : 'text.secondary', fontWeight: 600 }}>{lot.dailyChangePct}</TableCell>
                                    <TableCell align="right">{renderMarketPrice(lot.currentPrice)}</TableCell>
                                    <TableCell align="right">{lot.value}</TableCell>
                                    <TableCell align="right">{lot.commission}</TableCell>
                                    <TableCell align="right">{lot.tax}</TableCell>
                                    <TableCell align="right">
                                      <TableActionButton
                                        label="Usuń partię"
                                        icon={<DeleteOutlineIcon fontSize="small" />}
                                        color="error"
                                        disabled={deleteTrade.isLoading}
                                        onClick={() => handleDeletePositionLot(lot, position)}
                                      />
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        )}

        {portfolioPositionView === 'CLOSED' && <SumBar items={[[`Suma (${filteredClosedPortfolioRows.length} poz.) — zakup`, sumByCurrency(filteredClosedPortfolioRows.map((r: any) => r.source.purchaseValue))], ['Sprzedaż', sumByCurrency(filteredClosedPortfolioRows.map((r: any) => r.source.saleValue))], ['Zysk/strata', sumByCurrency(filteredClosedPortfolioRows.map((r: any) => r.source.profitLoss))]]} />}
        {portfolioPositionView === 'CLOSED' && (
          <Table size="small" sx={{ width: '100%', maxWidth: '100%' }}>
            <TableHead sx={{ '& th, & th *': { whiteSpace: 'nowrap !important', overflowWrap: 'normal !important', wordBreak: 'keep-all !important' }, '& th': { maxWidth: 'none !important', verticalAlign: 'bottom' } }}>
              <TableRow>
                {CLOSED_POSITION_COLUMNS.map((column) => closedPositionVisibleColumns.includes(column.key) && (column.key === 'profitLoss' ? <ProfitLossSignFilterHeader key={column.key} value={closedPositionFilters.profitLoss} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={closedFilter} onSort={(field) => setPositionSort(toggleSort(positionSort, field as ClosedPositionFilterKey))} /> : <FilterHeader key={column.key} label={column.label} field={column.key} value={closedPositionFilters[column.key]} options={closedPositionFilterOptions[column.key]} sortKey={positionSort.key} sortDir={positionSort.dir} onFilter={closedFilter} onSort={(field) => setPositionSort(toggleSort(positionSort, field as ClosedPositionFilterKey))} align={['volume', 'openPrice', 'closePrice', 'purchaseValue', 'saleValue', 'grossProfit'].includes(column.key) ? 'right' : undefined} />))}
              </TableRow>
            </TableHead>
            <TableBody>
              {pagedClosedRows.map((row: any) => (
                <TableRow key={row.source.id}>
                  {closedPositionVisibleColumns.includes('account') && <TableCell>{row.account}</TableCell>}
                  {closedPositionVisibleColumns.includes('instrumentName') && <TableCell>{row.instrumentName}</TableCell>}
                  {closedPositionVisibleColumns.includes('category') && <TableCell>{row.category}</TableCell>}
                  {closedPositionVisibleColumns.includes('ticker') && <TableCell>{row.ticker}</TableCell>}
                  {closedPositionVisibleColumns.includes('type') && <TableCell>{row.type}</TableCell>}
                  {closedPositionVisibleColumns.includes('product') && <TableCell>{row.product}</TableCell>}
                  {closedPositionVisibleColumns.includes('openTime') && <TableCell>{row.openTime}</TableCell>}
                  {closedPositionVisibleColumns.includes('closeTime') && <TableCell>{row.closeTime}</TableCell>}
                  {closedPositionVisibleColumns.includes('volume') && <TableCell align="right">{row.volume}</TableCell>}
                  {closedPositionVisibleColumns.includes('openPrice') && <TableCell align="right">{row.openPrice}</TableCell>}
                  {closedPositionVisibleColumns.includes('closePrice') && <TableCell align="right">{row.closePrice}</TableCell>}
                  {closedPositionVisibleColumns.includes('purchaseValue') && <TableCell align="right">{row.purchaseValue}</TableCell>}
                  {closedPositionVisibleColumns.includes('saleValue') && <TableCell align="right">{row.saleValue}</TableCell>}
                  {closedPositionVisibleColumns.includes('grossProfit') && <TableCell align="right">{row.grossProfit}</TableCell>}
                  {closedPositionVisibleColumns.includes('profitLoss') && <TableCell align="right" sx={{ color: row.profitLossSort < 0 ? negativeColor : positiveColor, fontWeight: 600 }}>{row.profitLoss}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">Strona {Math.min(page + 1, pageCount)} z {pageCount}</Typography><Button size="small" variant="outlined" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Poprzednia</Button><Button size="small" variant="outlined" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}>Następna</Button></Stack>
      </CardContent>
    </Card>
  );
}
