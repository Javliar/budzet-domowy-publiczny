import { useEffect, useState } from 'react';
import type { AccountDto, BondTypeDto, BondValuationDto, DepositCapitalizationDto } from '@shared/contracts';
import { trpc } from '../../trpc';
import { todayDateInput, todayDateFromIso } from '../../lib/dates';
import { minorToMajorInput, safeMajorToMinor } from '../../lib/moneyInput';
import { defaultBondMaturityDate, hasBondMargin, knownBondRatePreset, validateBondSeriesCode, validateBpsInput } from './bondHelpers';
import type { BondEditDraft, BondRedeemDraft } from './SavingsDialogs';

/** Formularze, walidacja i mutacje zakładki Oszczędzanie (obligacje skarbowe, lokaty). Przeniesione z App.tsx bez zmian. */
export function useSavingsForms({ invalidateMoneyData, savingsAccounts, bonds }: { invalidateMoneyData: () => void; savingsAccounts: AccountDto[]; bonds: { data?: BondValuationDto[] } }) {
  const createBond = trpc.finance.createBond.useMutation({ onSuccess: invalidateMoneyData });
  const updateBond = trpc.finance.updateBond.useMutation({ onSuccess: invalidateMoneyData });
  const refreshBondRates = trpc.finance.refreshBondRates.useMutation({ onSuccess: invalidateMoneyData });
  const redeemBond = trpc.finance.redeemBond.useMutation({ onSuccess: invalidateMoneyData });
  const deleteBond = trpc.finance.deleteBond.useMutation({ onSuccess: invalidateMoneyData });
  const createBankDeposit = trpc.finance.createBankDeposit.useMutation({ onSuccess: invalidateMoneyData });
  const deleteBankDeposit = trpc.finance.deleteBankDeposit.useMutation({ onSuccess: invalidateMoneyData });
  const [bondType, setBondType] = useState<BondTypeDto>('COI');
  const [bondSeries, setBondSeries] = useState('COI0629');
  const [bondNominal, setBondNominal] = useState('100,00');
  const [bondQty, setBondQty] = useState('10');
  const [bondRateBps, setBondRateBps] = useState('600');
  const [bondMarginBps, setBondMarginBps] = useState('125');
  const [bondEarlyRedemptionFee, setBondEarlyRedemptionFee] = useState('2,00');
  const [bondAccountId, setBondAccountId] = useState('');
  const [bondPurchaseDate, setBondPurchaseDate] = useState(todayDateInput());
  const [bondMaturityDate, setBondMaturityDate] = useState(defaultBondMaturityDate('COI', todayDateInput()));
  const [bondEditDraft, setBondEditDraft] = useState<BondEditDraft | null>(null);
  const [bondRedeemDraft, setBondRedeemDraft] = useState<BondRedeemDraft | null>(null);
  const [depositAccountId, setDepositAccountId] = useState('');
  const [depositName, setDepositName] = useState('Lokata bankowa');
  const [depositPrincipal, setDepositPrincipal] = useState('10000,00');
  const [depositStartDate, setDepositStartDate] = useState(todayDateInput());
  const [depositMonths, setDepositMonths] = useState('3');
  const [depositRatePct, setDepositRatePct] = useState('5,00');
  const [depositCapitalization, setDepositCapitalization] = useState<DepositCapitalizationDto>('END');
  const [depositBelkaTax, setDepositBelkaTax] = useState(true);
  useEffect(() => {
    if (!depositAccountId && savingsAccounts.length > 0) {
      setDepositAccountId(savingsAccounts[0]!.id);
    }
  }, [depositAccountId, savingsAccounts]);
  useEffect(() => {
    if (!bondAccountId && savingsAccounts.length > 0) {
      setBondAccountId(savingsAccounts[0]!.id);
    }
  }, [bondAccountId, savingsAccounts]);
  useEffect(() => {
    const preset = knownBondRatePreset(bondSeries);
    if (!preset) return;
    setBondType(preset.type);
    setBondRateBps(String(preset.firstPeriodRateBps));
    setBondMarginBps(String(preset.marginBps));
  }, [bondSeries]);
  const bondTypeHasMargin = hasBondMargin(bondType);
  const bondRateBpsError = validateBpsInput(bondRateBps);
  const bondMarginBpsError = bondTypeHasMargin ? validateBpsInput(bondMarginBps, true) : '';
  const bondSeriesError = validateBondSeriesCode(bondType, bondSeries);
  const canCreateBond = !bondSeriesError && !bondRateBpsError && !bondMarginBpsError && Boolean(bondAccountId && bondPurchaseDate && bondMaturityDate);
  const handleCreateDeposit = (): void => {
    const account = savingsAccounts.find((item) => item.id === depositAccountId);
    if (!account) return;
    const principalMinor = safeMajorToMinor(depositPrincipal, account.currency);
    if (principalMinor === null) return;
    const rate = Number(depositRatePct.replace(',', '.'));
    createBankDeposit.mutate({
      accountId: account.id,
      name: depositName,
      principalMinor: principalMinor.replace('-', ''),
      currency: account.currency,
      startDate: new Date(`${depositStartDate}T12:00:00`).toISOString(),
      months: Math.max(1, Number(depositMonths) || 1),
      annualRateBps: Math.round((Number.isFinite(rate) ? rate : 0) * 100),
      capitalization: depositCapitalization,
      includeBelkaTax: depositBelkaTax
    });
  };
  const handleCreateBond = (): void => {
    if (!canCreateBond) return;
    const nominalValueMinor = safeMajorToMinor(bondNominal, 'PLN');
    if (nominalValueMinor === null) return;
    const firstPeriodRateBps = Number(bondRateBps);
    const marginBps = bondTypeHasMargin ? Number(bondMarginBps || '0') : 0;
    const quantityValue = Number(bondQty);
    const earlyRedemptionFeeMinor = safeMajorToMinor(bondEarlyRedemptionFee, 'PLN');
    if (earlyRedemptionFeeMinor === null) return;
    const quantity = Math.max(1, Number.isFinite(quantityValue) ? Math.floor(quantityValue) : 1);
    createBond.mutate({
      accountId: bondAccountId || null,
      type: bondType,
      seriesCode: bondSeries.trim(),
      purchaseDate: new Date(`${bondPurchaseDate}T12:00:00`).toISOString(),
      maturityDate: new Date(`${bondMaturityDate}T12:00:00`).toISOString(),
      nominalValueMinor: nominalValueMinor.replace('-', ''),
      quantity,
      firstPeriodRateBps: Number.isFinite(firstPeriodRateBps) ? firstPeriodRateBps : 0,
      marginBps: Number.isFinite(marginBps) ? marginBps : 0,
      earlyRedemptionFeeMinor: (BigInt(earlyRedemptionFeeMinor.replace('-', '')) * BigInt(quantity)).toString()
    });
  };
  const handleRedeemBond = (bond: NonNullable<typeof bonds.data>[number]): void => {
    const maturityTime = new Date(bond.maturityDate).getTime();
    const isEarly = Number.isFinite(maturityTime) && Date.now() < maturityTime;
    setBondRedeemDraft({
      id: bond.id,
      seriesCode: bond.seriesCode,
      maturityDate: todayDateFromIso(bond.maturityDate),
      quantity: bond.quantity,
      isEarly,
      feePerBond: isEarly ? minorToMajorInput((BigInt(bond.earlyRedemptionFee.amountMinor) / BigInt(Math.max(1, bond.quantity))).toString()) : '0,00'
    });
  };
  const handleEditBond = (bond: NonNullable<typeof bonds.data>[number]): void => {
    setBondEditDraft({
      id: bond.id,
      accountId: bond.accountId ?? '',
      type: bond.type,
      seriesCode: bond.seriesCode,
      purchaseDate: todayDateFromIso(bond.purchaseDate),
      maturityDate: todayDateFromIso(bond.maturityDate),
      nominal: minorToMajorInput(bond.nominalValue.amountMinor),
      quantity: String(bond.quantity),
      firstPeriodRateBps: String(bond.firstPeriodRateBps),
      marginBps: String(bond.marginBps),
      earlyRedemptionFee: minorToMajorInput((BigInt(bond.earlyRedemptionFee.amountMinor) / BigInt(Math.max(1, bond.quantity))).toString())
    });
  };
  const handleSaveBondEdit = (): void => {
    if (!bondEditDraft) return;
    const nextSeriesCode = bondEditDraft.seriesCode.trim().toUpperCase();
    if (!nextSeriesCode) return;
    const nominalValueMinor = safeMajorToMinor(bondEditDraft.nominal, 'PLN');
    if (nominalValueMinor === null) return;
    const firstPeriodRateBps = Number(bondEditDraft.firstPeriodRateBps);
    const marginBps = hasBondMargin(bondEditDraft.type) ? Number(bondEditDraft.marginBps || '0') : 0;
    const quantityValue = Number(bondEditDraft.quantity);
    const earlyRedemptionFeeMinor = safeMajorToMinor(bondEditDraft.earlyRedemptionFee, 'PLN');
    if (earlyRedemptionFeeMinor === null) return;
    const quantity = Math.max(1, Number.isFinite(quantityValue) ? Math.floor(quantityValue) : 1);
    updateBond.mutate({
      id: bondEditDraft.id,
      accountId: bondEditDraft.accountId || null,
      type: bondEditDraft.type,
      seriesCode: nextSeriesCode,
      quantity,
      firstPeriodRateBps: Number.isFinite(firstPeriodRateBps) ? firstPeriodRateBps : 0,
      marginBps: Number.isFinite(marginBps) ? marginBps : 0,
      purchaseDate: new Date(`${bondEditDraft.purchaseDate}T12:00:00`).toISOString(),
      maturityDate: new Date(`${bondEditDraft.maturityDate}T12:00:00`).toISOString(),
      nominalValueMinor: nominalValueMinor.replace('-', ''),
      earlyRedemptionFeeMinor: (BigInt(earlyRedemptionFeeMinor.replace('-', '')) * BigInt(quantity)).toString()
    }, { onSuccess: () => setBondEditDraft(null) });
  };
  const handleConfirmBondRedeem = (): void => {
    if (!bondRedeemDraft) return;
    let feeMinor = '0';
    if (bondRedeemDraft.isEarly) {
      const parsedFee = safeMajorToMinor(bondRedeemDraft.feePerBond, 'PLN');
      if (parsedFee === null) return;
      feeMinor = parsedFee.replace('-', '');
    }
    redeemBond.mutate({
      id: bondRedeemDraft.id,
      earlyRedemptionFeePerBondMinor: feeMinor
    }, { onSuccess: () => setBondRedeemDraft(null) });
  };
  const bondEditSeriesError = bondEditDraft ? validateBondSeriesCode(bondEditDraft.type, bondEditDraft.seriesCode) : '';
  const bondEditRateError = bondEditDraft ? validateBpsInput(bondEditDraft.firstPeriodRateBps) : '';
  const bondEditMarginError = bondEditDraft && hasBondMargin(bondEditDraft.type) ? validateBpsInput(bondEditDraft.marginBps) : '';
  const bondEditQuantityError = bondEditDraft && (!/^\d+$/.test(bondEditDraft.quantity.trim()) || Number(bondEditDraft.quantity) < 1) ? 'Wpisz liczbę obligacji' : '';
  const canSaveBondEdit = Boolean(bondEditDraft && !bondEditSeriesError && !bondEditRateError && !bondEditMarginError && !bondEditQuantityError && bondEditDraft.purchaseDate && bondEditDraft.maturityDate && bondEditDraft.nominal.trim());
  return { createBond, updateBond, refreshBondRates, redeemBond, deleteBond, createBankDeposit, deleteBankDeposit, bondType, setBondType, bondSeries, setBondSeries, bondNominal, setBondNominal, bondQty, setBondQty, bondRateBps, setBondRateBps, bondMarginBps, setBondMarginBps, bondEarlyRedemptionFee, setBondEarlyRedemptionFee, bondAccountId, setBondAccountId, bondPurchaseDate, setBondPurchaseDate, bondMaturityDate, setBondMaturityDate, bondEditDraft, setBondEditDraft, bondRedeemDraft, setBondRedeemDraft, depositAccountId, setDepositAccountId, depositName, setDepositName, depositPrincipal, setDepositPrincipal, depositStartDate, setDepositStartDate, depositMonths, setDepositMonths, depositRatePct, setDepositRatePct, depositCapitalization, setDepositCapitalization, depositBelkaTax, setDepositBelkaTax, bondTypeHasMargin, bondRateBpsError, bondMarginBpsError, bondSeriesError, canCreateBond, handleCreateDeposit, handleCreateBond, handleRedeemBond, handleEditBond, handleSaveBondEdit, handleConfirmBondRedeem, bondEditSeriesError, bondEditRateError, bondEditMarginError, bondEditQuantityError, canSaveBondEdit };
}
