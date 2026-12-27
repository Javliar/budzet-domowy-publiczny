import { useState } from 'react';
import type { CustomAssetTypeDto, LiabilityTypeDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { todayDateInput } from '../../lib/dates';

/** Stan formularzy i mutacje zakładki Majątek (aktywa własne, zobowiązania). Przeniesione z App.tsx bez zmian. */
export function useWealthForms({ invalidateMoneyData }: { invalidateMoneyData: () => void }) {
  const createCustomAsset = trpc.finance.createCustomAsset.useMutation({ onSuccess: invalidateMoneyData });
  const updateCustomAsset = trpc.finance.updateCustomAsset.useMutation({ onSuccess: invalidateMoneyData });
  const deleteCustomAsset = trpc.finance.deleteCustomAsset.useMutation({ onSuccess: invalidateMoneyData });
  const createLiability = trpc.finance.createLiability.useMutation({ onSuccess: invalidateMoneyData });
  const updateLiability = trpc.finance.updateLiability.useMutation({ onSuccess: invalidateMoneyData });
  const deleteLiability = trpc.finance.deleteLiability.useMutation({ onSuccess: invalidateMoneyData });
  const [customAssetName, setCustomAssetName] = useState('Mieszkanie');
  const [customAssetType, setCustomAssetType] = useState<CustomAssetTypeDto>('REAL_ESTATE');
  const [customAssetValue, setCustomAssetValue] = useState('500000,00');
  const [liabilityName, setLiabilityName] = useState('Kredyt hipoteczny');
  const [liabilityType, setLiabilityType] = useState<LiabilityTypeDto>('MORTGAGE');
  const [liabilityBalance, setLiabilityBalance] = useState('250000,00');
  const [liabilityStartDate, setLiabilityStartDate] = useState(todayDateInput());
  const [liabilityEndDate, setLiabilityEndDate] = useState('');
  return { createCustomAsset, updateCustomAsset, deleteCustomAsset, createLiability, updateLiability, deleteLiability, customAssetName, setCustomAssetName, customAssetType, setCustomAssetType, customAssetValue, setCustomAssetValue, liabilityName, setLiabilityName, liabilityType, setLiabilityType, liabilityBalance, setLiabilityBalance, liabilityStartDate, setLiabilityStartDate, liabilityEndDate, setLiabilityEndDate };
}
