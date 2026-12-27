import { useEffect, useState } from 'react';
import type { AccountDto } from '@shared/contracts';
import { trpc } from '../../trpc';

/** Dodawanie i edycja rachunków maklerskich (Portfel). Przeniesione z App.tsx bez zmian. */
export function useBrokerAccountForms({ invalidateMoneyData, selectedPortfolioAccount, setSelectedPortfolioAccountId, updateAccount }: { invalidateMoneyData: () => void; selectedPortfolioAccount: AccountDto | null | undefined; setSelectedPortfolioAccountId: (id: string) => void; updateAccount: { mutate: (...args: any[]) => void } }) {
  const [brokerAccountPanel, setBrokerAccountPanel] = useState<'ADD' | 'EDIT' | null>(null);
  const [brokerAccountNameDraft, setBrokerAccountNameDraft] = useState('');
  const [brokerInstitutionDraft, setBrokerInstitutionDraft] = useState('');
  const [brokerCurrencyDraft, setBrokerCurrencyDraft] = useState('PLN');
  useEffect(() => {
    if (!selectedPortfolioAccount) return;
    setBrokerAccountNameDraft(selectedPortfolioAccount.name);
    setBrokerInstitutionDraft(selectedPortfolioAccount.institution);
    setBrokerCurrencyDraft(selectedPortfolioAccount.currency);
  }, [selectedPortfolioAccount?.id, selectedPortfolioAccount?.name, selectedPortfolioAccount?.institution, selectedPortfolioAccount?.currency]);
  const createBrokerAccount = trpc.finance.createBrokerAccount.useMutation({ onSuccess: (account) => { setSelectedPortfolioAccountId(account.id); invalidateMoneyData(); } });
  const [newBrokerName, setNewBrokerName] = useState('Rachunek maklerski');
  const [newBrokerInstitution, setNewBrokerInstitution] = useState('BROKER');
  const [newBrokerCurrency, setNewBrokerCurrency] = useState('PLN');
  const handleSaveBrokerAccount = (): void => {
    if (!selectedPortfolioAccount || !brokerAccountNameDraft.trim() || !brokerInstitutionDraft.trim()) return;
    updateAccount.mutate({
      id: selectedPortfolioAccount.id,
      name: brokerAccountNameDraft.trim(),
      institution: brokerInstitutionDraft.trim(),
      type: 'INVESTMENT',
      currency: brokerCurrencyDraft
    }, { onSuccess: () => setBrokerAccountPanel(null) });
  };
  return { brokerAccountPanel, setBrokerAccountPanel, brokerAccountNameDraft, setBrokerAccountNameDraft, brokerInstitutionDraft, setBrokerInstitutionDraft, brokerCurrencyDraft, setBrokerCurrencyDraft, createBrokerAccount, newBrokerName, setNewBrokerName, newBrokerInstitution, setNewBrokerInstitution, newBrokerCurrency, setNewBrokerCurrency, handleSaveBrokerAccount };
}
