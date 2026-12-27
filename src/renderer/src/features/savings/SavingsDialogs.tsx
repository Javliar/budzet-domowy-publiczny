import type { Dispatch, SetStateAction } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from '@mui/material';
import type { AccountDto, BondTypeDto } from '@shared/contracts';
import { formatDateISO } from '../../lib/format';
import { hasBondMargin } from './bondHelpers';

type MutationLike = {
  isLoading?: boolean;
  isError?: boolean;
  error?: { message?: string } | null;
};

export type BondEditDraft = {
  id: string;
  accountId: string;
  type: BondTypeDto;
  seriesCode: string;
  purchaseDate: string;
  maturityDate: string;
  nominal: string;
  quantity: string;
  firstPeriodRateBps: string;
  marginBps: string;
  earlyRedemptionFee: string;
};

export type BondRedeemDraft = {
  id: string;
  seriesCode: string;
  maturityDate: string;
  quantity: number;
  isEarly: boolean;
  feePerBond: string;
};

export function SavingsDialogs({
  visibleAccounts,
  bondTypes,
  bondEditDraft,
  setBondEditDraft,
  bondEditSeriesError,
  bondEditRateError,
  bondEditMarginError,
  bondEditQuantityError,
  canSaveBondEdit,
  updateBond,
  handleSaveBondEdit,
  bondRedeemDraft,
  setBondRedeemDraft,
  redeemBond,
  handleConfirmBondRedeem
}: {
  visibleAccounts: AccountDto[];
  bondTypes: BondTypeDto[];
  bondEditDraft: BondEditDraft | null;
  setBondEditDraft: Dispatch<SetStateAction<BondEditDraft | null>>;
  bondEditSeriesError: string;
  bondEditRateError: string;
  bondEditMarginError: string;
  bondEditQuantityError: string;
  canSaveBondEdit: boolean;
  updateBond: MutationLike;
  handleSaveBondEdit: () => void;
  bondRedeemDraft: BondRedeemDraft | null;
  setBondRedeemDraft: Dispatch<SetStateAction<BondRedeemDraft | null>>;
  redeemBond: MutationLike;
  handleConfirmBondRedeem: () => void;
}): JSX.Element {
  return (
    <>
      <Dialog open={Boolean(bondEditDraft)} onClose={() => setBondEditDraft(null)} fullWidth maxWidth="sm">
        <DialogTitle>Edytuj obligację</DialogTitle>
        {bondEditDraft && (
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {updateBond.isError && <Alert severity="error">{updateBond.error?.message ?? 'Nie udało się zapisać obligacji.'}</Alert>}
              <TextField select label="Konto" value={bondEditDraft.accountId} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, accountId: e.target.value } : draft)} size="small">
                <MenuItem value="">Bez konta</MenuItem>
                {visibleAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name} · {account.currency}</MenuItem>)}
              </TextField>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField select label="Typ" value={bondEditDraft.type} onChange={(e) => {
                  const nextType = e.target.value as BondTypeDto;
                  setBondEditDraft((draft) => draft ? { ...draft, type: nextType, marginBps: hasBondMargin(nextType) ? draft.marginBps : '0' } : draft);
                }} size="small" sx={{ minWidth: 130 }}>{bondTypes.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}</TextField>
                <TextField label="Seria" value={bondEditDraft.seriesCode} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, seriesCode: e.target.value.toUpperCase() } : draft)} size="small" error={Boolean(bondEditSeriesError)} helperText={bondEditSeriesError || ' '} fullWidth />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField label="Data zakupu" type="date" value={bondEditDraft.purchaseDate} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, purchaseDate: e.target.value } : draft)} size="small" InputLabelProps={{ shrink: true }} fullWidth />
                <TextField label="Data wykupu" type="date" value={bondEditDraft.maturityDate} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, maturityDate: e.target.value } : draft)} size="small" InputLabelProps={{ shrink: true }} fullWidth />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField label="Nominał jednej obligacji" value={bondEditDraft.nominal} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, nominal: e.target.value } : draft)} size="small" fullWidth />
                <TextField label="Liczba obligacji" value={bondEditDraft.quantity} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, quantity: e.target.value } : draft)} size="small" error={Boolean(bondEditQuantityError)} helperText={bondEditQuantityError || ' '} fullWidth />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField label="Oproc. bps" value={bondEditDraft.firstPeriodRateBps} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, firstPeriodRateBps: e.target.value } : draft)} size="small" error={Boolean(bondEditRateError)} helperText={bondEditRateError || ' '} fullWidth />
                {hasBondMargin(bondEditDraft.type) && <TextField label="Marża bps" value={bondEditDraft.marginBps} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, marginBps: e.target.value } : draft)} size="small" error={Boolean(bondEditMarginError)} helperText={bondEditMarginError || ' '} fullWidth />}
              </Stack>
              <TextField label="Opłata wcześniejszego wykupu za 1 obligację" value={bondEditDraft.earlyRedemptionFee} onChange={(e) => setBondEditDraft((draft) => draft ? { ...draft, earlyRedemptionFee: e.target.value } : draft)} size="small" helperText="Kwota podpowiadana później w dialogu wcześniejszego wykupu." fullWidth />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setBondEditDraft(null)}>Anuluj</Button>
          <Button variant="contained" disabled={!canSaveBondEdit || updateBond.isLoading} onClick={handleSaveBondEdit}>Zapisz</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(bondRedeemDraft)} onClose={() => setBondRedeemDraft(null)} fullWidth maxWidth="xs">
        <DialogTitle>Wykup obligację</DialogTitle>
        {bondRedeemDraft && (
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity={bondRedeemDraft.isEarly ? 'warning' : 'info'}>
                {bondRedeemDraft.isEarly ? `To jest wykup przed terminem ${formatDateISO(bondRedeemDraft.maturityDate)}. Podaj opłatę za 1 obligację.` : `Potwierdź wykup obligacji ${bondRedeemDraft.seriesCode}.`}
              </Alert>
              <Alert severity="warning">Tej operacji nie da się cofnąć po zapisaniu.</Alert>
              <TextField label="Opłata za wcześniejszy wykup za 1 obligację" value={bondRedeemDraft.feePerBond} onChange={(e) => setBondRedeemDraft((draft) => draft ? { ...draft, feePerBond: e.target.value } : draft)} size="small" disabled={!bondRedeemDraft.isEarly} helperText={`Liczba obligacji: ${bondRedeemDraft.quantity}`} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setBondRedeemDraft(null)}>Anuluj</Button>
          <Button variant="contained" color="primary" disabled={redeemBond.isLoading} onClick={handleConfirmBondRedeem}>Wykup</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
