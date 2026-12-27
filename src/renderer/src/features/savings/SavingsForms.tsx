import { Alert, Box, Button, Card, CardContent, CardHeader, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import type { AccountDto, BondTypeDto, DepositCapitalizationDto } from '@shared/contracts';
import { defaultBondMaturityDate, hasBondMargin } from './bondHelpers';
import type { MutationLike, SavingsFormMode } from './savingsTypes';

export function SavingsFormSwitcher({
  savingForm,
  setSavingForm
}: {
  savingForm: SavingsFormMode;
  setSavingForm: (value: SavingsFormMode) => void;
}): JSX.Element {
  return (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <Button
        variant={savingForm === 'BOND' ? 'contained' : 'outlined'}
        startIcon={<AddCircleOutlineIcon />}
        onClick={() => setSavingForm(savingForm === 'BOND' ? null : 'BOND')}
      >
        Dodaj obligację skarbową
      </Button>
      <Button
        variant={savingForm === 'DEPOSIT' ? 'contained' : 'outlined'}
        startIcon={<AddCircleOutlineIcon />}
        onClick={() => setSavingForm(savingForm === 'DEPOSIT' ? null : 'DEPOSIT')}
      >
        Dodaj lokatę bankową
      </Button>
      <Button
        variant={savingForm === 'IRREGULAR' ? 'contained' : 'outlined'}
        startIcon={<AddCircleOutlineIcon />}
        onClick={() => setSavingForm(savingForm === 'IRREGULAR' ? null : 'IRREGULAR')}
      >
        Dodaj inne oszczędzanie
      </Button>
    </Stack>
  );
}

/** Grupa pól formularza: tytuł sekcji i siatka 2 kolumn (na wąskim ekranie 1) — z oddechem między polami. */
function FormSection({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <Box component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      <Typography component="legend" variant="overline" color="text.secondary" sx={{ display: 'block', mb: 1.25, lineHeight: 1.6 }}>{title}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2, minmax(0,1fr))' }, columnGap: 2, rowGap: 2.25 }}>{children}</Box>
    </Box>
  );
}

export function BondCreateForm({
  visibleAccounts,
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
  bondTypes,
  embedded = false
}: {
  visibleAccounts: AccountDto[];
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
  bondTypes: BondTypeDto[];
  embedded?: boolean;
}): JSX.Element {
  const body = (
    <>
        <Stack spacing={3}>
          <FormSection title="Obligacja">
            <TextField select fullWidth label="Konto" value={bondAccountId} onChange={(e) => setBondAccountId(e.target.value)} sx={{ gridColumn: { sm: '1 / -1' } }}>
              {visibleAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name} · {account.currency}</MenuItem>)}
            </TextField>
            <TextField
              select
              fullWidth
              label="Typ"
              value={bondType}
              onChange={(e) => {
                const nextType = e.target.value as BondTypeDto;
                setBondType(nextType);
                if (!hasBondMargin(nextType)) setBondMarginBps('0');
                setBondMaturityDate(defaultBondMaturityDate(nextType, bondPurchaseDate));
              }}
            >
              {bondTypes.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
            </TextField>
            <TextField fullWidth label="Seria" value={bondSeries} onChange={(e) => setBondSeries(e.target.value.toUpperCase())} error={Boolean(bondSeriesError)} helperText={bondSeriesError || 'np. COI0629'} inputProps={{ maxLength: bondType.length + 4 }} />
          </FormSection>
          <FormSection title="Daty">
            <TextField fullWidth label="Data zakupu" type="date" value={bondPurchaseDate} onChange={(e) => setBondPurchaseDate(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField fullWidth label="Data wykupu" type="date" value={bondMaturityDate} onChange={(e) => setBondMaturityDate(e.target.value)} InputLabelProps={{ shrink: true }} helperText="Podpowiadana z typu i daty zakupu" />
          </FormSection>
          <FormSection title="Kwoty i oprocentowanie">
            <TextField fullWidth label="Nominał (zł)" value={bondNominal} onChange={(e) => setBondNominal(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText="Za 1 obligację, zwykle 100 zł" />
            <TextField fullWidth label="Liczba obligacji" value={bondQty} onChange={(e) => setBondQty(e.target.value)} inputProps={{ inputMode: 'numeric' }} />
            <TextField fullWidth label="Oprocentowanie (pb)" value={bondRateBps} onChange={(e) => setBondRateBps(e.target.value)} error={Boolean(bondRateBpsError)} helperText={bondRateBpsError || 'Punkty bazowe: 650 = 6,50%'} inputProps={{ inputMode: 'numeric' }} />
            {bondTypeHasMargin && <TextField fullWidth label="Marża (pb)" value={bondMarginBps} onChange={(e) => setBondMarginBps(e.target.value)} error={Boolean(bondMarginBpsError)} helperText={bondMarginBpsError || '125 = 1,25 pp ponad wskaźnik (inflację lub stopę NBP)'} inputProps={{ inputMode: 'numeric' }} />}
            <TextField fullWidth label="Opłata za wcześniejszy wykup (zł)" value={bondEarlyRedemptionFee} onChange={(e) => setBondEarlyRedemptionFee(e.target.value)} helperText="Za 1 obligację" inputProps={{ inputMode: 'decimal' }} />
          </FormSection>
          <Stack direction="row" justifyContent="flex-end">
            <Button variant="contained" disabled={!canCreateBond || createBond.isLoading} onClick={handleCreateBond}>Dodaj obligację</Button>
          </Stack>
        </Stack>
        {createBond.isError && <Alert severity="error" sx={{ mt: 2 }}>{createBond.error?.message}</Alert>}
        {createBond.isSuccess && <Alert severity="success" sx={{ mt: 2 }}>Obligacja została dodana.</Alert>}
    </>
  );
  if (embedded) return body;
  return (
    <Card variant="outlined">
      <CardHeader title="Dodaj obligację skarbową" />
      <CardContent>{body}</CardContent>
    </Card>
  );
}

export function DepositCreateForm({
  visibleAccounts,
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
  depositCapitalizations,
  depositCapitalizationLabels,
  embedded = false
}: {
  visibleAccounts: AccountDto[];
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
  depositCapitalizations: DepositCapitalizationDto[];
  depositCapitalizationLabels: Record<DepositCapitalizationDto, string>;
  embedded?: boolean;
}): JSX.Element {
  const body = (
    <>
        <Stack spacing={3}>
          <FormSection title="Lokata">
            <TextField select fullWidth label="Konto" value={depositAccountId} onChange={(e) => setDepositAccountId(e.target.value)}>
              {visibleAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name} · {account.currency}</MenuItem>)}
            </TextField>
            <TextField fullWidth label="Nazwa" value={depositName} onChange={(e) => setDepositName(e.target.value)} helperText="np. Lokata 6M" />
          </FormSection>
          <FormSection title="Kwota i okres">
            <TextField fullWidth label={`Kwota (${visibleAccounts.find((account) => account.id === depositAccountId)?.currency ?? 'PLN'})`} value={depositPrincipal} onChange={(e) => setDepositPrincipal(e.target.value)} inputProps={{ inputMode: 'decimal' }} />
            <TextField fullWidth label="Data założenia" type="date" value={depositStartDate} onChange={(e) => setDepositStartDate(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField fullWidth label="Okres (miesiące)" value={depositMonths} onChange={(e) => setDepositMonths(e.target.value)} inputProps={{ inputMode: 'numeric' }} />
            <TextField fullWidth label="Oprocentowanie roczne (%)" value={depositRatePct} onChange={(e) => setDepositRatePct(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText="np. 5,5" />
          </FormSection>
          <FormSection title="Rozliczenie">
            <TextField select fullWidth label="Kapitalizacja" value={depositCapitalization} onChange={(e) => setDepositCapitalization(e.target.value as DepositCapitalizationDto)}>
              {depositCapitalizations.map((item) => <MenuItem key={item} value={item}>{depositCapitalizationLabels[item]}</MenuItem>)}
            </TextField>
            <FormControlLabel sx={{ m: 0, alignSelf: 'center' }} control={<Switch checked={depositBelkaTax} onChange={(e) => setDepositBelkaTax(e.target.checked)} />} label="Potrącaj podatek Belki (19%)" />
          </FormSection>
          <Stack direction="row" justifyContent="flex-end">
            <Button variant="contained" disabled={!depositAccountId || createBankDeposit.isLoading} onClick={handleCreateDeposit}>Dodaj lokatę</Button>
          </Stack>
        </Stack>
    </>
  );
  if (embedded) return body;
  return (
    <Card variant="outlined">
      <CardHeader title="Dodaj lokatę bankową" />
      <CardContent>{body}</CardContent>
    </Card>
  );
}
