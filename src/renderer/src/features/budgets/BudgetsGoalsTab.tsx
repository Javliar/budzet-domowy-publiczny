import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, CardHeader, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import { formatDateISO, formatMoney, majorToMinor } from '../../lib/format';
import { SidePanel } from '../../ui/kit';
import { TableActionButton } from '../../ui/tableTools';
import { fillHeightSx } from '../../ui/fillHeight';

const minorToInput = (minor: string): string => (Number(BigInt(minor)) / 100).toFixed(2).replace('.', ',');
const isoDateInput = (iso?: string | null): string => iso ? new Date(iso).toISOString().slice(0, 10) : '';
const dateOrNull = (value: string): string | null => value ? new Date(`${value}T12:00:00`).toISOString() : null;

export function BudgetsGoalsTab({
  panel,
  setPanel,
  goalName,
  setGoalName,
  goalType,
  setGoalType,
  financialGoalTypes,
  financialGoalLabels,
  goalTarget,
  setGoalTarget,
  goalCurrent,
  setGoalCurrent,
  goalTargetDate,
  setGoalTargetDate,
  createFinancialGoal,
  createMonthlyBudget,
  createAnnualBudget,
  updateFinancialGoal,
  budgetMonth,
  setBudgetMonth,
  budgetScope,
  setBudgetScope,
  budgetCategoryName,
  setBudgetCategoryName,
  activeCategories,
  budgetAmount,
  setBudgetAmount,
  handleCreateMonthlyBudget,
  wealthOverview,
  deleteFinancialGoal,
  budgetFilterMonth,
  setBudgetFilterMonth,
  budgetFilterCategory,
  setBudgetFilterCategory,
  budgets,
  filteredBudgets,
  editingBudgetId,
  editingBudgetCategoryName,
  setEditingBudgetCategoryName,
  editingBudgetAmount,
  setEditingBudgetAmount,
  updateMonthlyBudget,
  handleSaveBudgetEdit,
  setEditingBudgetId,
  handleStartBudgetEdit,
  deleteMonthlyBudget
}: any): JSX.Element {
  // Panel otwierają przyciski w pasku strony (App, prawy górny róg), jak w „Konta i transakcje”.
  const closePanel = (): void => setPanel(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalDraft, setGoalDraft] = useState({ name: '', type: '', target: '', current: '', targetDate: '' });
  const [budgetSortKey, setBudgetSortKey] = useState<'month' | 'category' | 'planned' | 'actual' | 'remaining'>('month');
  const [budgetSortDir, setBudgetSortDir] = useState<'asc' | 'desc'>('desc');
  const [budgetLimit, setBudgetLimit] = useState(() => Number(window.localStorage.getItem('budzet-domowy:budget-row-limit')) || 25);
  const [budgetPage, setBudgetPage] = useState(0);
  useEffect(() => { window.localStorage.setItem('budzet-domowy:budget-row-limit', String(budgetLimit)); setBudgetPage(0); }, [budgetLimit]);

  const expenseCategories = activeCategories.filter((category: any) => category.kind === 'EXPENSE');
  const [budgetYearValue, budgetMonthValue] = String(budgetMonth || '').split('-');
  const selectedBudgetMonthNumber = String(Number(budgetMonthValue || new Date().getMonth() + 1));
  const canSubmitBudget = Boolean(budgetCategoryName && budgetYearValue && Number(budgetYearValue) >= 2000 && Number(budgetYearValue) <= 2100 && selectedBudgetMonthNumber && budgetAmount.trim());
  const setBudgetYearPart = (year: string): void => {
    const month = String(Number(budgetMonthValue || new Date().getMonth() + 1)).padStart(2, '0');
    setBudgetMonth(`${year}-${month}`);
  };
  const setBudgetMonthPart = (month: string): void => {
    const year = budgetYearValue || String(new Date().getFullYear());
    setBudgetMonth(`${year}-${String(Number(month)).padStart(2, '0')}`);
  };
  const budgetCategories = useMemo(
    () => Array.from(new Set((budgets.data ?? []).map((budget: any) => budget.categoryName))).sort((a, b) => String(a).localeCompare(String(b), 'pl', { numeric: true })),
    [budgets.data]
  );
  const displayBudgets = useMemo(() => filteredBudgets.slice().sort((a: any, b: any) => {
    const factor = budgetSortDir === 'asc' ? 1 : -1;
    const value = (budget: any): string | number => {
      if (budgetSortKey === 'month') return `${budget.year}-${String(budget.month).padStart(2, '0')}`;
      if (budgetSortKey === 'category') return budget.categoryName;
      return Number(BigInt(budget[budgetSortKey].amountMinor));
    };
    const left = value(a);
    const right = value(b);
    return (typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right), 'pl', { numeric: true })) * factor;
  }), [budgetSortDir, budgetSortKey, filteredBudgets]);
  const budgetPageCount = Math.max(1, Math.ceil(displayBudgets.length / budgetLimit));
  const pagedBudgets = displayBudgets.slice(budgetPage * budgetLimit, (budgetPage + 1) * budgetLimit);

  const startGoalEdit = (goal: any): void => {
    setEditingGoalId(goal.id);
    setGoalDraft({
      name: goal.name,
      type: goal.type,
      target: minorToInput(goal.targetAmount.amountMinor),
      current: minorToInput(goal.currentAmount.amountMinor),
      targetDate: isoDateInput(goal.targetDate)
    });
  };

  const saveGoalEdit = (goal: any): void => {
    updateFinancialGoal.mutate({
      id: goal.id,
      name: goalDraft.name,
      type: goalDraft.type,
      targetAmountMinor: majorToMinor(goalDraft.target, goal.targetAmount.currency),
      currentAmountMinor: majorToMinor(goalDraft.current, goal.currentAmount.currency),
      currency: goal.targetAmount.currency,
      targetDate: dateOrNull(goalDraft.targetDate)
    }, { onSuccess: () => setEditingGoalId(null) });
  };

  return (
    <Stack spacing={3} sx={fillHeightSx}>
      <SidePanel open={panel === 'GOAL'} onClose={closePanel} eyebrow="Plan" title="Nowy cel finansowy" width={480}
        footer={<Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closePanel}>Zamknij</Button><Button variant="contained" onClick={() => createFinancialGoal.mutate({ name: goalName, type: goalType, targetAmountMinor: majorToMinor(goalTarget, 'PLN'), currentAmountMinor: majorToMinor(goalCurrent, 'PLN'), currency: 'PLN', targetDate: dateOrNull(goalTargetDate) })}>Dodaj cel</Button></Stack>}>
        <Stack spacing={2}>
              <TextField label="Nazwa" value={goalName} onChange={(event) => setGoalName(event.target.value)} />
              <TextField select label="Typ" value={goalType} onChange={(event) => setGoalType(event.target.value)}>
                {financialGoalTypes.map((type: string) => <MenuItem key={type} value={type}>{financialGoalLabels[type]}</MenuItem>)}
              </TextField>
              <TextField label="Kwota docelowa" value={goalTarget} onChange={(event) => setGoalTarget(event.target.value)} />
              <TextField label="Aktualnie odłożone" value={goalCurrent} onChange={(event) => setGoalCurrent(event.target.value)} />
              <TextField label="Data zakończenia" type="date" value={goalTargetDate} onChange={(event) => setGoalTargetDate(event.target.value)} InputLabelProps={{ shrink: true }} />
        </Stack>
      </SidePanel>
      <SidePanel open={panel === 'BUDGET'} onClose={closePanel} eyebrow="Plan" title="Nowy budżet" width={480}
        footer={<Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closePanel}>Zamknij</Button><Button variant="contained" disabled={!canSubmitBudget || createMonthlyBudget.isLoading || createAnnualBudget.isLoading} onClick={handleCreateMonthlyBudget}>{createMonthlyBudget.isLoading || createAnnualBudget.isLoading ? 'Dodaję...' : budgetScope === 'YEAR' ? 'Utwórz budżet na cały rok' : 'Dodaj budżet'}</Button></Stack>}>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">{budgetScope === 'YEAR' ? 'Podaj łączny limit dla całego roku. Aplikacja rozdzieli go na 12 miesięcy, zachowując dokładną sumę roczną.' : 'Budżet jest przypisany do wybranego miesiąca i kategorii wydatków.'}</Typography>
              <TextField select label="Okres budżetu" value={budgetScope} onChange={(event) => setBudgetScope(event.target.value)}>
                <MenuItem value="MONTH">Wybrany miesiąc</MenuItem>
                <MenuItem value="YEAR">Cały rok</MenuItem>
              </TextField>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField label="Rok" type="number" value={budgetYearValue || new Date().getFullYear()} onChange={(event) => setBudgetYearPart(event.target.value)} sx={{ flex: 1 }} />
                {budgetScope === 'MONTH' && <TextField select label="Miesiąc" value={selectedBudgetMonthNumber} onChange={(event) => setBudgetMonthPart(event.target.value)} sx={{ flex: 1 }}>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <MenuItem key={month} value={String(month)}>{month}</MenuItem>)}
                </TextField>}
              </Stack>
              <TextField select label="Kategoria" value={budgetCategoryName} onChange={(event) => setBudgetCategoryName(event.target.value)}>
                {expenseCategories.map((category: any) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}
              </TextField>
              <TextField label={budgetScope === 'YEAR' ? 'Plan na cały rok' : 'Plan miesięczny'} helperText={budgetScope === 'YEAR' ? 'To łączna kwota na cały rok, a nie limit dla każdego miesiąca.' : undefined} value={budgetAmount} onChange={(event) => setBudgetAmount(event.target.value)} />
              {(createMonthlyBudget.isError || createAnnualBudget.isError) && <Alert severity="error">{createMonthlyBudget.error?.message ?? createAnnualBudget.error?.message ?? 'Nie udało się dodać budżetu.'}</Alert>}
        </Stack>
      </SidePanel>

      <Card variant="outlined">
        <CardHeader title="Cele" />
        <CardContent sx={{ p: 0, overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Nazwa</TableCell>
                <TableCell>Typ</TableCell>
                <TableCell>Data zakończenia</TableCell>
                <TableCell align="right">Postęp</TableCell>
                <TableCell align="right">Kwota</TableCell>
                <TableCell align="right">Akcje</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {(wealthOverview.data?.goals ?? []).length === 0 && <TableRow><TableCell colSpan={6}><Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>Nie dodano jeszcze celów. Użyj przycisku „+ Cel finansowy”.</Typography></TableCell></TableRow>}
              {(wealthOverview.data?.goals ?? []).map((goal: any) => {
                const editing = editingGoalId === goal.id;
                return (
                  <TableRow key={goal.id}>
                    <TableCell>{editing ? <TextField size="small" value={goalDraft.name} onChange={(event) => setGoalDraft((draft) => ({ ...draft, name: event.target.value }))} /> : goal.name}</TableCell>
                    <TableCell>{editing ? <TextField select size="small" value={goalDraft.type} onChange={(event) => setGoalDraft((draft) => ({ ...draft, type: event.target.value }))}>{financialGoalTypes.map((type: string) => <MenuItem key={type} value={type}>{financialGoalLabels[type]}</MenuItem>)}</TextField> : financialGoalLabels[goal.type]}</TableCell>
                    <TableCell>{editing ? <TextField type="date" size="small" value={goalDraft.targetDate} onChange={(event) => setGoalDraft((draft) => ({ ...draft, targetDate: event.target.value }))} /> : goal.targetDate ? formatDateISO(goal.targetDate) : '—'}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" alignItems="center" gap={1} justifyContent="flex-end">
                        <Box role="progressbar" aria-label={`Postęp celu ${goal.name}`} aria-valuenow={Math.round(Math.min(100, goal.progressPct))} aria-valuemin={0} aria-valuemax={100} sx={{ width: 96, height: 8, borderRadius: 4, bgcolor: 'action.hover' }}>
                          <Box sx={{ width: `${Math.max(0, Math.min(100, goal.progressPct))}%`, height: 8, borderRadius: 4, bgcolor: goal.progressPct >= 100 ? 'success.main' : 'primary.main' }} />
                        </Box>
                        <span>{goal.progressPct.toFixed(1)}%</span>
                      </Stack>
                    </TableCell>
                    <TableCell align="right">{editing ? <Stack direction="row" spacing={1} justifyContent="flex-end"><TextField label="Aktualnie" size="small" value={goalDraft.current} onChange={(event) => setGoalDraft((draft) => ({ ...draft, current: event.target.value }))} sx={{ width: 120 }} /><TextField label="Cel" size="small" value={goalDraft.target} onChange={(event) => setGoalDraft((draft) => ({ ...draft, target: event.target.value }))} sx={{ width: 120 }} /></Stack> : `${formatMoney(goal.currentAmount)} / ${formatMoney(goal.targetAmount)}`}</TableCell>
                    <TableCell align="right">{editing ? <><TableActionButton label="Zapisz" icon={<SaveOutlinedIcon fontSize="small" />} color="primary" onClick={() => saveGoalEdit(goal)} /><TableActionButton label="Anuluj" icon={<CloseOutlinedIcon fontSize="small" />} onClick={() => setEditingGoalId(null)} /></> : <><TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => startGoalEdit(goal)} /><TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteFinancialGoal.isLoading} onClick={() => { if (window.confirm(`Usunąć cel "${goal.name}"?`)) deleteFinancialGoal.mutate({ id: goal.id }); }} /></>}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardHeader title="Budżety" />
        <CardContent sx={{ p: 0, overflowX: 'auto' }}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ p: 2, pb: 1 }}>
            <TextField label="Miesiąc" type="month" value={budgetFilterMonth} onChange={(event) => setBudgetFilterMonth(event.target.value)} InputLabelProps={{ shrink: true }} size="small" sx={{ width: 180 }} />
            <TextField select label="Kategoria" value={budgetFilterCategory} onChange={(event) => setBudgetFilterCategory(event.target.value)} size="small" sx={{ minWidth: 220 }}>
              <MenuItem value="">Wszystkie</MenuItem>
              {budgetCategories.map((categoryName) => <MenuItem key={String(categoryName)} value={String(categoryName)}>{String(categoryName)}</MenuItem>)}
            </TextField>
            <TextField select label="Sortuj" value={budgetSortKey} onChange={(event) => setBudgetSortKey(event.target.value as any)} size="small" sx={{ minWidth: 180 }}>
              <MenuItem value="month">Miesiąc</MenuItem>
              <MenuItem value="category">Kategoria</MenuItem>
              <MenuItem value="planned">Plan</MenuItem>
              <MenuItem value="actual">Wydano</MenuItem>
              <MenuItem value="remaining">Zostało</MenuItem>
            </TextField>
            <TextField select label="Kierunek" value={budgetSortDir} onChange={(event) => setBudgetSortDir(event.target.value as any)} size="small" sx={{ minWidth: 140 }}>
              <MenuItem value="asc">Rosnąco</MenuItem>
              <MenuItem value="desc">Malejąco</MenuItem>
            </TextField>
            <TextField select label="Wierszy" value={budgetLimit} onChange={(event) => setBudgetLimit(Number(event.target.value))} size="small" sx={{ width: 120 }}>{[10, 25, 50, 100, 200, 500].map((limit) => <MenuItem key={limit} value={limit}>{limit}</MenuItem>)}</TextField>
            <Button variant="outlined" size="small" onClick={() => { setBudgetFilterMonth(''); setBudgetFilterCategory(''); }}>Wyczyść filtry</Button>
          </Stack>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Miesiąc</TableCell>
                <TableCell>Kategoria</TableCell>
                <TableCell align="right">Plan</TableCell>
                <TableCell align="right">Wydano</TableCell>
                <TableCell align="right">Zostało</TableCell>
                <TableCell align="right">Akcje</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {pagedBudgets.map((budget: any) => {
                const isEditing = editingBudgetId === budget.id;
                return (
                  <TableRow key={budget.id}>
                    <TableCell>{budget.year}-{budget.month}</TableCell>
                    <TableCell>{isEditing ? <TextField select size="small" value={editingBudgetCategoryName} onChange={(event) => setEditingBudgetCategoryName(event.target.value)} sx={{ minWidth: 180 }}>{expenseCategories.map((category: any) => <MenuItem key={category.id} value={category.name}>{category.name}</MenuItem>)}</TextField> : budget.categoryName}</TableCell>
                    <TableCell align="right">{isEditing ? <TextField size="small" value={editingBudgetAmount} onChange={(event) => setEditingBudgetAmount(event.target.value)} sx={{ width: 120 }} /> : formatMoney(budget.planned)}</TableCell>
                    <TableCell align="right">{formatMoney(budget.actual)}</TableCell>
                    <TableCell align="right" sx={{ color: String(budget.remaining.amountMinor).startsWith('-') ? 'error.main' : undefined, fontWeight: String(budget.remaining.amountMinor).startsWith('-') ? 650 : undefined }}>{formatMoney(budget.remaining)}</TableCell>
                    <TableCell align="right">{isEditing ? <><TableActionButton label="Zapisz" icon={<SaveOutlinedIcon fontSize="small" />} color="primary" disabled={!editingBudgetCategoryName.trim() || updateMonthlyBudget.isLoading} onClick={() => handleSaveBudgetEdit(budget)} /><TableActionButton label="Anuluj" icon={<CloseOutlinedIcon fontSize="small" />} onClick={() => setEditingBudgetId(null)} /></> : <><TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => handleStartBudgetEdit(budget)} /><TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={deleteMonthlyBudget.isLoading} onClick={() => { if (window.confirm(`Usunąć budżet "${budget.categoryName}"?`)) deleteMonthlyBudget.mutate({ id: budget.id }); }} /></>}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center" sx={{ p: 2 }}><Typography variant="body2" color="text.secondary">Strona {Math.min(budgetPage + 1, budgetPageCount)} z {budgetPageCount}</Typography><Button size="small" variant="outlined" disabled={budgetPage === 0} onClick={() => setBudgetPage((page) => Math.max(0, page - 1))}>Poprzednia</Button><Button size="small" variant="outlined" disabled={budgetPage + 1 >= budgetPageCount} onClick={() => setBudgetPage((page) => Math.min(budgetPageCount - 1, page + 1))}>Następna</Button></Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
