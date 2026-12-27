import { Fragment, useEffect, useMemo, useState } from 'react';
import { dashboardNetWorth, outsideCashMinor } from './dashboardCharts';
import { calculatePortfolioSnapshotMetrics, concentrationLimit } from '@shared/portfolioMetrics';
import { focusEventKey, focusGroupCounts, readDismissedFocusEvents, type FocusGroup } from './focusEvents';
import { alpha, Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Skeleton, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography, useTheme } from '@mui/material';
import AccountBalanceOutlinedIcon from '@mui/icons-material/AccountBalanceOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AssuredWorkloadOutlinedIcon from '@mui/icons-material/AssuredWorkloadOutlined';
import LockClockOutlinedIcon from '@mui/icons-material/LockClockOutlined';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import ShowChartRoundedIcon from '@mui/icons-material/ShowChartRounded';
import SwapVertRoundedIcon from '@mui/icons-material/SwapVertRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import { formatMoney } from '../../lib/format';
import { moneyPlnMinor } from '../../lib/pln';
import { Chart } from '../../ui/Chart';
import { trpc } from '../../trpc';
import { sectionLabel } from '../../ui/labels';
import { RefreshIssuesTip } from '../../ui/RefreshIssues';
import { ActionAlert, KpiCard, PageToolbar, ProgressRow, Sparkline } from '../../ui/kit';
import { trimLeadingInactiveMonthlySeries } from '../../lib/chartSeries';
import { fillHeightSx } from '../../ui/fillHeight';

type DashboardMetricProps = {
  label: string;
  value: React.ReactNode;
  caption: React.ReactNode;
  icon: React.ReactNode;
  tone?: 'positive' | 'negative' | 'neutral';
};

function DashboardMetric({ label, value, caption, icon, tone = 'neutral', hero = false, footer }: DashboardMetricProps & { hero?: boolean; footer?: React.ReactNode }): JSX.Element {
  return (
    <Box sx={{ minWidth: 0, gridColumn: hero ? { xs: 'auto', xl: 'span 2' } : undefined }}>
      <KpiCard label={label} value={value} caption={caption} icon={icon} tone={tone} hero={hero} footer={footer} />
    </Box>
  );
}

function SectionHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: React.ReactNode }): JSX.Element {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={2} mb={2} useFlexGap flexWrap="wrap">
      <Box sx={{ minWidth: 0, flex: '1 1 240px' }}>
        <Typography variant="h6" component="h2" sx={{ fontSize: 16, lineHeight: 1.35 }}>{title}</Typography>
      </Box>
      {action}
    </Stack>
  );
}

function AllocationClassesCard({ rows = [], targets, saveTarget }: { rows: any[]; targets: any; saveTarget: any }): JSX.Element {
  const targetByClass = new Map<string, number>((targets?.data ?? []).map((target: any) => [target.classKey, Number(target.targetPct) || 0]));
  const defaultTarget = rows.length ? 100 / rows.length : 0;
  const targetFor = (row: any): number => targetByClass.get(row.classKey) ?? defaultTarget;
  const targetTotal = rows.reduce((sum, row) => sum + targetFor(row), 0);
  const targetValid = Math.abs(targetTotal - 100) < 0.05;
  const totalContribution = rows.reduce((sum, row) => sum + BigInt(row.contribution?.amountMinor ?? row.value?.amountMinor ?? '0'), 0n);
  const totalValue = rows.reduce((sum, row) => sum + BigInt(row.value?.amountMinor ?? '0'), 0n);
  const totalProfit = rows.reduce((sum, row) => sum + BigInt(row.profit?.amountMinor ?? '0'), 0n);
  const save = (row: any, raw: string): void => {
    const value = Number(raw.replace(',', '.'));
    if (Number.isFinite(value)) saveTarget.mutate({ classKey: row.classKey, name: row.name, targetPct: Math.max(0, Math.min(100, value)) });
  };
  return <Card variant="outlined"><CardContent><SectionHeading eyebrow="ALOKACJA" title="Udział klas" />
    {!targetValid && rows.length > 0 && <Alert severity="warning" sx={{ mb: 1.5 }}>Suma targetów wynosi {targetTotal.toFixed(1)}%. Ustaw łącznie 100%.</Alert>}
    <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ width: '100%', minWidth: { xs: 840, lg: 0 }, tableLayout: 'fixed', '& th, & td': { px: 1.25 } }}><TableHead><TableRow><TableCell sx={{ width: '19%' }}>Klasa</TableCell><TableCell align="right">Suma wpłat</TableCell><TableCell align="right">Wartość</TableCell><TableCell align="right">Zysk</TableCell><TableCell align="right">Udział</TableCell><TableCell align="right" sx={{ width: 104 }}>Target</TableCell><TableCell align="right" sx={{ width: 95 }}>Odchylenie</TableCell></TableRow></TableHead><TableBody>
      {rows.map((row) => {
        const target = targetFor(row);
        const diff = row.sharePct - target;
        const profitMinor = BigInt(row.profit?.amountMinor ?? '0');
        return <TableRow key={row.classKey}>
            <TableCell sx={{ fontWeight: 500, whiteSpace: 'normal' }}>{row.name}</TableCell>
            <TableCell align="right">{formatMoney(row.contribution ?? row.value)}</TableCell>
            <TableCell align="right">{formatMoney(row.value)}</TableCell>
            <TableCell align="right" sx={{ color: profitMinor < 0n ? 'error.main' : 'success.main', fontWeight: 500 }}>{formatMoney(row.profit ?? { amountMinor: '0', currency: 'PLN' })}</TableCell>
            <TableCell align="right">{row.sharePct.toFixed(1)}%</TableCell>
            <TableCell align="right"><TextField type="number" size="small" defaultValue={target.toFixed(1)} onBlur={event => save(row, event.target.value)} inputProps={{ min: 0, max: 100, step: .1, 'aria-label': `Target dla ${row.name}` }} sx={{ width: 84, '& .MuiInputBase-input': { px: 1, fontVariantNumeric: 'tabular-nums' } }} /></TableCell>
            <TableCell align="right" sx={{ color: Math.abs(diff) < .05 ? 'text.secondary' : diff > 0 ? 'success.main' : 'warning.main', fontWeight: 500 }}>{diff > 0 ? '+' : ''}{diff.toFixed(1)}%</TableCell>
          </TableRow>;
      })}
      <TableRow sx={{ bgcolor: 'action.hover' }}><TableCell sx={{ fontWeight: 600 }}>Suma</TableCell><TableCell align="right" sx={{ fontWeight: 600 }}>{formatMoney({ amountMinor: totalContribution.toString(), currency: 'PLN' })}</TableCell><TableCell align="right" sx={{ fontWeight: 600 }}>{formatMoney({ amountMinor: totalValue.toString(), currency: 'PLN' })}</TableCell><TableCell align="right" sx={{ fontWeight: 600, color: totalProfit < 0n ? 'error.main' : 'success.main' }}>{formatMoney({ amountMinor: totalProfit.toString(), currency: 'PLN' })}</TableCell><TableCell align="right" sx={{ fontWeight: 600 }}>{totalValue === 0n ? '0,0%' : '100,0%'}</TableCell><TableCell align="right" sx={{ fontWeight: 600 }}>{targetTotal.toFixed(1)}%</TableCell><TableCell /></TableRow>
    </TableBody></Table></Box>
  </CardContent></Card>;
}

type DashboardTileKey = 'metrics' | 'attention' | 'budgets' | 'cashflow' | 'wealth' | 'expenses' | 'allocation';
const DASHBOARD_TILES: Array<{ key: DashboardTileKey; label: string; hint: string }> = [
  { key: 'metrics', label: 'Najważniejsze liczby', hint: 'Majątek netto, wolne środki, portfel, obligacje, lokaty, cashflow' },
  { key: 'attention', label: 'Co warto sprawdzić', hint: 'Alerty i sprawy wymagające reakcji' },
  { key: 'budgets', label: 'Budżety tego miesiąca', hint: 'Wykonanie budżetów w bieżącym miesiącu' },
  { key: 'cashflow', label: 'Przepływy i kondycja finansowa', hint: 'Wykres ostatnich 12 miesięcy' },
  { key: 'wealth', label: 'Majątek i oszczędności', hint: 'Wykres majątku' },
  { key: 'expenses', label: 'Struktura wydatków', hint: 'Wydatki według kategorii' },
  { key: 'allocation', label: 'Udział klas', hint: 'Alokacja aktywów i cele udziałów' }
];

function DashboardTilesDialog({ open, hidden, saving, onToggle, onClose }: { open: boolean; hidden: string[]; saving: boolean; onToggle: (key: DashboardTileKey) => void; onClose: () => void }): JSX.Element {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Kafle na ekranie głównym</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Wyłącz kafle, których nie chcesz widzieć. Ustawienie zapisuje się w tym profilu.</Typography>
        <Stack>
          {DASHBOARD_TILES.map(tile => (
            <FormControlLabel key={tile.key} sx={{ alignItems: 'flex-start', my: 0.5 }} control={<Switch checked={!hidden.includes(tile.key)} disabled={saving} onChange={() => onToggle(tile.key)} inputProps={{ 'aria-label': tile.label }} />}
              label={<Box sx={{ pt: 0.75 }}><Typography variant="body2" fontWeight={600}>{tile.label}</Typography><Typography variant="caption" color="text.secondary">{tile.hint}</Typography></Box>} />
          ))}
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Gotowe</Button></DialogActions>
    </Dialog>
  );
}

export function DashboardTab({
  dashboard,
  depositUnrealizedPnl,
  moneyChart,
  categoryChart,
  dashboardWealthChart,
  savingsInvestmentRows,
  portfolioAllocationTargets,
  upsertPortfolioAllocationTarget,
  previousAppCheckAt,
  startupRefresh,
  dashboardSettings,
  saveDashboardSettings,
  dataQuality,
  wealthOverview,
  profileId,
  budgets,
  portfolioPositions,
  portfolioSnapshot,
  portfolioFxRates,
  portfolioLoaded,
  bonds,
  bankDeposits,
  recurringPayments,
  onOpenPortfolio,
  onOpenSavings,
  onOpenPlanner,
  onOpenReports,
  onOpenAccounts,
  onOpenBudgets,
  onOpenWealth
}: any): JSX.Element {
  const theme = useTheme();
  const [tilesOpen, setTilesOpen] = useState(false);
  const hiddenTiles: string[] = dashboardSettings?.data?.hiddenTiles ?? [];
  const show = (key: DashboardTileKey): boolean => !hiddenTiles.includes(key);
  const toggleTile = (key: DashboardTileKey): void => {
    const next = hiddenTiles.includes(key) ? hiddenTiles.filter(item => item !== key) : [...hiddenTiles, key];
    saveDashboardSettings?.mutate({ hiddenTiles: next });
  };
  const [focusGroup, setFocusGroup] = useState<FocusGroup | 'ALL'>('ALL');
  const [dismissedFocusItemIds, setDismissedFocusItemIds] = useState<string[]>(() => readDismissedFocusEvents(profileId ?? ''));
  useEffect(() => { setDismissedFocusItemIds(readDismissedFocusEvents(profileId ?? '')); }, [profileId]);
  const dismissFocusItems = (items: any[]): void => {
    setDismissedFocusItemIds(current => {
      const next = [...new Set([...current, ...items.map(focusEventKey)])].slice(-2000);
      try { window.localStorage.setItem(`focus-dismissed-v2:${profileId ?? ''}`, JSON.stringify(next)); } catch { /* Działa również bez dostępu do zapisu preferencji. */ }
      return next;
    });
  };
  const data = dashboard.data;
  const snapshotMetrics=calculatePortfolioSnapshotMetrics(portfolioSnapshot);
  const wealthComplete = snapshotMetrics.complete && data?.fx?.complete!==false && wealthOverview?.data?.fx?.complete!==false;
  // Przy starcie portfel i ceny dopiero się wczytują/odświeżają — wtedy to nie jest „niepełna wycena”, tylko oczekiwanie.
  const valuationPending = !portfolioLoaded || !data || startupRefresh?.status === 'running';
  const livePortfolioMetrics = {
    value: {amountMinor:snapshotMetrics.totalValueMinor.toString(),currency:'PLN'},
    pnl: {amountMinor:snapshotMetrics.unrealizedPnlMinor.toString(),currency:'PLN'}
  };
  const portfolioPnl = livePortfolioMetrics.pnl;
  const cashflowMinor = BigInt(data?.monthlyCashflow?.amountMinor ?? '0');
  const bondsPnlMinor = BigInt(data?.bondsUnrealizedPnl?.amountMinor ?? '0');
  const depositsPnl = depositUnrealizedPnl ?? data?.depositsUnrealizedPnl ?? { amountMinor: '0', currency: 'PLN' };
  const depositsPnlMinor = BigInt(depositsPnl.amountMinor ?? '0');
  const attention = dashboardSettings?.data?.attentionCenter ?? { recurringPayments: true, investmentAnalysis: true, deposits: true, bonds: true, liabilities: true, dataQuality: true, budgetsAndGoals: true };
  const totalUnrealizedMinor = BigInt(portfolioPnl.amountMinor ?? '0') + bondsPnlMinor + depositsPnlMinor;
  // Gotówka poza bankiem (Majątek → aktywa, zaznaczone do dashboardu) należy do „Wolnych środków”; w majątku netto jest już jako aktywo.
  const outsideCash = outsideCashMinor(wealthOverview?.data?.customAssets);
  const wealth = wealthOverview?.data;
  // Bez danych o długach kwota byłaby zawyżona, więc do ich wczytania kafel pokazuje „—”.
  const netWorth = data && wealth ? dashboardNetWorth([data.cashBalance, livePortfolioMetrics.value, data.bondsValue, data.depositsValue], wealth) : null;
  const netWorthReady = wealthComplete && netWorth !== null;
  const netWorthPending = valuationPending || (!wealth && !wealthOverview?.isError);
  const daysUntil = (date: string): number => Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
  const missingTickerItems = !attention.dataQuality ? [] : (portfolioPositions ?? []).filter((position: any) => position.status === 'OPEN' && (!position.ticker?.trim() || !position.currentPrice)).slice(0, 2).map((position: any) => ({
    id: `ticker-${position.id}`,
    title: `Uzupełnij ticker dla: ${position.name || position.ticker || 'pozycja bez nazwy'}`,
    meta: 'Nie można pobrać aktualnej wyceny z Yahoo Finance.',
    severity: 'warning',
    action: 'portfolio',
    actionLabel: 'Edytuj ticker',
    instrumentId: position.instrumentId
  }));
  const maturityItems = [
    ...(!attention.bonds ? [] : (bonds?.data ?? []).filter((bond: any) => !bond.isRedeemed && daysUntil(bond.maturityDate) >= 0 && daysUntil(bond.maturityDate) <= 60).map((bond: any) => ({ id: `bond-${bond.id}`, title: `Zbliża się wykup obligacji ${bond.seriesCode}`, meta: `${new Date(bond.maturityDate).toLocaleDateString('pl-PL')} · za ${daysUntil(bond.maturityDate)} dni`, severity: 'info', action: 'savings', actionLabel: 'Otwórz obligacje' }))),
    ...(!attention.deposits ? [] : (bankDeposits?.data ?? []).filter((deposit: any) => !deposit.isMatured && daysUntil(deposit.maturityDate) >= 0 && daysUntil(deposit.maturityDate) <= 30).map((deposit: any) => ({ id: `deposit-${deposit.id}`, title: `Kończy się lokata: ${deposit.name}`, meta: `${new Date(deposit.maturityDate).toLocaleDateString('pl-PL')} · za ${daysUntil(deposit.maturityDate)} dni`, severity: 'info', action: 'savings', actionLabel: 'Otwórz lokaty' })))
  ];
  const paymentItems = !attention.recurringPayments ? [] : (recurringPayments?.data ?? []).filter((payment: any) => payment.isActive && payment.daysUntilNextPayment <= (payment.reminderDaysBefore ?? 5)).map((payment: any) => ({
    id: `payment-${payment.id}`,
    eventDate: payment.nextPaymentDate,
    title: `Nadchodząca płatność: ${payment.name}`,
    meta: `${new Date(payment.nextPaymentDate).toLocaleDateString('pl-PL')} · ${formatMoney({ amountMinor: payment.amountMinor, currency: payment.currency })}${payment.note ? ` · ${payment.note}` : ''}`,
    severity: payment.daysUntilNextPayment <= 1 ? 'warning' : 'info',
    action: 'planner',
    actionLabel: 'Otwórz planer'
  }));
  const marketMoveItems = !attention.investmentAnalysis ? [] : (portfolioPositions ?? []).filter((position: any) => position.status === 'OPEN' && Number.isFinite(Number(position.dailyChangePct)) && Math.abs(Number(position.dailyChangePct)) >= 5).map((position: any) => ({
    id: `move-${position.id}`,
    eventDate: (position.quoteDate ?? new Date().toISOString()).slice(0, 10),
    title: `${position.ticker}: nagła ${Number(position.dailyChangePct) >= 0 ? 'zmiana w górę' : 'przecena'} ${Math.abs(Number(position.dailyChangePct)).toFixed(2)}%`,
    meta: 'Zmiana dzienna przekroczyła 5%.',
    severity: 'warning',
    action: 'portfolio',
    actionLabel: 'Otwórz portfel',
    instrumentId: position.instrumentId
  }));
  // Koncentracja: spółka (wszystkie konta razem, PLN) powyżej progu udziału z profilu ryzyka.
  const concentrationItems = (() => {
    if (!attention.investmentAnalysis) return [];
    const rates = new Map<string, number>((portfolioFxRates ?? []).map((r: any): [string, number] => [String(r.currency).toUpperCase(), Number(r.rate)]));
    const open = (portfolioPositions ?? []).filter((p: any) => p.status === 'OPEN');
    const pln = (p: any) => { const c = String(p.value?.currency ?? 'PLN').toUpperCase(); const r = c === 'PLN' ? 1 : rates.get(c); return r ? Number(p.value?.amountMinor ?? 0) / 100 * r : null; };
    const values = open.map(pln);
    if (!open.length || values.some((v: number | null) => v === null)) return [];
    const total = values.reduce((a: number, v: number | null) => a + (v ?? 0), 0);
    const byCompany = new Map<string, { ticker: string; instrumentId: string; value: number }>();
    open.forEach((p: any, i: number) => { const key = String(p.providerSymbol || p.ticker).toUpperCase(); const cur = byCompany.get(key) ?? { ticker: p.ticker, instrumentId: p.instrumentId, value: 0 }; cur.value += values[i] ?? 0; byCompany.set(key, cur); });
    const profile = (dashboardSettings?.data as any)?.positionRiskProfile ?? 'BALANCED';
    const limit = concentrationLimit(profile);
    return [...byCompany.entries()].filter(([, c]) => total > 0 && c.value / total * 100 >= limit).map(([key, c]) => {
      const share = c.value / total * 100;
      return { id: `concentration-${key}`, title: `${c.ticker}: udział w portfelu ${share.toLocaleString('pl-PL', { maximumFractionDigits: 1 })}% — powyżej progu ${limit}%`, meta: `Koncentracja portfela · próg ${profile === 'DEFENSIVE' ? 'ostrożny' : profile === 'AGGRESSIVE' ? 'swobodny' : 'zrównoważony'}`, severity: 'warning', action: 'portfolio', actionLabel: 'Otwórz portfel', instrumentId: c.instrumentId };
    });
  })();
  const liabilityItems = !attention.liabilities ? [] : (wealthOverview?.data?.liabilities ?? []).filter((item: any) => item.dueDate && daysUntil(item.dueDate) >= 0 && daysUntil(item.dueDate) <= 60).map((item: any) => ({ id: `liability-${item.id}`, title: `Zbliża się termin zobowiązania: ${item.name}`, meta: `${new Date(item.dueDate).toLocaleDateString('pl-PL')} · za ${daysUntil(item.dueDate)} dni`, severity: daysUntil(item.dueDate) <= 14 ? 'warning' : 'info', action: 'wealth', actionLabel: 'Otwórz zobowiązania' }));
  const goalItems = !attention.budgetsAndGoals ? [] : (wealthOverview?.data?.goals ?? []).filter((item: any) => !item.isArchived && item.targetDate && item.progressPct < 100 && daysUntil(item.targetDate) >= 0 && daysUntil(item.targetDate) <= 30).map((item: any) => ({ id: `goal-${item.id}`, title: `Zbliża się termin celu: ${item.name}`, meta: `${new Date(item.targetDate).toLocaleDateString('pl-PL')} · wykonano ${Number(item.progressPct).toFixed(0)}%`, severity: 'info', action: 'budgets', actionLabel: 'Otwórz cele' }));
  const budgetItems = !attention.budgetsAndGoals ? [] : (budgets?.data ?? []).filter((item: any) => BigInt(item.actual?.amountMinor ?? '0') > BigInt(item.planned?.amountMinor ?? '0')).slice(0, 3).map((item: any) => ({ id: `budget-${item.id}`, title: `Przekroczony budżet: ${item.categoryName}`, meta: `${String(item.month).padStart(2, '0')}.${item.year} · ${formatMoney(item.actual)} z planowanych ${formatMoney(item.planned)}`, severity: 'warning', action: 'budgets', actionLabel: 'Otwórz budżety' }));
  const dataQualityItems = !attention.dataQuality ? [] : (dataQuality?.data?.issues ?? []).filter((issue: any) => issue.count > 0).slice(0, 2).map((issue: any) => {
    const portfolioIssue = ['missing-market-prices', 'stale-market-prices', 'missing-provider-symbol'].includes(issue.id);
    return { id: `quality-${issue.id}`, title: `${issue.title}: ${issue.count}`, meta: issue.description, severity: issue.severity === 'INFO' ? 'info' : 'warning', action: portfolioIssue ? 'portfolio' : 'accounts', actionLabel: portfolioIssue ? 'Otwórz portfel inwestycyjny' : 'Otwórz konta i transakcje' };
  });
  const inGroup = (group: FocusGroup) => (item: any) => ({ ...item, group });
  const allFocusItems = [
    ...missingTickerItems.map(inGroup('DATA')),
    ...maturityItems.map(inGroup('SAVINGS')),
    ...paymentItems.map(inGroup('PAYMENTS')),
    ...concentrationItems.map(inGroup('INVESTMENTS')),
    ...marketMoveItems.map(inGroup('INVESTMENTS')),
    ...liabilityItems.map(inGroup('PAYMENTS')),
    ...goalItems.map(inGroup('BUDGETS')),
    ...budgetItems.map(inGroup('BUDGETS')),
    ...dataQualityItems.map(inGroup('DATA'))
  ];
  const seenFocusEvents = new Set<string>();
  const focusItems = allFocusItems.filter((item: any) => {
    const key = focusEventKey(item);
    if (dismissedFocusItemIds.includes(key) || seenFocusEvents.has(key)) return false;
    seenFocusEvents.add(key);
    return true;
  });
  const focusGroups = focusGroupCounts(focusItems);
  const activeFocusGroup = focusGroup !== 'ALL' && focusGroups.some((g) => g.key === focusGroup) ? focusGroup : 'ALL';
  const visibleFocusItems = activeFocusGroup === 'ALL' ? focusItems : focusItems.filter((item: any) => item.group === activeFocusGroup);
  const focusSections = activeFocusGroup === 'ALL' && focusGroups.length > 1
    ? focusGroups.map((g) => ({ key: g.key, label: g.label as string | null, items: focusItems.filter((item: any) => item.group === g.key) }))
    : [{ key: activeFocusGroup, label: null as string | null, items: visibleFocusItems }];
  const reactionPhrase = focusItems.length === 1 ? '1 sprawę wymagającą reakcji' : focusItems.length >= 2 && focusItems.length <= 4 ? `${focusItems.length} sprawy wymagające reakcji` : `${focusItems.length} spraw wymagających reakcji`;
  const handleFocusItem = (item: any): void => {
    if (item.action === 'portfolio') onOpenPortfolio(item.instrumentId);
    else if (item.action === 'savings') onOpenSavings();
    else if (item.action === 'planner') onOpenPlanner();
    else if (item.action === 'wealth') onOpenWealth();
    else if (item.action === 'budgets') onOpenBudgets();
    else if (item.action === 'accounts') onOpenAccounts();
  };

  // Trend majątku netto (ostatnie 12 miesięcy z danymi) do kafla głównego.
  const netWorthTrend = trimLeadingInactiveMonthlySeries((data?.monthlySeries ?? []) as any[]).filter((row: any) => row.netWorthMinor !== undefined && row.netWorthMinor !== null).slice(-12).map((row: any) => Number(BigInt(row.netWorthMinor)) / 100);
  const now = new Date();
  const currentBudgets = (budgets?.data ?? [])
    .filter((item: any) => item.year === now.getFullYear() && item.month === now.getMonth() + 1)
    .map((item: any) => ({ ...item, planned: item.pln?.planned ?? item.planned, actual: item.pln?.actual ?? item.actual }))
    .sort((a: any, b: any) => Number(BigInt(b.planned.amountMinor) - BigInt(a.planned.amountMinor)))
    .slice(0, 6);
  const focusTone = (item: any): 'warning' | 'info' => item.severity === 'warning' ? 'warning' : 'info';

  return (
    <Stack spacing={2.25} sx={fillHeightSx}>
      {dashboard.isError && <Alert severity="error">Nie udało się wczytać dashboardu: {dashboard.error.message}</Alert>}

      <Box>
        <PageToolbar
          title="Przegląd finansów"
          showContext
          context={data ? focusItems.length ? <Box component="span" fontWeight={600} color="warning.main">Masz {reactionPhrase}.</Box> : 'Dzisiaj nic nie wymaga Twojej reakcji.' : 'Łączymy finanse domowe, majątek i decyzje inwestycyjne w jednym miejscu.'}
          actions={<><Button variant="text" data-tour="customize-dashboard" startIcon={<TuneRoundedIcon />} onClick={() => setTilesOpen(true)}>Dostosuj</Button><Button variant="contained" onClick={onOpenReports}>Pełny raport</Button></>}
        />
            <Stack direction="row" alignItems="center" spacing={0.75} mt={0.75} sx={{ color: startupRefresh?.status === 'partial' ? 'warning.main' : startupRefresh?.status === 'running' ? 'primary.main' : 'text.secondary' }}>
              {startupRefresh?.status === 'running'
                ? <CircularProgress size={14} thickness={5} color="inherit" />
                : startupRefresh?.status === 'partial' ? <ErrorOutlineRoundedIcon sx={{ fontSize: 16 }} /> : <CheckCircleOutlineRoundedIcon sx={{ fontSize: 16 }} />}
              <Typography variant="caption">
                {startupRefresh?.status === 'running'
                  ? `${startupRefresh.label} · ${startupRefresh.progress}%`
                  : startupRefresh?.status === 'disabled'
                    ? 'Automatyczne odświeżanie przy uruchomieniu jest wyłączone.'
                  : startupRefresh?.completedAt
                    ? <><RefreshIssuesTip issues={startupRefresh.issues} placement="bottom">{startupRefresh.status === 'partial' ? 'Część danych wymaga ponownego odświeżenia' : 'Dane odświeżone'}</RefreshIssuesTip>{` · ${new Date(startupRefresh.completedAt).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`}</>
                    : 'Dane zostaną odświeżone po uruchomieniu.'}
              </Typography>
            </Stack>
      </Box>

      <DashboardTilesDialog open={tilesOpen} hidden={hiddenTiles} saving={Boolean(saveDashboardSettings?.isPending)} onToggle={toggleTile} onClose={() => setTilesOpen(false)} />

      {show('metrics') && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(7, minmax(0, 1fr))' }, gap: 2 }}>
        <DashboardMetric
          hero
          footer={netWorthReady ? <Sparkline values={netWorthTrend} label="Majątek netto w ostatnich miesiącach" /> : undefined}
          label="Majątek netto"
          value={netWorthReady ? formatMoney({ amountMinor: netWorth.netWorthMinor.toString(), currency: 'PLN' }) : netWorthPending ? '—' : "Niepełna wycena"}
          caption={!netWorthReady ? (netWorthPending ? "Aktualizuję ceny i kursy walut…" : "Odśwież ceny i kursy walut portfela") : <>
            {netWorth.liabilitiesMinor > 0n && <Box component="span" display="block">Po odjęciu długów: {formatMoney({ amountMinor: netWorth.liabilitiesMinor.toString(), currency: 'PLN' })}</Box>}
            {netWorth.hiddenAssetsMinor > 0n && <Box component="span" display="block">Bez aktywów wyłączonych z dashboardu: {formatMoney({ amountMinor: netWorth.hiddenAssetsMinor.toString(), currency: 'PLN' })}</Box>}
            <Box component="span" display="block">Niezrealizowany zysk łącznie: {formatMoney({ amountMinor: totalUnrealizedMinor.toString(), currency: 'PLN' })}</Box>
          </>}
          tone={totalUnrealizedMinor < 0n || (netWorth?.netWorthMinor ?? 0n) < 0n ? 'negative' : 'positive'}
          icon={<AccountBalanceOutlinedIcon fontSize="small" />}
        />
        <DashboardMetric label="Wolne środki" value={data ? formatMoney({ amountMinor: (BigInt(data.cashBalance.amountMinor) + outsideCash).toString(), currency: data.cashBalance.currency }) : '—'} caption={outsideCash > 0n && data ? `Konta ${formatMoney(data.cashBalance)} + gotówka poza bankiem ${formatMoney({ amountMinor: outsideCash.toString(), currency: 'PLN' })}` : 'Konta bankowe i gotówka'} icon={<AccountBalanceWalletOutlinedIcon fontSize="small" />} />
        <DashboardMetric label="Portfel inwestycyjny" value={portfolioLoaded && !snapshotMetrics.complete ? (valuationPending ? '—' : "Niepełna wycena") : data && portfolioLoaded ? formatMoney(livePortfolioMetrics.value) : '—'} caption={portfolioLoaded && !snapshotMetrics.complete && valuationPending ? 'Aktualizuję ceny i kursy walut…' : portfolioLoaded && !snapshotMetrics.complete ? `Brakuje cen lub kursów: ${snapshotMetrics.missingCurrencies.join(", ") || "sprawdź notowania"}` : portfolioLoaded ? `${(portfolioPositions ?? []).some((p: any) => p.status === 'OPEN' && !p.currentPrice) ? 'Wycena szacunkowa — część pozycji bez notowania. ' : ''}Niezrealizowany zysk: ${formatMoney(portfolioPnl)}` : 'Ładowanie danych portfela'} tone={BigInt(portfolioPnl.amountMinor) < 0n ? 'negative' : 'positive'} icon={<ShowChartRoundedIcon fontSize="small" />} />
        <DashboardMetric label="Obligacje" value={data ? formatMoney(data.bondsValue) : '—'} caption={`Niezrealizowany zysk: ${formatMoney({ amountMinor: bondsPnlMinor.toString(), currency: 'PLN' })}`} tone={bondsPnlMinor < 0n ? 'negative' : 'positive'} icon={<AssuredWorkloadOutlinedIcon fontSize="small" />} />
        <DashboardMetric label="Lokaty" value={data ? formatMoney(data.depositsValue) : '—'} caption={`Niezrealizowany zysk: ${formatMoney(depositsPnl)}`} tone={depositsPnlMinor < 0n ? 'negative' : 'positive'} icon={<LockClockOutlinedIcon fontSize="small" />} />
        <DashboardMetric label="Cashflow miesiąca" value={data ? formatMoney(data.monthlyCashflow) : '—'} caption={data ? <><Box component="span" display="block" color="success.main">{formatMoney(data.monthlyIncome)} wpływów</Box><Box component="span" display="block" color="error.main">{formatMoney(data.monthlyExpense)} wydatków</Box></> : 'Bieżący miesiąc'} tone={cashflowMinor < 0n ? 'negative' : 'positive'} icon={<SwapVertRoundedIcon fontSize="small" />} />
      </Box>}

      {(show('attention') || show('budgets')) && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: show('attention') && show('budgets') ? 'minmax(0, 1.55fr) minmax(300px, .65fr)' : '1fr' }, gap: 1.75 }}>
        {show('attention') && <Card variant="outlined">
          <CardContent>
            <SectionHeading eyebrow="CENTRUM UWAGI" title="Co warto sprawdzić" action={<Stack direction="row" spacing={1} alignItems="center"><Chip size="small" color={focusItems.length ? 'warning' : 'default'} icon={<NotificationsActiveOutlinedIcon />} label={focusItems.length} /><Button size="small" disabled={!visibleFocusItems.length} onClick={() => dismissFocusItems(visibleFocusItems)}>{activeFocusGroup === 'ALL' ? 'Wyczyść wszystkie' : 'Wyczyść kategorię'}</Button></Stack>} />
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: -0.75, mb: 1.25 }}>
              {previousAppCheckAt
                ? `Zmiany od poprzedniego uruchomienia: ${new Date(previousAppCheckAt).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.`
                : 'Pierwsze sprawdzenie dla tego profilu.'}
            </Typography>
            {focusGroups.length > 1 && <Stack direction="row" gap={0.75} useFlexGap flexWrap="wrap" sx={{ mb: 1.25 }} role="tablist" aria-label="Kategorie przypomnień" data-focus-groups>
              {[{ key: 'ALL' as const, label: 'Wszystkie', count: focusItems.length }, ...focusGroups].map((g) => (
                <Chip key={g.key} role="tab" aria-selected={activeFocusGroup === g.key} size="small" clickable label={`${g.label} · ${g.count}`} color={activeFocusGroup === g.key ? 'primary' : 'default'} variant={activeFocusGroup === g.key ? 'filled' : 'outlined'} onClick={() => setFocusGroup(g.key)} />
              ))}
            </Stack>}
            <Stack
              spacing={1}
              sx={{
                maxHeight: visibleFocusItems.length > 8 ? 568 : 'none',
                overflowY: visibleFocusItems.length > 8 ? 'auto' : 'visible',
                pr: visibleFocusItems.length > 8 ? 0.75 : 0,
                scrollbarColor: `${alpha(theme.palette.primary.main, 0.5)} transparent`
              }}
            >
              {focusSections.map((section) => (
                <Fragment key={section.key}>
                  {section.label && <Typography variant="caption" sx={{ fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: 'text.secondary', pt: 0.5 }} data-focus-section={section.key}>{section.label} · {section.items.length}</Typography>}
                  {section.items.map((item: any) => (
                    <Stack key={item.id} direction="row" alignItems="center" gap={0.5}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <ActionAlert tone={focusTone(item)} title={item.title} description={item.meta} actionLabel={item.actionLabel} onAction={() => handleFocusItem(item)} />
                      </Box>
                      <Tooltip title="Pomiń" arrow><IconButton size="small" aria-label={`Pomiń: ${item.title}`} onClick={() => dismissFocusItems([item])}><CloseRoundedIcon fontSize="small" /></IconButton></Tooltip>
                    </Stack>
                  ))}
                </Fragment>
              ))}
              {!focusItems.length && <Box sx={{ py: 3, textAlign: 'center' }}><Typography fontWeight={600}>Wszystko pod kontrolą</Typography><Typography variant="body2" color="text.secondary">Brak nowych alertów i pilnych odchyleń.</Typography></Box>}
            </Stack>
          </CardContent>
        </Card>}
        {show('budgets') && <Card variant="outlined">
          <CardContent>
            <SectionHeading eyebrow="PLAN" title="Budżety tego miesiąca" action={<Button size="small" onClick={onOpenBudgets}>Wszystkie</Button>} />
            {currentBudgets.length ? (
              <Stack spacing={1.75}>
                {currentBudgets.map((item: any) => {
                  const actual = Number(BigInt(item.actual.amountMinor));
                  const planned = Number(BigInt(item.planned.amountMinor));
                  const pct = planned > 0 ? actual / planned * 100 : 0;
                  const tone = actual > planned ? 'negative' : pct >= 90 ? 'warning' : 'primary';
                  return <ProgressRow key={item.id} label={item.categoryName} value={actual} max={planned} tone={tone} valueLabel={`${formatMoney(item.actual)} / ${formatMoney(item.planned)} · ${pct.toFixed(0)}%`} />;
                })}
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">Brak budżetów na ten miesiąc. <Button size="small" onClick={onOpenBudgets}>Zaplanuj budżet</Button></Typography>
            )}
          </CardContent>
        </Card>}
      </Box>}

      {(show('cashflow') || show('wealth')) && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', xl: show('cashflow') && show('wealth') ? 'repeat(2, minmax(0, 1fr))' : '1fr' }, gap: 1.75 }}>
        {show('cashflow') && <Card variant="outlined"><CardContent><SectionHeading eyebrow="OSTATNIE 12 MIESIĘCY" title="Przepływy i kondycja finansowa" action={<Button size="small" onClick={onOpenReports}>Pełny raport</Button>} /><Chart option={moneyChart} height={340} /></CardContent></Card>}
        {show('wealth') && <Card variant="outlined"><CardContent><SectionHeading eyebrow="MAJĄTEK" title="Majątek i oszczędności" action={<Button size="small" onClick={onOpenWealth}>Szczegóły</Button>} />{wealthComplete && !valuationPending ? <Chart option={dashboardWealthChart} height={340} /> : valuationPending ? <Skeleton variant="rounded" height={340} aria-label="Wczytywanie wykresu majątku" /> : <Typography variant="body2" color="text.secondary">Wykres będzie dostępny po uzupełnieniu wyceny portfela.</Typography>}</CardContent></Card>}
      </Box>}

      {show('expenses') && <Card variant="outlined"><CardContent><SectionHeading eyebrow="WYDATKI" title="Struktura wydatków" action={<Button size="small" onClick={onOpenReports}>Szczegóły</Button>} /><Chart option={categoryChart} height={310} /></CardContent></Card>}

        {!show('allocation') ? null : valuationPending ? <Skeleton variant="rounded" height={220} aria-label="Wczytywanie udziału klas" /> : wealthComplete ? <AllocationClassesCard rows={savingsInvestmentRows} targets={portfolioAllocationTargets} saveTarget={upsertPortfolioAllocationTarget} /> : <Alert severity="warning">Niepełna wycena portfela. Odśwież brakujące ceny i kursy walut, aby zobaczyć udziały klas.</Alert>}
    </Stack>
  );
}
