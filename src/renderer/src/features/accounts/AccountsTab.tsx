import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import SwapVertRoundedIcon from '@mui/icons-material/SwapVertRounded';
import { Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, CircularProgress, FormControlLabel, IconButton, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import type { AccountDto, BankInstitutionDto, TransactionTypeDto } from '@shared/contracts';
import { formatMoney } from '../../lib/format';
import { ActionAlert, KpiCard, PageToolbar, SidePanel, StepBar } from '../../ui/kit';
import { ImportMappingEditor, ImportPreviewView, ImportResultView } from '../importing/BankImportViews';
import { AccountsCard, inactiveAccountCount, useShowInactiveAccounts, type AccountSummary } from './AccountsCard';
import { encodeColumnFilter } from '../../ui/tableTools';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import TableRowsOutlinedIcon from '@mui/icons-material/TableRowsOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { TransactionsTable } from './TransactionsTable';
import { useState } from 'react';
import { manualTransactionErrors } from './manualTransactionValidation';
import { SavedParsersPanel } from '../importing/SavedParsersPanel';
import { fillHeightSx } from '../../ui/fillHeight';

/**
 * Konta i transakcje: tabela jest głównym elementem ekranu, a dodawanie transakcji
 * i import wyciągu otwierają się w panelu bocznym. Dane, walidacja i mutacje bez zmian.
 */
export function AccountsTab({
  accountMetrics,
  accountSummaries = [],
  lastAccountImport,
  accounts,
  isAllBankAccountsSelected,
  allBankAccountsId,
  accountId,
  setSelectedAccountId,
  accountTypeLabels,
  onOpenSettings,
  activeAccount,
  transactionPanel,
  setTransactionPanel,
  desc,
  setDesc,
  manualCounterpartyName,
  setManualCounterpartyName,
  manualOperationType,
  setManualOperationType,
  manualTransactionDate,
  setManualTransactionDate,
  amount,
  setAmount,
  type,
  setType,
  txTypes,
  transactionTypeLabels,
  categoryId,
  setCategoryId,
  activeCategories,
  handleAddTransaction,
  createTransaction,
  importAccountId,
  setImportAccountId,
  visibleAccounts,
  importInstitution,
  setImportInstitution,
  banks,
  previewImport,
  handleImportFile,
  canConfirmImport,
  handleConfirmImport,
  customParserName,
  setCustomParserName,
  assignCustomParser,
  setAssignCustomParser,
  importTransactions,
  importPreview,
  importMappingDraft,
  setImportMappingDraft,
  importResult,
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
  updateTransaction,
  deleteTransaction
}: any): JSX.Element {
  const safeVisibleAccounts = visibleAccounts ?? [];
  const safeActiveCategories = activeCategories ?? [];
  const safeTxTypes = txTypes ?? [];
  const safeBanks = banks ?? [];
  const manualTransactionDisabled = activeAccount?.isActive === false;
  const selectedCurrency = activeAccount?.currency ?? safeVisibleAccounts.find((account: AccountDto) => account.id === importAccountId)?.currency ?? 'PLN';
  const monthCashflowMinor = accountMetrics.data ? BigInt(accountMetrics.data.monthCashflow.amountMinor) : null;
  const closePanel = (): void => setTransactionPanel(null);
  const summaries: AccountSummary[] = accountSummaries;
  const visibleIds = new Set(safeVisibleAccounts.map((account: AccountDto) => account.id));
  const uncategorizedCount = activeAccount
    ? summaries.find((summary) => summary.accountId === activeAccount.id)?.uncategorizedCount ?? 0
    : summaries.filter((summary) => visibleIds.has(summary.accountId)).reduce((sum, summary) => sum + summary.uncategorizedCount, 0);
  // Pokazuje w tabeli tylko transakcje bez kategorii — istniejący filtr kolumny „Kategoria” z wartością „Brak”.
  const showUncategorized = (): void => {
    setTransactionCursorStack([]);
    setTransactionCursor(null);
    setTransactionTableScrollTop(0);
    setTransactionFilters((current: Record<string, string>) => ({ ...current, category: encodeColumnFilter({ values: ['Brak'], search: '', from: '', to: '' }) }));
  };
  const [showInactiveAccounts, setShowInactiveAccounts] = useShowInactiveAccounts();
  const inactiveCount = inactiveAccountCount(safeVisibleAccounts);
  const importStep = importTransactions.data ? 2 : importPreview ? 1 : 0;
  const canAddManual = !manualTransactionDisabled && !createTransaction.isLoading;
  // Błędy pokazujemy dopiero po pierwszej próbie zapisu — wcześniej puste pola to normalny stan.
  const [manualSubmitted, setManualSubmitted] = useState(false);
  const manualErrors = manualSubmitted ? manualTransactionErrors({ date: manualTransactionDate, title: desc, operationType: manualOperationType, amount, type, categoryId, currency: activeAccount?.currency ?? 'PLN' }) : {};
  const submitManual = (): void => {
    setManualSubmitted(true);
    const errors = manualTransactionErrors({ date: manualTransactionDate, title: desc, operationType: manualOperationType, amount, type, categoryId, currency: activeAccount?.currency ?? 'PLN' });
    if (Object.keys(errors).length) return;
    handleAddTransaction();
    setManualSubmitted(false);
  };
  const closeManual = (): void => { setManualSubmitted(false); closePanel(); };

  return (
    <Stack spacing={2.5} sx={fillHeightSx}>
      <PageToolbar
        title="Konta i transakcje"
        context={activeAccount ? `${activeAccount.name} · ${activeAccount.currency}` : 'Wszystkie konta'}
        actions={<>
          {inactiveCount > 0 && <Button variant="outlined" color="inherit" data-toggle-inactive-accounts startIcon={showInactiveAccounts ? <VisibilityOffOutlinedIcon fontSize="small" /> : <VisibilityOutlinedIcon fontSize="small" />} onClick={() => setShowInactiveAccounts(!showInactiveAccounts)} sx={{ color: 'text.secondary', borderColor: 'divider' }}>{showInactiveAccounts ? 'Ukryj nieaktywne' : `Pokaż nieaktywne (${inactiveCount})`}</Button>}
          {!manualTransactionDisabled && <Button variant="outlined" data-tour="add-transaction" disabled={!activeAccount} onClick={() => setTransactionPanel('MANUAL')}>+ Dodaj transakcję</Button>}
          <Button variant="contained" data-tour="import-statement" startIcon={<UploadFileOutlinedIcon />} disabled={!activeAccount} onClick={() => setTransactionPanel('IMPORT')}>Importuj wyciąg</Button>
        </>}
      />

      <AccountsCard
        accounts={safeVisibleAccounts}
        activeId={isAllBankAccountsSelected ? allBankAccountsId : accountId}
        loading={accounts.isLoading}
        onSelect={setSelectedAccountId}
        accountTypeLabels={accountTypeLabels}
        onOpenSettings={onOpenSettings}
        allId={allBankAccountsId}
        allLabel="Wszystkie konta"
        summaries={summaries}
        showInactive={showInactiveAccounts}
      />
      {!activeAccount && safeVisibleAccounts.length > 0 && <Typography variant="body2" color="text.secondary">Wybierz konto, aby dodać transakcję albo zaimportować wyciąg.</Typography>}

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 1.5 }}>
        <KpiCard
          label={accountMetrics.data?.freeFundsLabel ?? 'Wolne środki'}
          value={accountMetrics.data ? formatMoney(accountMetrics.data.freeFunds) : '—'}
          icon={<AccountBalanceWalletOutlinedIcon />}
          caption={accountMetrics.data?.creditCard ? accountMetrics.data.creditCard.limit ? `Limit: ${formatMoney(accountMetrics.data.creditCard.limit)} · dostępne: ${formatMoney(accountMetrics.data.creditCard.available)}` : 'Ustaw limit karty w Ustawienia → Konta.' : undefined}
        />
        <KpiCard label="Wpływy w tym miesiącu" value={accountMetrics.data?.monthInflow ? formatMoney(accountMetrics.data.monthInflow) : '—'} tone="positive" caption="Wszystkie uznania, także przelewy własne" />
        <KpiCard label="Wypływy w tym miesiącu" value={accountMetrics.data?.monthOutflow ? formatMoney(accountMetrics.data.monthOutflow) : '—'} caption="Wszystkie obciążenia, także przelewy własne" />
        <KpiCard
          label="Bilans w tym miesiącu"
          value={accountMetrics.data ? formatMoney(accountMetrics.data.monthCashflow) : '—'}
          icon={<SwapVertRoundedIcon />}
          tone={monthCashflowMinor === null ? 'neutral' : monthCashflowMinor < 0n ? 'negative' : 'positive'}
          caption={monthCashflowMinor === null ? undefined : monthCashflowMinor < 0n ? 'Wydatki wyższe niż wpływy' : 'Wpływy wyższe niż wydatki'}
        />
        <KpiCard
          label="Bez kategorii"
          value={String(uncategorizedCount)}
          icon={<ReceiptLongOutlinedIcon />}
          tone={uncategorizedCount > 0 ? 'warning' : 'positive'}
          caption={uncategorizedCount > 0 ? 'Przychody i wydatki do przypisania' : 'Wszystko przypisane'}
          iconAction={uncategorizedCount > 0 ? <Tooltip title="Pokaż w tabeli"><IconButton size="small" color="warning" aria-label="Pokaż w tabeli transakcje bez kategorii" data-show-uncategorized onClick={showUncategorized} sx={{ width: 32, height: 32, border: 1, borderColor: 'warning.main', borderRadius: '9px' }}><TableRowsOutlinedIcon sx={{ fontSize: 18 }} /></IconButton></Tooltip> : undefined}
        />
      </Box>

      {manualTransactionDisabled && <ActionAlert tone="info" title="Konto jest nieaktywne." description="Ręczne dodawanie transakcji jest ukryte; import wyciągu nadal działa." />}

      {(activeAccount || isAllBankAccountsSelected) && (
        <TransactionsTable
          transactions={transactions}
          transactionLimit={transactionLimit}
          setTransactionLimit={setTransactionLimit}
          transactionVisibleColumns={transactionVisibleColumns}
          setTransactionVisibleColumns={setTransactionVisibleColumns}
          transactionFilters={transactionFilters}
          setTransactionFilters={setTransactionFilters}
          transactionFilterOptions={transactionFilterOptions}
          transactionSort={transactionSort}
          setTransactionSort={setTransactionSort}
          transactionTableRows={transactionTableRows}
          transactionTableScrollTop={transactionTableScrollTop}
          setTransactionTableScrollTop={setTransactionTableScrollTop}
          transactionCursor={transactionCursor}
          setTransactionCursor={setTransactionCursor}
          transactionCursorStack={transactionCursorStack}
          setTransactionCursorStack={setTransactionCursorStack}
          transactionExportQuery={transactionExportQuery}
          transactionExportAccounts={transactionExportAccounts}
          transactionExportCategories={transactionExportCategories}
          activeCategories={activeCategories}
          updateTransaction={updateTransaction}
          deleteTransaction={deleteTransaction}
        />
      )}

      {activeAccount && (
        <SidePanel
          open={transactionPanel === 'MANUAL' && !manualTransactionDisabled}
          onClose={closeManual}
          eyebrow={`Konto: ${activeAccount.name}`}
          title="Nowa transakcja"
          width={480}
          footer={<Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closeManual}>Zamknij</Button><Button variant="contained" onClick={submitManual} disabled={!canAddManual}>Dodaj transakcję</Button></Stack>}
        >
          <Stack spacing={2}>
            <TextField label="Data" type="date" required value={manualTransactionDate} onChange={(event) => setManualTransactionDate(event.target.value)} InputLabelProps={{ shrink: true }} error={!!manualErrors.date} helperText={manualErrors.date} fullWidth />
            <TextField label="Tytuł" required value={desc} onChange={(event) => setDesc(event.target.value)} error={!!manualErrors.title} helperText={manualErrors.title} multiline maxRows={4} fullWidth />
            <TextField label="Odbiorca/Nadawca" value={manualCounterpartyName} onChange={(event) => setManualCounterpartyName(event.target.value)} fullWidth />
            <TextField label="Typ operacji" required placeholder="np. płatność kartą" value={manualOperationType} onChange={(event) => setManualOperationType(event.target.value)} error={!!manualErrors.operationType} helperText={manualErrors.operationType} fullWidth />
            <Stack direction="row" gap={2} alignItems="flex-start">
              <TextField label={`Kwota (${activeAccount.currency})`} required placeholder="0,00" value={amount} onChange={(event) => setAmount(event.target.value)} inputProps={{ inputMode: 'decimal' }} error={!!manualErrors.amount} helperText={manualErrors.amount} fullWidth />
              <TextField select label="Typ" required value={type} onChange={(event) => setType(event.target.value as TransactionTypeDto)} error={!!manualErrors.type} helperText={manualErrors.type} fullWidth>
                {safeTxTypes.map((txType: TransactionTypeDto) => <MenuItem key={txType} value={txType}>{transactionTypeLabels[txType]}</MenuItem>)}
              </TextField>
            </Stack>
            <TextField select required label="Kategoria" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} error={!!manualErrors.categoryId} helperText={manualErrors.categoryId} fullWidth>
              {safeActiveCategories.map((category: any) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
            </TextField>
            {createTransaction.isError && <Alert severity="error">{createTransaction.error.message}</Alert>}
          </Stack>
        </SidePanel>
      )}

      {activeAccount && (
        <SidePanel
          open={transactionPanel === 'IMPORT'}
          onClose={closePanel}
          eyebrow={`Konto: ${activeAccount.name}`}
          title="Import wyciągu"
          width={920}
          footer={<Stack direction="row" justifyContent="space-between" gap={1} useFlexGap flexWrap="wrap"><Button variant="outlined" onClick={closePanel}>Zamknij</Button><Button variant="contained" disabled={!canConfirmImport || importTransactions.isLoading || !importAccountId} onClick={handleConfirmImport}>{importPreview?.institution === 'CUSTOM' ? 'Zapisz parser i importuj' : 'Importuj'}</Button></Stack>}
        >
          <Stack spacing={2}>
            <StepBar steps={['Plik', 'Kolumny i podgląd', 'Import']} current={importStep} />
            <Alert severity={lastAccountImport.data ? 'info' : 'warning'}>
              <Typography variant="body2" fontWeight={600}>Ostatni import dla konta „{activeAccount.name}”</Typography>
              <Typography variant="caption" display="block">
                {lastAccountImport.isLoading ? 'Sprawdzam historię importów…' : lastAccountImport.data ? `${new Date(lastAccountImport.data.importedAt).toLocaleString('pl-PL')} · ${lastAccountImport.data.fileName} · zaimportowano ${lastAccountImport.data.importedCount}, pominięto ${lastAccountImport.data.skippedCount}` : 'Brak zarejestrowanego importu dla tego konta.'}
              </Typography>
            </Alert>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ xs: 'stretch', sm: 'flex-start' }}>
              <TextField select label="Konto docelowe" value={importAccountId} onChange={(event) => setImportAccountId(event.target.value)} sx={{ minWidth: 260 }}>
                {safeVisibleAccounts.map((account: AccountDto) => <MenuItem key={account.id} value={account.id}>{account.name} · {accountTypeLabels[account.type]} · {account.currency}</MenuItem>)}
              </TextField>
              <TextField select label="Bank / parser" value={importInstitution} onChange={(event) => setImportInstitution(event.target.value as BankInstitutionDto)} sx={{ minWidth: 220 }}>
                {safeBanks.map((bank: BankInstitutionDto) => <MenuItem key={bank} value={bank}>{bank}</MenuItem>)}
              </TextField>
              <Button component="label" variant="outlined" startIcon={<UploadFileOutlinedIcon />} disabled={previewImport.isLoading}>Wybierz CSV/XLSX<input hidden type="file" accept=".csv,.txt,.xlsx" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleImportFile(file); event.target.value = ''; }} /></Button>
            </Stack>
            {previewImport.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa analiza pliku i przygotowanie podglądu importu...</Alert>}
            {importTransactions.isLoading && <Alert severity="info" icon={<CircularProgress size={18} />}>Trwa import transakcji. To może chwilę potrwać przy większych plikach.</Alert>}
            {previewImport.isError && <Alert severity="error">{previewImport.error.message}</Alert>}
            {importTransactions.isError && <Alert severity="error">{importTransactions.error.message}</Alert>}
            {importTransactions.data && <Alert severity="success">Zaimportowano {importTransactions.data.importedCount} z {importTransactions.data.rowCount} wierszy. Pominięto: {importTransactions.data.skippedCount}.</Alert>}
            <SavedParsersPanel accountId={importAccountId} format={importPreview?.format} mapping={importMappingDraft} onSelect={(name, mapping) => { setCustomParserName(name); setImportMappingDraft(mapping); setImportInstitution('CUSTOM'); }} />
            {importPreview?.institution === 'CUSTOM' ? (
              <Card variant="outlined">
                <CardHeader title="Ustawienia własnego parsera" subheader="Wskaż poniżej kolumny daty, opisu i kwoty. Nazwę nadaj w polu własnego parsera powyżej i wybierz Zapisz parser." />
                <CardContent>
                  <FormControlLabel control={<Checkbox checked={assignCustomParser} onChange={(event) => setAssignCustomParser(event.target.checked)} />} label="Przypisz parser do tego konta i wybieraj go automatycznie przy kolejnych importach" />
                </CardContent>
              </Card>
            ) : importPreview ? (
              <Alert severity="info">Zaproponowano mapowanie dla parsera: {importPreview.parserName}. Możesz je poprawić poniżej; po imporcie ustawienie zostanie zapamiętane dla tego banku i formatu pliku.</Alert>
            ) : null}
            {importPreview && <ImportMappingEditor preview={importPreview} mapping={importMappingDraft} onChange={setImportMappingDraft} />}
            {importPreview && <ImportPreviewView preview={importPreview} currency={selectedCurrency} />}
            {importResult && <ImportResultView result={importResult} currency={selectedCurrency} />}
          </Stack>
        </SidePanel>
      )}
    </Stack>
  );
}
