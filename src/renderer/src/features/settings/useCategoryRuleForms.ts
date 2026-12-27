import { useState } from 'react';
import type { CategoryKindDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import type { RuleFieldDto, RuleMatchTypeDto } from '../../ui/domainLabels';

/** Kategorie, reguły kategoryzacji i ukryte kategorie raportów (Ustawienia → Kategorie i reguły). Przeniesione z App.tsx bez zmian. */
export function useCategoryRuleForms({ utils, invalidateMoneyData, appAccessGranted, isSettingsTab, settingsSection }: { utils: ReturnType<typeof trpc.useContext>; invalidateMoneyData: () => void; appAccessGranted: boolean; isSettingsTab: boolean; settingsSection: string }) {
  const createCategory = trpc.finance.createCategory.useMutation({ onSuccess: () => void utils.finance.listCategories.invalidate() });
  const updateCategory = trpc.finance.updateCategory.useMutation({ onSuccess: () => void utils.finance.listCategories.invalidate() });
  const deleteCategory = trpc.finance.deleteCategory.useMutation({ onSuccess: () => { void utils.finance.listCategories.invalidate(); void utils.finance.listCategorizationRules.invalidate(); } });
  const hiddenReportCategoryIds = trpc.finance.listHiddenReportCategoryIds.useQuery(undefined, { enabled: appAccessGranted && isSettingsTab && settingsSection === 'CATEGORIES' });
  const updateHiddenReportCategory = trpc.finance.updateHiddenReportCategory.useMutation({
    onSuccess: () => {
      void utils.finance.listHiddenReportCategoryIds.invalidate();
      invalidateMoneyData();
    }
  });
  const createRule = trpc.finance.createCategorizationRule.useMutation({ onSuccess: () => void utils.finance.listCategorizationRules.invalidate() });
  const updateRule = trpc.finance.updateCategorizationRule.useMutation({ onSuccess: () => void utils.finance.listCategorizationRules.invalidate() });
  const deleteRule = trpc.finance.deleteCategorizationRule.useMutation({ onSuccess: () => void utils.finance.listCategorizationRules.invalidate() });
  const importCategoriesAndRules = trpc.finance.importCategoriesAndRules.useMutation({ onSuccess: () => { void utils.finance.listCategories.invalidate(); void utils.finance.listCategorizationRules.invalidate(); } });
  const autoCategorize = trpc.finance.autoCategorize.useMutation({ onSuccess: invalidateMoneyData });
  const suggestCategorization = trpc.finance.suggestCategorization.useMutation();
  const applyCategorizationSuggestion = trpc.finance.applyCategorizationSuggestion.useMutation({
    onSuccess: () => {
      invalidateMoneyData();
      void utils.finance.listCategorizationRules.invalidate();
    }
  });
  const [newCategoryName, setNewCategoryName] = useState('Zakupy spozywcze');
  const [newCategoryKind, setNewCategoryKind] = useState<CategoryKindDto>('EXPENSE');
  const [rulePattern, setRulePattern] = useState('BIEDRONKA');
  const [ruleCategoryId, setRuleCategoryId] = useState('');
  const [ruleField, setRuleField] = useState<RuleFieldDto>('DESCRIPTION');
  const [ruleMatchType, setRuleMatchType] = useState<RuleMatchTypeDto>('CONTAINS');
  const [rulePriority, setRulePriority] = useState('60');
  const [ruleSearch, setRuleSearch] = useState('');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editingRulePattern, setEditingRulePattern] = useState('');
  const [editingRuleCategoryId, setEditingRuleCategoryId] = useState('');
  const [editingRuleField, setEditingRuleField] = useState<RuleFieldDto>('DESCRIPTION');
  const [editingRuleMatchType, setEditingRuleMatchType] = useState<RuleMatchTypeDto>('CONTAINS');
  const [editingRulePriority, setEditingRulePriority] = useState('100');
  const [editingRuleEnabled, setEditingRuleEnabled] = useState(true);
  return { createCategory, updateCategory, deleteCategory, hiddenReportCategoryIds, updateHiddenReportCategory, createRule, updateRule, deleteRule, importCategoriesAndRules, autoCategorize, suggestCategorization, applyCategorizationSuggestion, newCategoryName, setNewCategoryName, newCategoryKind, setNewCategoryKind, rulePattern, setRulePattern, ruleCategoryId, setRuleCategoryId, ruleField, setRuleField, ruleMatchType, setRuleMatchType, rulePriority, setRulePriority, ruleSearch, setRuleSearch, editingRuleId, setEditingRuleId, editingRulePattern, setEditingRulePattern, editingRuleCategoryId, setEditingRuleCategoryId, editingRuleField, setEditingRuleField, editingRuleMatchType, setEditingRuleMatchType, editingRulePriority, setEditingRulePriority, editingRuleEnabled, setEditingRuleEnabled };
}
