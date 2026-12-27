import { useEffect, useMemo, useState } from 'react';
import type { CategoryDto, FinancialGoalTypeDto, MonthlyBudgetDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { todayDateInput } from '../../lib/dates';
import { minorToMajorInput, safeMajorToMinor } from '../../lib/moneyInput';

/** Stan formularzy, filtry i mutacje zakładki Budżety i cele. Przeniesione z App.tsx bez zmian. */
export function useBudgetsGoalsForms({ invalidateMoneyData, activeCategories, activeExpenseCategories, budgets }: { invalidateMoneyData: () => void; activeCategories: CategoryDto[]; activeExpenseCategories: CategoryDto[]; budgets: { data?: MonthlyBudgetDto[] } }) {
  const createFinancialGoal = trpc.finance.createFinancialGoal.useMutation({ onSuccess: invalidateMoneyData });
  const updateFinancialGoal = trpc.finance.updateFinancialGoal.useMutation({ onSuccess: invalidateMoneyData });
  const createMonthlyBudget = trpc.finance.createMonthlyBudget.useMutation({ onSuccess: invalidateMoneyData });
  const createAnnualBudget = trpc.finance.createAnnualBudget.useMutation({ onSuccess: invalidateMoneyData });
  const deleteFinancialGoal = trpc.finance.deleteFinancialGoal.useMutation({ onSuccess: invalidateMoneyData });
  const updateMonthlyBudget = trpc.finance.updateMonthlyBudget.useMutation({ onSuccess: invalidateMoneyData });
  const deleteMonthlyBudget = trpc.finance.deleteMonthlyBudget.useMutation({ onSuccess: invalidateMoneyData });
  const [goalName, setGoalName] = useState('Poduszka finansowa');
  const [goalType, setGoalType] = useState<FinancialGoalTypeDto>('EMERGENCY_FUND');
  const [goalTarget, setGoalTarget] = useState('60000,00');
  const [goalCurrent, setGoalCurrent] = useState('15000,00');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [budgetCategoryName, setBudgetCategoryName] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('1600,00');
  const [budgetMonth, setBudgetMonth] = useState(todayDateInput().slice(0, 7));
  const [budgetScope, setBudgetScope] = useState<'MONTH' | 'YEAR'>('MONTH');
  const [budgetFilterMonth, setBudgetFilterMonth] = useState('');
  const [budgetFilterCategory, setBudgetFilterCategory] = useState('');
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingBudgetCategoryName, setEditingBudgetCategoryName] = useState('');
  const [editingBudgetAmount, setEditingBudgetAmount] = useState('');
  const handleStartBudgetEdit = (budget: MonthlyBudgetDto): void => {
    setEditingBudgetId(budget.id);
    setEditingBudgetCategoryName(budget.categoryName);
    setEditingBudgetAmount(minorToMajorInput(budget.planned.amountMinor));
  };
  const handleCreateMonthlyBudget = (): void => {
    const [yearRaw, monthRaw] = budgetMonth.split('-');
    const year = Number(yearRaw);
    const month = Number(monthRaw);
    if (!budgetCategoryName || !Number.isInteger(year) || !Number.isInteger(month) || year < 2000 || year > 2100 || month < 1 || month > 12) return;
    const plannedMinor = safeMajorToMinor(budgetAmount, 'PLN');
    if (plannedMinor === null) return;
    const selected = activeCategories.find((category) => category.id === budgetCategoryName) ?? activeCategories.find((category) => category.name === budgetCategoryName);
    if (!selected) return;
    const payload = {
      year,
      categoryId: selected.id,
      categoryName: selected.name,
      plannedMinor,
      currency: 'PLN'
    };
    const onSuccess = (): void => {
      setBudgetAmount('');
      setBudgetFilterMonth('');
      const expenseCategories = activeCategories.filter((category) => category.kind === 'EXPENSE');
      const currentIndex = expenseCategories.findIndex((category) => category.id === selected.id);
      const nextCategory = expenseCategories[(currentIndex + 1) % Math.max(1, expenseCategories.length)];
      if (nextCategory) setBudgetCategoryName(nextCategory.id);
    };
    if (budgetScope === 'YEAR') createAnnualBudget.mutate(payload, { onSuccess });
    else createMonthlyBudget.mutate({ ...payload, month }, { onSuccess });
  };
  const handleSaveBudgetEdit = (budget: MonthlyBudgetDto): void => {
    const plannedMinor = safeMajorToMinor(editingBudgetAmount, budget.planned.currency);
    if (plannedMinor === null) return;
    const selected = activeCategories.find((category) => category.name === editingBudgetCategoryName);
    if (!selected) return;
    updateMonthlyBudget.mutate({
      id: budget.id,
      categoryId: selected.id,
      categoryName: editingBudgetCategoryName.trim(),
      plannedMinor,
      currency: budget.planned.currency
    }, { onSuccess: () => setEditingBudgetId(null) });
  };
  const filteredBudgets = useMemo(() => (budgets.data ?? []).filter((budget) => {
    const budgetMonthKey = `${budget.year}-${String(budget.month).padStart(2, '0')}`;
    if (budgetFilterMonth && budgetMonthKey !== budgetFilterMonth) return false;
    if (budgetFilterCategory && budget.categoryName !== budgetFilterCategory) return false;
    return true;
  }), [budgetFilterCategory, budgetFilterMonth, budgets.data]);
  useEffect(() => {
    if (!budgetCategoryName && activeExpenseCategories.length > 0) {
      setBudgetCategoryName(activeExpenseCategories[0]!.id);
    }
  }, [activeExpenseCategories, budgetCategoryName]);
  return { createFinancialGoal, updateFinancialGoal, createMonthlyBudget, createAnnualBudget, deleteFinancialGoal, updateMonthlyBudget, deleteMonthlyBudget, goalName, setGoalName, goalType, setGoalType, goalTarget, setGoalTarget, goalCurrent, setGoalCurrent, goalTargetDate, setGoalTargetDate, budgetCategoryName, setBudgetCategoryName, budgetAmount, setBudgetAmount, budgetMonth, setBudgetMonth, budgetScope, setBudgetScope, budgetFilterMonth, setBudgetFilterMonth, budgetFilterCategory, setBudgetFilterCategory, editingBudgetId, setEditingBudgetId, editingBudgetCategoryName, setEditingBudgetCategoryName, editingBudgetAmount, setEditingBudgetAmount, handleStartBudgetEdit, handleCreateMonthlyBudget, handleSaveBudgetEdit, filteredBudgets };
}
