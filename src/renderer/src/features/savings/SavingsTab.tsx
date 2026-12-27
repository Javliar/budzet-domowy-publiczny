import { Button, Stack } from '@mui/material';
import { PageToolbar, SidePanel } from '../../ui/kit';
import type { AccountDto, BondTypeDto, DepositCapitalizationDto } from '@shared/contracts';
import { BondCreateForm, DepositCreateForm } from './SavingsForms';
import { SavingsSummary } from './SavingsSummary';
import { BankDepositsTable, BondsTable } from './SavingsTables';
import type { MutationLike, NextSavingEnd, SavingsFormMode } from './savingsTypes';
import { EmployeeSavingsPanel } from './EmployeeSavingsPanel';
import { fillHeightSx } from '../../ui/fillHeight';

export function SavingsTab({
  visibleAccounts,
  savingsCurrentValueMinor,
  savingsBondValueMinor,
  savingsDepositValueMinor,
  savingsCurrentProfitMinor,
  savingsPeriodProfitMinor,
  nextSavingEnd,
  savingForm,
  setSavingForm,
  bondAccountId,
  setBondAccountId,
  bondType,
  setBondType,
  bondSeries,
  setBondSeries,
  bondPurchaseDate,
  setBondPurchaseDate,
  bondMaturityDate,
  setBondMaturityDate,
  bondNominal,
  setBondNominal,
  bondQty,
  setBondQty,
  bondRateBps,
  setBondRateBps,
  bondMarginBps,
  setBondMarginBps,
  bondEarlyRedemptionFee,
  setBondEarlyRedemptionFee,
  bondTypeHasMargin,
  bondRateBpsError,
  bondMarginBpsError,
  bondSeriesError,
  canCreateBond,
  createBond,
  handleCreateBond,
  depositAccountId,
  setDepositAccountId,
  depositName,
  setDepositName,
  depositPrincipal,
  setDepositPrincipal,
  depositStartDate,
  setDepositStartDate,
  depositMonths,
  setDepositMonths,
  depositRatePct,
  setDepositRatePct,
  depositCapitalization,
  setDepositCapitalization,
  depositBelkaTax,
  setDepositBelkaTax,
  createBankDeposit,
  handleCreateDeposit,
  bankDeposits,
  deleteBankDeposit,
  bonds,
  accountNameById,
  refreshBondRates,
  handleRedeemBond,
  handleEditBond,
  deleteBond,
  bondTypes,
  depositCapitalizations,
  depositCapitalizationLabels,
  positiveColor,
  negativeColor
}: {
  visibleAccounts: AccountDto[];
  savingsCurrentValueMinor: bigint;
  savingsBondValueMinor: bigint;
  savingsDepositValueMinor: bigint;
  savingsCurrentProfitMinor: bigint;
  savingsPeriodProfitMinor: bigint;
  nextSavingEnd: NextSavingEnd;
  savingForm: SavingsFormMode;
  setSavingForm: (value: SavingsFormMode) => void;
  bondAccountId: string;
  setBondAccountId: (value: string) => void;
  bondType: BondTypeDto;
  setBondType: (value: BondTypeDto) => void;
  bondSeries: string;
  setBondSeries: (value: string) => void;
  bondPurchaseDate: string;
  setBondPurchaseDate: (value: string) => void;
  bondMaturityDate: string;
  setBondMaturityDate: (value: string) => void;
  bondNominal: string;
  setBondNominal: (value: string) => void;
  bondQty: string;
  setBondQty: (value: string) => void;
  bondRateBps: string;
  setBondRateBps: (value: string) => void;
  bondMarginBps: string;
  setBondMarginBps: (value: string) => void;
  bondEarlyRedemptionFee: string;
  setBondEarlyRedemptionFee: (value: string) => void;
  bondTypeHasMargin: boolean;
  bondRateBpsError: string;
  bondMarginBpsError: string;
  bondSeriesError: string;
  canCreateBond: boolean;
  createBond: MutationLike;
  handleCreateBond: () => void;
  depositAccountId: string;
  setDepositAccountId: (value: string) => void;
  depositName: string;
  setDepositName: (value: string) => void;
  depositPrincipal: string;
  setDepositPrincipal: (value: string) => void;
  depositStartDate: string;
  setDepositStartDate: (value: string) => void;
  depositMonths: string;
  setDepositMonths: (value: string) => void;
  depositRatePct: string;
  setDepositRatePct: (value: string) => void;
  depositCapitalization: DepositCapitalizationDto;
  setDepositCapitalization: (value: DepositCapitalizationDto) => void;
  depositBelkaTax: boolean;
  setDepositBelkaTax: (value: boolean) => void;
  createBankDeposit: MutationLike;
  handleCreateDeposit: () => void;
  bankDeposits: any[];
  deleteBankDeposit: MutationLike;
  bonds: any[];
  accountNameById: Map<string, string>;
  refreshBondRates: MutationLike;
  handleRedeemBond: (bond: any) => void;
  handleEditBond: (bond: any) => void;
  deleteBond: MutationLike;
  bondTypes: BondTypeDto[];
  depositCapitalizations: DepositCapitalizationDto[];
  depositCapitalizationLabels: Record<DepositCapitalizationDto, string>;
  positiveColor: string;
  negativeColor: string;
}): JSX.Element {
  const closePanel = (): void => setSavingForm(null);
  return (
    <Stack spacing={2.5} sx={fillHeightSx}>
      <PageToolbar
        title="Oszczędzanie"
        context="Obligacje skarbowe, lokaty i inne oszczędności"
        actions={<>
          <Button variant={savingForm === 'IRREGULAR' ? 'contained' : 'outlined'} onClick={() => setSavingForm(savingForm === 'IRREGULAR' ? null : 'IRREGULAR')}>+ Inne oszczędzanie</Button>
          <Button variant="outlined" onClick={() => setSavingForm('DEPOSIT')}>+ Lokata bankowa</Button>
          <Button variant="contained" onClick={() => setSavingForm('BOND')}>+ Obligacja skarbowa</Button>
        </>}
      />
      <SavingsSummary
        savingsCurrentValueMinor={savingsCurrentValueMinor}
        savingsBondValueMinor={savingsBondValueMinor}
        savingsDepositValueMinor={savingsDepositValueMinor}
        savingsCurrentProfitMinor={savingsCurrentProfitMinor}
        savingsPeriodProfitMinor={savingsPeriodProfitMinor}
        nextSavingEnd={nextSavingEnd}
      />

      <SidePanel open={savingForm === 'BOND'} onClose={closePanel} eyebrow="Oszczędzanie" title="Nowa obligacja skarbowa" width={640}>
        <BondCreateForm
          embedded
          visibleAccounts={visibleAccounts}
          bondAccountId={bondAccountId}
          setBondAccountId={setBondAccountId}
          bondType={bondType}
          setBondType={setBondType}
          bondSeries={bondSeries}
          setBondSeries={setBondSeries}
          bondPurchaseDate={bondPurchaseDate}
          setBondPurchaseDate={setBondPurchaseDate}
          bondMaturityDate={bondMaturityDate}
          setBondMaturityDate={setBondMaturityDate}
          bondNominal={bondNominal}
          setBondNominal={setBondNominal}
          bondQty={bondQty}
          setBondQty={setBondQty}
          bondRateBps={bondRateBps}
          setBondRateBps={setBondRateBps}
          bondMarginBps={bondMarginBps}
          setBondMarginBps={setBondMarginBps}
          bondEarlyRedemptionFee={bondEarlyRedemptionFee}
          setBondEarlyRedemptionFee={setBondEarlyRedemptionFee}
          bondTypeHasMargin={bondTypeHasMargin}
          bondRateBpsError={bondRateBpsError}
          bondMarginBpsError={bondMarginBpsError}
          bondSeriesError={bondSeriesError}
          canCreateBond={canCreateBond}
          createBond={createBond}
          handleCreateBond={handleCreateBond}
          bondTypes={bondTypes}
        />
      </SidePanel>

      <SidePanel open={savingForm === 'DEPOSIT'} onClose={closePanel} eyebrow="Oszczędzanie" title="Nowa lokata bankowa" width={640}>
        <DepositCreateForm
          embedded
          visibleAccounts={visibleAccounts}
          depositAccountId={depositAccountId}
          setDepositAccountId={setDepositAccountId}
          depositName={depositName}
          setDepositName={setDepositName}
          depositPrincipal={depositPrincipal}
          setDepositPrincipal={setDepositPrincipal}
          depositStartDate={depositStartDate}
          setDepositStartDate={setDepositStartDate}
          depositMonths={depositMonths}
          setDepositMonths={setDepositMonths}
          depositRatePct={depositRatePct}
          setDepositRatePct={setDepositRatePct}
          depositCapitalization={depositCapitalization}
          setDepositCapitalization={setDepositCapitalization}
          depositBelkaTax={depositBelkaTax}
          setDepositBelkaTax={setDepositBelkaTax}
          createBankDeposit={createBankDeposit}
          handleCreateDeposit={handleCreateDeposit}
          depositCapitalizations={depositCapitalizations}
          depositCapitalizationLabels={depositCapitalizationLabels}
        />
      </SidePanel>

      <EmployeeSavingsPanel accounts={visibleAccounts} showCreateForm={savingForm === 'IRREGULAR'} />

      <BankDepositsTable
        bankDeposits={bankDeposits}
        deleteBankDeposit={deleteBankDeposit}
        depositCapitalizationLabels={depositCapitalizationLabels}
      />

      <BondsTable
        bonds={bonds}
        accountNameById={accountNameById}
        refreshBondRates={refreshBondRates}
        handleRedeemBond={handleRedeemBond}
        handleEditBond={handleEditBond}
        deleteBond={deleteBond}
        positiveColor={positiveColor}
        negativeColor={negativeColor}
      />
    </Stack>
  );
}
