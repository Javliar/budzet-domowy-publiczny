import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, CardHeader, Chip, LinearProgress, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import type { CategoryDto, DataQualityIssueDto, DataQualityReportDto } from '@shared/contracts';
import { Metric, MetricGrid, Row } from '../../ui/layout';
import { fillHeightSx } from '../../ui/fillHeight';

type DataQualityActionProps = {
  categories?: CategoryDto[];
  updateTransaction?: any;
  updateInstrument?: any;
  ignoreDuplicateTransactionGroup?: any;
  onRefresh: () => void;
};

export function SystemStatus({ appInfo, dbStatus, loading }: { appInfo?: { version: string; electron: string; node: string }; dbStatus?: { encrypted: boolean; appliedMigrations: string[]; schemaVersion: string | null }; loading: boolean }): JSX.Element {
  return (
    <Card variant="outlined">
      <CardHeader title="Status systemu" subheader="Proces główny + baza danych" />
      <CardContent>
        {loading ? <LinearProgress /> : (
          <Stack spacing={1}>
            <Row label="Baza zaszyfrowana" value={<Chip size="small" color={dbStatus?.encrypted ? 'success' : 'default'} label={dbStatus?.encrypted ? 'TAK (AES-256)' : 'nie'} />} />
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}

export function DataQualityPanel({
  report,
  loading,
  error,
  onRefresh,
  categories = [],
  updateTransaction,
  updateInstrument,
  ignoreDuplicateTransactionGroup
}: { report?: DataQualityReportDto; loading: boolean; error?: string | null } & DataQualityActionProps): JSX.Element {
  if (loading) {
    return <Card variant="outlined"><CardHeader title="Jakość danych" subheader="Sprawdzam transakcje, portfel, obligacje i konfigurację." /><CardContent><LinearProgress /></CardContent></Card>;
  }
  if (!report) {
    return (
      <Card variant="outlined">
        <CardHeader title="Jakość danych" />
        <CardContent>
          <Alert severity="warning">
            {error ? `Nie udało się pobrać raportu jakości danych: ${error}` : 'Nie udało się pobrać raportu jakości danych.'}
          </Alert>
        </CardContent>
      </Card>
    );
  }
  const summary = report.summary ?? { critical: 0, warning: 0, info: 0, total: 0 };
  const generatedAt = report.generatedAt ? new Date(report.generatedAt).toLocaleString('pl-PL') : 'brak daty';
  const issues = report.issues ?? [];
  return (
    <Stack spacing={2} sx={fillHeightSx}>
      <Card variant="outlined">
        <CardHeader title="Jakość danych" subheader={`Ostatnie sprawdzenie: ${generatedAt}`} action={<Button variant="outlined" onClick={onRefresh}>Odśwież</Button>} />
        <CardContent>
          <MetricGrid>
            <Metric title="Krytyczne" value={summary.critical} tone={summary.critical > 0 ? 'negative' : 'positive'} />
            <Metric title="Ostrzeżenia" value={summary.warning} tone={summary.warning > 0 ? 'negative' : 'positive'} />
            <Metric title="Informacyjne" value={summary.info} />
            <Metric title="Razem" value={summary.total} />
          </MetricGrid>
        </CardContent>
      </Card>

      {issues.length === 0 ? (
        <Alert severity="success">Nie znaleziono problemów jakości danych.</Alert>
      ) : (
        <Stack spacing={1.5} sx={fillHeightSx}>
          {issues.map((issue) => (
            <DataQualityIssueCard
              key={issue.id}
              issue={issue}
              categories={categories}
              updateTransaction={updateTransaction}
              updateInstrument={updateInstrument}
              ignoreDuplicateTransactionGroup={ignoreDuplicateTransactionGroup}
              onRefresh={onRefresh}
            />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

function DataQualityIssueCard({
  issue,
  categories = [],
  updateTransaction,
  updateInstrument,
  ignoreDuplicateTransactionGroup,
  onRefresh
}: { issue: DataQualityIssueDto } & DataQualityActionProps): JSX.Element {
  const severity = issue.severity === 'CRITICAL' ? 'error' : issue.severity === 'WARNING' ? 'warning' : 'info';
  const label = issue.severity === 'CRITICAL' ? 'Krytyczne' : issue.severity === 'WARNING' ? 'Ostrzeżenie' : 'Informacja';
  const [categoryDrafts, setCategoryDrafts] = useState<Record<string, string>>({});
  const [counterpartyDrafts, setCounterpartyDrafts] = useState<Record<string, string>>({});
  const [providerDrafts, setProviderDrafts] = useState<Record<string, string>>({});
  const [currencyDrafts, setCurrencyDrafts] = useState<Record<string, string>>({});
  const activeCategories = categories.filter((category) => category.isActive);
  const currencyOptions = ['PLN', 'USD', 'EUR', 'GBP', 'CHF', 'CZK'];
  const items = issue.items ?? [];
  const hasQuickAction = issue.id === 'uncategorized-transactions' || issue.id === 'missing-counterparty' || issue.id === 'possible-duplicates' || issue.id === 'missing-provider-symbol';

  const mutateAndRefresh = (mutation: any, payload: Record<string, unknown>): void => {
    mutation.mutate(payload, { onSuccess: onRefresh });
  };

  return (
    <Card variant="outlined">
      <CardHeader
        title={<Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap><Typography variant="subtitle1">{issue.title}</Typography><Chip size="small" color={severity} label={label} /><Chip size="small" variant="outlined" label={issue.count} /></Stack>}
        subheader={issue.description}
      />
      {items.length > 0 && (
        <CardContent sx={{ pt: 0, overflowX: 'auto' }}>
          <Table size="small" sx={{ tableLayout: 'auto', minWidth: hasQuickAction ? 860 : 680 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: hasQuickAction ? '32%' : '50%' }}>Pozycja</TableCell>
                <TableCell sx={{ width: hasQuickAction ? '25%' : '50%' }}>Szczegóły</TableCell>
                {hasQuickAction && <TableCell align="right" sx={{ width: '43%' }}>Szybka naprawa</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => {
                const categoryId = categoryDrafts[item.id] ?? '';
                const counterpartyName = counterpartyDrafts[item.id]?.trim() ?? '';
                const providerSymbol = providerDrafts[item.id] ?? '';
                const itemLabel = item.label ?? 'Brak etykiety';
                const tickerFromLabel = itemLabel.split(/\s+/)[0]?.toUpperCase() ?? '';
                const detailsCurrency = item.details?.match(/Waluta:\s*([A-Z]{3})/)?.[1] ?? 'PLN';
                const currency = currencyDrafts[item.id] ?? detailsCurrency;
                return (
                  <TableRow key={item.id} hover>
                    <TableCell title={itemLabel}>{itemLabel}</TableCell>
                    <TableCell title={item.details}>{item.details}</TableCell>
                    {hasQuickAction && (
                      <TableCell align="right">
                        {issue.id === 'uncategorized-transactions' && (
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', xl: 'minmax(180px, 1fr) auto auto' }, gap: 1, alignItems: 'center' }}>
                            <TextField
                              select
                              size="small"
                              label="Kategoria"
                              value={categoryId}
                              onChange={(event) => setCategoryDrafts((drafts) => ({ ...drafts, [item.id]: event.target.value }))}
                              sx={{ minWidth: 0, textAlign: 'left' }}
                            >
                              {activeCategories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
                            </TextField>
                            <Button size="small" variant="contained" sx={{ minWidth: 92, whiteSpace: 'nowrap' }} disabled={!categoryId || !updateTransaction || updateTransaction.isLoading} onClick={() => mutateAndRefresh(updateTransaction, { id: item.id, categoryId, learnRule: false })}>Przypisz</Button>
                            <Button size="small" variant="outlined" sx={{ minWidth: 132, whiteSpace: 'nowrap' }} disabled={!categoryId || !updateTransaction || updateTransaction.isLoading} onClick={() => mutateAndRefresh(updateTransaction, { id: item.id, categoryId, learnRule: true })}>Przypisz + reguła</Button>
                          </Box>
                        )}
                        {issue.id === 'missing-counterparty' && (
                          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(220px, 1fr) auto' }, gap: 1, alignItems: 'center' }}>
                            <TextField
                              size="small"
                              label="Odbiorca / nadawca"
                              value={counterpartyDrafts[item.id] ?? ''}
                              placeholder="Wpisz nazwę z danych transakcji"
                              onChange={(event) => setCounterpartyDrafts((drafts) => ({ ...drafts, [item.id]: event.target.value }))}
                              helperText={`Transakcja: ${itemLabel} · ${item.details}`}
                              sx={{ minWidth: 0, textAlign: 'left' }}
                            />
                            <Button size="small" variant="contained" sx={{ minWidth: 92, whiteSpace: 'nowrap' }} disabled={!counterpartyName || !updateTransaction || updateTransaction.isLoading} onClick={() => mutateAndRefresh(updateTransaction, { id: item.id, counterpartyName })}>Przypisz</Button>
                          </Box>
                        )}
                        {issue.id === 'possible-duplicates' && (
                          <Button size="small" variant="outlined" color="warning" disabled={!ignoreDuplicateTransactionGroup || ignoreDuplicateTransactionGroup.isLoading} onClick={() => mutateAndRefresh(ignoreDuplicateTransactionGroup, { id: item.id })}>
                            Odrzuć zgłoszenie
                          </Button>
                        )}
                        {issue.id === 'missing-provider-symbol' && (
                          <Stack direction={{ xs: 'column', xl: 'row' }} spacing={1} justifyContent="flex-end" alignItems={{ xl: 'center' }}>
                            <TextField
                              size="small"
                              label="Symbol dostawcy"
                              value={providerSymbol}
                              placeholder={tickerFromLabel}
                              onChange={(event) => setProviderDrafts((drafts) => ({ ...drafts, [item.id]: event.target.value.toUpperCase() }))}
                              sx={{ width: 210, flexShrink: 0, textAlign: 'left' }}
                            />
                            <TextField
                              select
                              size="small"
                              label="Waluta"
                              value={currency}
                              onChange={(event) => setCurrencyDrafts((drafts) => ({ ...drafts, [item.id]: event.target.value }))}
                              sx={{ width: 110, flexShrink: 0, textAlign: 'left' }}
                            >
                              {currencyOptions.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                            </TextField>
                            <Button size="small" variant="outlined" sx={{ minWidth: 112, whiteSpace: 'nowrap' }} disabled={!tickerFromLabel || !updateInstrument || updateInstrument.isLoading} onClick={() => mutateAndRefresh(updateInstrument, { id: item.id, providerSymbol: tickerFromLabel, currency })}>Użyj tickera</Button>
                            <Button size="small" variant="contained" sx={{ minWidth: 92, whiteSpace: 'nowrap' }} disabled={(!providerSymbol.trim() && currency === detailsCurrency) || !updateInstrument || updateInstrument.isLoading} onClick={() => mutateAndRefresh(updateInstrument, { id: item.id, providerSymbol: providerSymbol.trim() ? providerSymbol.trim().toUpperCase() : undefined, currency })}>Zapisz</Button>
                          </Stack>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {issue.count > items.length && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>Pokazano {items.length} z {issue.count} rekordów.</Typography>}
        </CardContent>
      )}
    </Card>
  );
}
