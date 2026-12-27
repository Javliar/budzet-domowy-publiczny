import { useEffect, useState } from 'react';
import type { AccountDto, BankInstitutionDto, ImportFileFormatDto, ImportPreviewDto, TransactionTypeDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { todayDateInput } from '../../lib/dates';
import { safeMajorToMinor } from '../../lib/moneyInput';
import { emptyImportMapping, isImportMappingReady } from '../../lib/tableDefaults';
import { readImportFilePayload } from '../../lib/importFile';
import { ONBOARDING_DISMISSED_KEY, ONBOARDING_STEP_KEY, profileOnboardingKey } from '../../lib/storageKeys';
import type { BankImportResult } from '../importing/BankImportViews';

/** Ręczne dodawanie transakcji i import wyciągu bankowego (Konta i transakcje). Przeniesione z App.tsx bez zmian. */
type MutationLike = { mutate: (...args: any[]) => void };
type AccountTransactionFormsDeps = {
  invalidateMoneyData: () => void;
  utils: ReturnType<typeof trpc.useContext>;
  accounts: { data?: AccountDto[] };
  visibleAccounts: AccountDto[];
  activeAccount: AccountDto | null | undefined;
  updateAccount: MutationLike;
  profiles: { data?: { activeProfileId?: string | null } };
  setOnboardingStep: (step: number) => void;
  setOnboardingOpen: (open: boolean) => void;
};

export function useAccountTransactionForms({ invalidateMoneyData, utils, accounts, visibleAccounts, activeAccount, updateAccount, profiles, setOnboardingStep, setOnboardingOpen }: AccountTransactionFormsDeps) {
  const [importInstitution, setImportInstitution] = useState<BankInstitutionDto>('PKO_BP');
  const [importAccountId, setImportAccountId] = useState('');
  const [importPreview, setImportPreview] = useState<ImportPreviewDto | null>(null);
  const [importFilePayload, setImportFilePayload] = useState<{ fileName: string; format: ImportFileFormatDto; text?: string; base64?: string } | null>(null);
  const [importMappingDraft, setImportMappingDraft] = useState<ImportPreviewDto['mapping']>(null);
  const [customParserName, setCustomParserName] = useState('');
  const [assignCustomParser, setAssignCustomParser] = useState(true);
  const [importResult, setImportResult] = useState<BankImportResult | null>(null);
  useEffect(() => {
    if (!importAccountId && accounts.data?.length) {
      const first = visibleAccounts[0];
      if (first) setImportAccountId(first.id);
    }
  }, [accounts.data, importAccountId, visibleAccounts]);
  useEffect(() => {
    const target = (accounts.data ?? []).find((account) => account.id === importAccountId);
    setImportInstitution(target?.defaultImportInstitution ?? 'PKO_BP');
  }, [accounts.data, importAccountId]);
  const [desc, setDesc] = useState('');
  const [manualCounterpartyName, setManualCounterpartyName] = useState('');
  const [manualOperationType, setManualOperationType] = useState('');
  const [manualTransactionDate, setManualTransactionDate] = useState(todayDateInput());
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<TransactionTypeDto | ''>('');
  const [categoryId, setCategoryId] = useState<string>('');
  // Po zapisie formularz wraca do pustego stanu — bez podpowiedzianych wartości, które łatwo przeoczyć.
  const createTransaction = trpc.banking.createTransaction.useMutation({ onSuccess: () => {
    invalidateMoneyData();
    setDesc(''); setManualCounterpartyName(''); setManualOperationType(''); setAmount(''); setType(''); setCategoryId('');
  } });
  const previewImport = trpc.banking.previewBankImport.useMutation({
    onSuccess: (preview) => {
      setImportPreview(preview);
      setImportMappingDraft(preview.mapping ?? emptyImportMapping());
      if (preview.institution === 'CUSTOM') {
        const accountName = (accounts.data ?? []).find((account) => account.id === importAccountId)?.name ?? 'Konto';
        setCustomParserName(preview.parserName === 'Kreator mapowania' ? `${accountName} - własny parser` : preview.parserName);
        setAssignCustomParser(true);
      } else {
        setCustomParserName('');
        setAssignCustomParser(false);
      }
      setImportResult(null);
    }
  });
  const importTransactions = trpc.banking.importBankTransactions.useMutation({
    onSuccess: (result) => {
      if (assignCustomParser && importPreview?.institution === 'CUSTOM' && importAccountId) {
        updateAccount.mutate({ id: importAccountId, defaultImportInstitution: 'CUSTOM' });
      }
      invalidateMoneyData();
      void utils.finance.lastAccountImport.invalidate();
      setImportResult(result);
      setImportPreview(null);
      setImportFilePayload(null);
      try {
        const profileId = profiles.data?.activeProfileId || 'setup';
        if (window.localStorage.getItem(profileOnboardingKey(ONBOARDING_DISMISSED_KEY, profileId)) !== '1' && Number(window.localStorage.getItem(profileOnboardingKey(ONBOARDING_STEP_KEY, profileId)) ?? '0') === 2) {
          window.localStorage.setItem(profileOnboardingKey(ONBOARDING_STEP_KEY, profileId), '3');
          setOnboardingStep(3);
          setOnboardingOpen(true);
        }
      } catch { /* Import pozostaje zakończony także bez localStorage. */ }
    }
  });
  const handleAddTransaction = (): void => {
    if (!activeAccount || !activeAccount.isActive || !desc.trim() || !categoryId || !type || !manualOperationType.trim()) return;
    let minor = safeMajorToMinor(amount, activeAccount.currency);
    if (minor === null) return;
    if (type === 'EXPENSE' && !minor.startsWith('-') && minor !== '0') minor = `-${minor}`;
    if (type === 'INCOME' && minor.startsWith('-')) minor = minor.slice(1);
    const transactionDate = new Date(`${manualTransactionDate}T12:00:00`);
    if (!manualTransactionDate || Number.isNaN(transactionDate.getTime())) return;
    const nowIso = transactionDate.toISOString();
    createTransaction.mutate({
      accountId: activeAccount.id,
      operationDate: nowIso,
      bookingDate: nowIso,
      description: desc.trim(),
      transactionTitle: desc.trim(),
      counterpartyName: manualCounterpartyName.trim() || null,
      operationType: manualOperationType.trim(),
      amountMinor: minor,
      currency: activeAccount.currency,
      type,
      categoryId: categoryId || null
    });
  };
  const handleImportFile = async (file: File): Promise<void> => {
    if (!importAccountId) return;
    const payload = await readImportFilePayload(file);
    if (!payload) return;
    setImportFilePayload(payload);
    previewImport.mutate({ accountId: importAccountId, institution: importInstitution, ...payload });
  };
  const handleConfirmImport = (): void => {
    if (!importAccountId || !importFilePayload || !isImportMappingReady(importMappingDraft) || !importMappingDraft) return;
    const isCustomParser = importPreview?.institution === 'CUSTOM';
    importTransactions.mutate({
      accountId: importAccountId,
      institution: isCustomParser ? 'CUSTOM' : importInstitution,
      ...importFilePayload,
      mapping: importMappingDraft,
      profileName: customParserName.trim() || `${importInstitution} - mapowanie użytkownika`
    });
  };
  return { importInstitution, setImportInstitution, importAccountId, setImportAccountId, importPreview, setImportPreview, importFilePayload, setImportFilePayload, importMappingDraft, setImportMappingDraft, customParserName, setCustomParserName, assignCustomParser, setAssignCustomParser, importResult, setImportResult, createTransaction, desc, setDesc, manualCounterpartyName, setManualCounterpartyName, manualOperationType, setManualOperationType, manualTransactionDate, setManualTransactionDate, amount, setAmount, type, setType, categoryId, setCategoryId, previewImport, importTransactions, handleAddTransaction, handleImportFile, handleConfirmImport };
}
