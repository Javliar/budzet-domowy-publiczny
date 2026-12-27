import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, CircularProgress, FormControlLabel, Link, MenuItem, Stack, TextField, Typography } from '@mui/material';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import type { InstrumentTypeDto, TradeSideDto } from '@shared/contracts';
import { formatMoney } from '../../lib/format';
import { Chart } from '../../ui/Chart';
import { KpiCard, PageToolbar, SelectTile, SidePanel } from '../../ui/kit';
import { BrokerImportMappingEditor, BrokerImportPreviewView, BrokerImportResultView } from '../importing/BrokerImportViews';

type BrokerActionMode = 'TRADE' | 'IMPORT' | 'CASH';

export function PortfolioSummaryMetrics({
  valuationComplete = true,
  flowsComplete = true,
  missingCurrencies = [],
  currentPortfolioValueMinor,
  unrealizedPortfolioPnlMinor,
  displayedBrokerSummaries,
  displayedBrokerCashMinor,
  displayedBrokerNetDepositsMinor,
  closedPositionsPnlMinor,
  closedPositionsYearPnlMinor = 0n,
  portfolioDisplayCurrency,
  estimatedPositionsCount,
  dailyMarketChangePct,
  valuationPending = false
}: any): JSX.Element {
  const valueText = !valuationComplete ? (valuationPending ? '—' : 'Niepełna wycena') : formatMoney({ amountMinor: currentPortfolioValueMinor.toString(), currency: portfolioDisplayCurrency });
  const valueCaption = !valuationComplete && valuationPending ? 'Aktualizuję ceny i kursy walut…' : !valuationComplete ? `Odśwież ceny i kursy walut.${missingCurrencies.length ? ` Brak kursów: ${missingCurrencies.join(", ")}.` : ""}` : `${estimatedPositionsCount > 0 ? `Wycena szacunkowa: ${estimatedPositionsCount} pozycji bez notowania (przyjęto cenę zakupu). ` : ''}W tym niezrealizowany zysk/strata: ${formatMoney({amountMinor:unrealizedPortfolioPnlMinor.toString(),currency:portfolioDisplayCurrency})}`;
  const valueTone = !valuationComplete ? (valuationPending ? 'neutral' : 'warning') : estimatedPositionsCount > 0 ? 'neutral' : unrealizedPortfolioPnlMinor < 0n ? 'negative' : 'positive';
  const dailyTone = dailyMarketChangePct === null || dailyMarketChangePct === undefined ? 'neutral' : dailyMarketChangePct < 0 ? 'negative' : 'positive';
  return (
    <Box component="section" aria-label="Najważniejsze liczby portfela" sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2,minmax(0,1fr))', lg: 'minmax(0,1.5fr) repeat(4,minmax(0,1fr))' }, gap: 1.5, alignItems: 'stretch' }}>
      <Box sx={{ gridColumn: { sm: 'span 2', lg: 'auto' } }}>
        <KpiCard hero label="Aktualna wartość portfela" value={valueText} caption={valueCaption} tone={valueTone} icon={<ShowChartIcon />} />
      </Box>
      <KpiCard label="Zmiana dzienna" value={!valuationComplete || dailyMarketChangePct === null || dailyMarketChangePct === undefined ? '—' : `${dailyMarketChangePct.toFixed(2)}%`} tone={dailyTone} caption={dailyTone === 'neutral' ? undefined : dailyTone === 'negative' ? 'Spadek od ostatniego notowania' : 'Wzrost od ostatniego notowania'} />
      <KpiCard label="Wolna gotówka" value={missingCurrencies.length ? '—' : displayedBrokerSummaries.length > 0 ? formatMoney({ amountMinor: displayedBrokerCashMinor.toString(), currency: portfolioDisplayCurrency }) : 'brak'} caption="Uwzględniona w aktualnej wartości portfela" />
      <KpiCard label="Wpłaty netto" value={!flowsComplete ? 'Brak kursów do historii' : formatMoney({ amountMinor: displayedBrokerNetDepositsMinor.toString(), currency: portfolioDisplayCurrency })} caption="Wpłaty na konta brokerskie minus wypłaty z tych kont" />
      <KpiCard label={`Zysk/strata z zamkniętych w ${new Date().getFullYear()}`} value={!flowsComplete ? 'Brak kursów do historii' : formatMoney({ amountMinor: closedPositionsYearPnlMinor.toString(), currency: portfolioDisplayCurrency })} tone={closedPositionsYearPnlMinor < 0n ? 'negative' : 'positive'} caption={flowsComplete ? `Od początku: ${formatMoney({ amountMinor: closedPositionsPnlMinor.toString(), currency: portfolioDisplayCurrency })}` : undefined} />
    </Box>
  );
}

export function BrokerAccountsPanel({
  brokerAccountSummaries,
  isAllBrokerAccountsSelected,
  setSelectedPortfolioAccountId,
  allBrokerAccountsId,
  selectedBrokerSummary,
  brokerAccountPanel,
  setBrokerAccountPanel,
  selectedPortfolioAccount,
  deleteAccount,
  newBrokerName,
  setNewBrokerName,
  newBrokerInstitution,
  setNewBrokerInstitution,
  newBrokerCurrency,
  setNewBrokerCurrency,
  currencies,
  createBrokerAccount,
  brokerAccountNameDraft,
  setBrokerAccountNameDraft,
  brokerInstitutionDraft,
  setBrokerInstitutionDraft,
  brokerCurrencyDraft,
  setBrokerCurrencyDraft,
  updateAccount,
  handleSaveBrokerAccount,
  displayedBrokerSummaries,
  displayedBrokerCashMinor,
  displayedBrokerPositionsMinor,
  displayedBrokerDividendMinor,
  displayedBrokerOpenPositionsCount,
  portfolioDisplayCurrency,
  brokerTradePanelOpen,
  setBrokerTradePanelOpen,
  ticker,
  setTicker,
  instrumentName,
  setInstrumentName,
  instrumentType,
  setInstrumentType,
  tradeProviderSymbol,
  setTradeProviderSymbol,
  tradeQuoteProvider,
  setTradeQuoteProvider,
  instrumentTypes,
  instrumentTypeLabels,
  tradeSide,
  setTradeSide,
  tradeSides,
  tradeSideLabels,
  tradeDate,
  setTradeDate,
  quantity,
  setQuantity,
  tradePrice,
  setTradePrice,
  handleCreateTrade,
  createTrade,
  brokerCashOperationType,
  setBrokerCashOperationType,
  brokerCashOperationDate,
  setBrokerCashOperationDate,
  brokerCashOperationAmount,
  setBrokerCashOperationAmount,
  brokerCashOperationComment,
  setBrokerCashOperationComment,
  handleCreateBrokerCashOperation,
  createBrokerCashOperation,
  importXtb,
  handleXtbImport,
  previewBrokerTradeImport,
  importBrokerTrades,
  handleBrokerTradeImportFile,
  handleConfirmBrokerTradeImport,
  brokerImportPreview,
  brokerImportMappingDraft,
  setBrokerImportMappingDraft,
  brokerImportResult,
  brokerImportAutoFundCash,
  setBrokerImportAutoFundCash,
  brokerImportProfileName,
  setBrokerImportProfileName,
  handleRefreshBrokerPreview,
  lastPortfolioImport,
  onOpenSettings
}: any): JSX.Element {
  const [brokerActionMode, setBrokerActionMode] = useState<BrokerActionMode>('TRADE');
  const openBrokerAction = (mode: BrokerActionMode): void => {
    setBrokerActionMode(mode);
    setBrokerTradePanelOpen(true);
  };
  const closeBrokerAction = (): void => setBrokerTradePanelOpen(false);
  const panelTitles: Record<BrokerActionMode, string> = { TRADE: 'Transakcja giełdowa', IMPORT: 'Import z brokera', CASH: 'Operacja gotówkowa' };

  return (
    <Stack spacing={2.5}>
      <PageToolbar
        title="Portfel Inwestycyjny"
        context={selectedPortfolioAccount ? `${selectedPortfolioAccount.name} · ${selectedPortfolioAccount.currency}` : 'Wszystkie rachunki'}
        actions={<>
          <Button variant="outlined" disabled={!selectedPortfolioAccount} onClick={() => openBrokerAction('TRADE')}>+ Transakcja giełdowa</Button>
          <Button variant="outlined" disabled={!selectedPortfolioAccount} onClick={() => openBrokerAction('CASH')}>Operacja gotówkowa</Button>
          <Button variant="contained" data-tour="import-broker" startIcon={<UploadFileOutlinedIcon />} disabled={!selectedPortfolioAccount} onClick={() => openBrokerAction('IMPORT')}>Importuj z brokera</Button>
        </>}
      />

      {brokerAccountSummaries.length === 0 ? (
        <Alert severity="info">Brak kont brokerskich. <Link component="button" type="button" onClick={onOpenSettings} underline="hover">Dodaj konto inwestycyjne w Ustawieniach</Link>.</Alert>
      ) : (
        <Stack direction="row" gap={1} useFlexGap flexWrap="wrap" role="tablist" aria-label="Wybór rachunku maklerskiego">
          {brokerAccountSummaries.length > 1 && <SelectTile label="Wszystkie konta" detail={`${brokerAccountSummaries.length} rachunki`} selected={isAllBrokerAccountsSelected} onClick={() => setSelectedPortfolioAccountId(allBrokerAccountsId)} />}
          {brokerAccountSummaries.map((summary: any) => (
            <SelectTile key={summary.accountId} label={`${summary.accountName} · ${summary.currency}`} detail={formatMoney(summary.totalValue)} selected={selectedBrokerSummary?.accountId === summary.accountId} onClick={() => setSelectedPortfolioAccountId(summary.accountId)} />
          ))}
        </Stack>
      )}
      {!selectedPortfolioAccount && brokerAccountSummaries.length > 0 && <Typography variant="body2" color="text.secondary">Wybierz rachunek, aby dodać transakcję, operację gotówkową albo zaimportować dane brokera.</Typography>}

      {displayedBrokerSummaries.length > 0 && (
        <Stack direction="row" gap={1} useFlexGap flexWrap="wrap" sx={{ color: 'text.secondary', fontSize: 13 }}>
          <Typography variant="body2" color="text.secondary">Pozycje: <Box component="strong" sx={{ color: 'text.primary', fontWeight: 650 }}>{formatMoney({ amountMinor: displayedBrokerPositionsMinor.toString(), currency: portfolioDisplayCurrency })}</Box></Typography>
          <Typography variant="body2" color="text.secondary" aria-hidden>·</Typography>
          <Typography variant="body2" color="text.secondary">Dywidendy/odsetki netto: <Box component="strong" sx={{ color: 'text.primary', fontWeight: 650 }}>{formatMoney({ amountMinor: displayedBrokerDividendMinor.toString(), currency: portfolioDisplayCurrency })}</Box></Typography>
          <Typography variant="body2" color="text.secondary" aria-hidden>·</Typography>
          <Typography variant="body2" color="text.secondary">Otwarte pozycje: <Box component="strong" sx={{ color: 'text.primary', fontWeight: 650 }}>{displayedBrokerOpenPositionsCount}</Box></Typography>
        </Stack>
      )}

      {selectedPortfolioAccount && (
        <SidePanel
          open={Boolean(brokerTradePanelOpen)}
          onClose={closeBrokerAction}
          eyebrow={`Rachunek: ${selectedPortfolioAccount.name}`}
          title={panelTitles[brokerActionMode]}
          width={brokerActionMode === 'IMPORT' ? 920 : 480}
          footer={brokerActionMode === 'TRADE'
            ? <Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closeBrokerAction}>Zamknij</Button><Button variant="contained" onClick={handleCreateTrade} disabled={!selectedPortfolioAccount || createTrade.isLoading}>Dodaj transakcję</Button></Stack>
            : brokerActionMode === 'CASH'
              ? <Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closeBrokerAction}>Zamknij</Button><Button variant="contained" onClick={handleCreateBrokerCashOperation} disabled={!selectedPortfolioAccount || createBrokerCashOperation.isLoading || !brokerCashOperationAmount.trim()}>Dodaj operację</Button></Stack>
              : <Stack direction="row" justifyContent="flex-start"><Button variant="outlined" onClick={closeBrokerAction}>Zamknij</Button></Stack>}
        >
          {brokerActionMode === 'TRADE' && (
            <Stack spacing={2}>
              <TextField label="Ticker" value={ticker} onChange={(event) => setTicker(event.target.value.toUpperCase())} fullWidth helperText="Format: GPW KGH.WA/CDR.WA, USA AAPL/META, Niemcy BMW.DE" />
              <TextField label="Nazwa" value={instrumentName} onChange={(event) => setInstrumentName(event.target.value)} fullWidth />
              <Stack direction="row" gap={2}>
                <TextField select label="Typ" value={instrumentType} onChange={(event) => setInstrumentType(event.target.value as InstrumentTypeDto)} fullWidth>{instrumentTypes.map((type: InstrumentTypeDto) => <MenuItem key={type} value={type}>{instrumentTypeLabels[type]}</MenuItem>)}</TextField>
                <TextField select label="Operacja" value={tradeSide} onChange={(event) => setTradeSide(event.target.value as TradeSideDto)} fullWidth>{tradeSides.map((side: TradeSideDto) => <MenuItem key={side} value={side}>{tradeSideLabels[side]}</MenuItem>)}</TextField>
              </Stack>
              <Stack direction="row" gap={2}>
                <TextField select label="Źródło notowań" value={tradeQuoteProvider} onChange={(event) => setTradeQuoteProvider(event.target.value)} fullWidth><MenuItem value="AUTO">Automatycznie</MenuItem><MenuItem value="YAHOO">Yahoo Finance</MenuItem><MenuItem value="STOOQ">Stooq</MenuItem><MenuItem value="BIZNESRADAR">BiznesRadar</MenuItem><MenuItem value="MANUAL">Cena ręczna</MenuItem></TextField>
                <TextField label="Symbol w źródle" value={tradeProviderSymbol} onChange={(event) => setTradeProviderSymbol(event.target.value.toUpperCase())} fullWidth helperText="Np. AAPL.US dla Stooq" />
              </Stack>
              <TextField label="Data" type="date" value={tradeDate} onChange={(event) => setTradeDate(event.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
              <Stack direction="row" gap={2}>
                <TextField label="Ilość" value={quantity} onChange={(event) => setQuantity(event.target.value)} fullWidth />
                <TextField label="Cena" value={tradePrice} onChange={(event) => setTradePrice(event.target.value)} fullWidth />
              </Stack>
            </Stack>
          )}
          {brokerActionMode === 'IMPORT' && (
            <Stack spacing={2}>
                <Alert severity={lastPortfolioImport.data ? 'info' : 'warning'}>
                  <Typography variant="body2" fontWeight={600}>Ostatni import dla konta „{selectedPortfolioAccount.name}”</Typography>
                  <Typography variant="caption" display="block">{lastPortfolioImport.isLoading ? 'Sprawdzam historię importów…' : lastPortfolioImport.data ? `${new Date(lastPortfolioImport.data.importedAt).toLocaleString('pl-PL', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${lastPortfolioImport.data.fileName} · zaimportowano ${lastPortfolioImport.data.importedCount}, pominięto ${lastPortfolioImport.data.skippedCount}` : 'Brak zarejestrowanego importu dla tego konta.'}</Typography>
                </Alert>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                  <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />} disabled={!selectedPortfolioAccount || importXtb.isLoading}>
                    Import XTB CSV/XLSX
                    <input hidden type="file" accept=".csv,.txt,.xlsx" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleXtbImport(file); event.target.value = ''; }} />
                  </Button>
                  <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />} disabled={!selectedPortfolioAccount || previewBrokerTradeImport.isLoading || importBrokerTrades.isLoading}>
                    Dowolny CSV/XLSX z mapowaniem
                    <input hidden type="file" accept=".csv,.txt,.xlsx" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleBrokerTradeImportFile(file); event.target.value = ''; }} />
                  </Button>
                  <FormControlLabel control={<Checkbox checked={brokerImportAutoFundCash} onChange={(event) => setBrokerImportAutoFundCash(event.target.checked)} />} label="Dodaj gotówkę na zakup" />
                </Stack>
                {importXtb.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa import danych brokera i przeliczanie portfela...</Alert>}
                {importXtb.data && (
                  <Alert severity={importXtb.data.errors.length > 0 ? 'warning' : 'success'}>
                    Import brokera: operacje gotówkowe {importXtb.data.importedCashOperations}, pozycje zamknięte {importXtb.data.importedClosedPositions}, transakcje {importXtb.data.importedTrades}, aliasy tickerów {importXtb.data.aliasesCreated}. Ostrzeżenia: {importXtb.data.warnings.length}, błędy: {importXtb.data.errors.length}
                    {importXtb.data.errors.length > 0 && <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2 }}>{importXtb.data.errors.slice(0, 5).map((error: string) => <li key={error}>{error}</li>)}</Box>}
                  </Alert>
                )}
                {importXtb.isError && <Alert severity="error">{importXtb.error.message}</Alert>}
                {previewBrokerTradeImport.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa analiza pliku brokera...</Alert>}
                {importBrokerTrades.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa import transakcji brokerskich...</Alert>}
                {previewBrokerTradeImport.isError && <Alert severity="error">{previewBrokerTradeImport.error.message}</Alert>}
                {importBrokerTrades.isError && <Alert severity="error">{importBrokerTrades.error.message}</Alert>}
                {brokerImportPreview && (
                  <>
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 320px))' }, gap: 2 }}>
                      <TextField label="Nazwa mapowania" value={brokerImportProfileName} onChange={(event) => setBrokerImportProfileName(event.target.value)} size="small" helperText="Mapowanie zostanie przypisane do wybranego rachunku." />
                    </Box>
                    <BrokerImportMappingEditor preview={brokerImportPreview} mapping={brokerImportMappingDraft} onChange={setBrokerImportMappingDraft} />
                    <Button variant="outlined" onClick={handleRefreshBrokerPreview} disabled={previewBrokerTradeImport.isLoading || importBrokerTrades.isLoading} sx={{ alignSelf: 'flex-start' }}>Odśwież podgląd</Button>
                    <BrokerImportPreviewView preview={brokerImportPreview} currency={selectedPortfolioAccount.currency} mapping={brokerImportMappingDraft} onMappingChange={setBrokerImportMappingDraft} />
                    <Button variant="contained" disableElevation onClick={handleConfirmBrokerTradeImport} disabled={!brokerImportMappingDraft || importBrokerTrades.isLoading} sx={{ alignSelf: 'flex-start' }}>
                      Importuj z mapowaniem
                    </Button>
                  </>
                )}
                {brokerImportResult && <BrokerImportResultView result={brokerImportResult} currency={selectedPortfolioAccount.currency} />}
              </Stack>
          )}
          {brokerActionMode === 'CASH' && (
            <Stack spacing={2}>
                    <TextField select label="Typ" value={brokerCashOperationType} onChange={(event) => setBrokerCashOperationType(event.target.value as 'DEPOSIT' | 'WITHDRAWAL')} fullWidth>
                      <MenuItem value="DEPOSIT">Wpłata</MenuItem>
                      <MenuItem value="WITHDRAWAL">Wypłata</MenuItem>
                    </TextField>
                    <TextField label="Data" type="date" value={brokerCashOperationDate} onChange={(event) => setBrokerCashOperationDate(event.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
                    <TextField label={`Kwota (${selectedPortfolioAccount.currency})`} value={brokerCashOperationAmount} onChange={(event) => setBrokerCashOperationAmount(event.target.value)} fullWidth />
                    <TextField label="Opis" value={brokerCashOperationComment} onChange={(event) => setBrokerCashOperationComment(event.target.value)} fullWidth />
              <Typography variant="caption" color="text.secondary">Ta operacja nie wymaga tickera i pojawi się w ostatnich operacjach gotówkowych brokera.</Typography>
              {createBrokerCashOperation.isError && <Alert severity="error">{createBrokerCashOperation.error.message}</Alert>}
              {createBrokerCashOperation.isSuccess && <Alert severity="success">Operacja gotówkowa została dodana.</Alert>}
            </Stack>
          )}
        </SidePanel>
      )}
    </Stack>
  );
}

export function PortfolioCompanyCharts({ companyAllocationPnlChart }: any): JSX.Element {
  return (
    <Card variant="outlined" sx={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader title="Alokacja i wzrost / spadek według spółek" subheader="Słupki pokazują wartość pozycji, linia pokazuje zwrot procentowy." />
      {/* Wykres rośnie z kartą; warstwa absolutna, bo ECharts potrzebuje rodzica o znanej wysokości. */}
      <CardContent sx={{ flexGrow: 1, display: 'flex' }}>
        <Box sx={{ position: 'relative', flexGrow: 1, minHeight: 380 }}><Box sx={{ position: 'absolute', inset: 0 }}><Chart option={companyAllocationPnlChart} height="100%" /></Box></Box>
      </CardContent>
    </Card>
  );
}
