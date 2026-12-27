import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

export type OnboardingAccountDraft<TType extends string> = {
  name: string;
  institution: string;
  type: TType;
  currency: string;
  taxTreatment: 'STANDARD' | 'IKE' | 'IKZE' | 'PPK' | 'OKI';
};

type OnboardingDialogProps<TType extends string> = {
  open: boolean;
  step: number;
  onClose: () => void;
  creatingProfile: boolean;
  profileError: string | null;
  onCreateProfile: (name: string) => void;
  account: OnboardingAccountDraft<TType>;
  onAccountChange: (patch: Partial<OnboardingAccountDraft<TType>>) => void;
  accountTypes: readonly TType[];
  accountTypeLabels: Record<TType, string>;
  currencies: readonly string[];
  creatingAccount: boolean;
  accountError: string | null;
  onCreateAccount: () => void;
  onGoToImport: () => void;
  onSkipImport: () => void;
  onFinish: () => void;
  /** Kończy konfigurację i otwiera oprowadzanie po programie. */
  onStartTour: () => void;
  onDismiss: () => void;
};

const STEP_LABELS = ['Profil', 'Konto', 'Transakcje', 'Kategorie'];
const TAX_TREATMENTS = [['STANDARD', 'Zwykły rachunek'], ['IKE', 'IKE'], ['IKZE', 'IKZE'], ['PPK', 'PPK'], ['OKI', 'OKI (od 2027)']] as const;

/** Czterokrokowe wprowadzenie dla nowego profilu: profil → konto → import → kategorie. */
export function OnboardingDialog<TType extends string>(props: OnboardingDialogProps<TType>): JSX.Element {
  const { open, step, onClose, account, onAccountChange } = props;
  const [profileName, setProfileName] = useState('');
  const accountReady = Boolean(account.name.trim() && account.institution.trim()) && !props.creatingAccount;
  const submitProfile = (event: FormEvent): void => { event.preventDefault(); if (profileName.trim() && !props.creatingProfile) props.onCreateProfile(profileName.trim()); };
  const submitAccount = (event: FormEvent): void => { event.preventDefault(); if (accountReady) props.onCreateAccount(); };

  return (
    <Dialog open={open} onClose={(_event, reason) => { if (reason !== 'backdropClick') onClose(); }} fullWidth maxWidth="md">
      <DialogTitle>Witaj w aplikacji Budżet Domowy · krok {step + 1} z 4</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0.75 }}>
            {STEP_LABELS.map((label, index) => <Box key={label} sx={{ height: 5, borderRadius: 3, bgcolor: index <= step ? 'primary.main' : 'action.disabledBackground' }} />)}
          </Box>
          {step === 0 && <Stack component="form" onSubmit={submitProfile} spacing={2}>
            <Box><Typography variant="h6">Utwórz profil</Typography><Typography variant="body2" color="text.secondary">Podaj nazwę swojego profilu, np. imię. W tym profilu będą zapisane Twoje konta, transakcje i ustawienia.</Typography></Box>
            <TextField autoFocus label="Nazwa profilu" value={profileName} onChange={(event) => setProfileName(event.target.value)} placeholder="np. Ania" fullWidth />
            {props.profileError && <Alert severity="error">{props.profileError}</Alert>}
            <Button type="submit" variant="contained" disabled={!profileName.trim() || props.creatingProfile}>Utwórz profil i przejdź dalej</Button>
          </Stack>}
          {step === 1 && <Stack component="form" onSubmit={submitAccount} spacing={2}>
            <Box><Typography variant="h6">Utwórz pierwsze konto</Typography><Typography variant="body2" color="text.secondary">Dodaj rachunek, do którego za chwilę zaimportujesz historię transakcji.</Typography></Box>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField label="Nazwa konta" value={account.name} onChange={(event) => onAccountChange({ name: event.target.value })} fullWidth />
              <TextField label="Instytucja finansowa" value={account.institution} onChange={(event) => onAccountChange({ institution: event.target.value })} placeholder="np. ING Bank Śląski" fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
              <TextField select label="Typ konta" value={account.type} onChange={(event) => onAccountChange({ type: event.target.value as TType })} fullWidth>{props.accountTypes.map((type) => <MenuItem key={type} value={type}>{props.accountTypeLabels[type]}</MenuItem>)}</TextField>
              <TextField select label="Waluta" value={account.currency} onChange={(event) => onAccountChange({ currency: event.target.value })} fullWidth>{props.currencies.map((currency) => <MenuItem key={currency} value={currency}>{currency}</MenuItem>)}</TextField>
            </Stack>
            {props.accountError && <Alert severity="error">{props.accountError}</Alert>}
            {account.type === 'INVESTMENT' && <TextField select label="Rodzaj rachunku inwestycyjnego" value={account.taxTreatment} onChange={(event) => onAccountChange({ taxTreatment: event.target.value as OnboardingAccountDraft<TType>['taxTreatment'] })}>{TAX_TREATMENTS.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>}
            <Button type="submit" variant="contained" disabled={!accountReady}>Utwórz konto i przejdź dalej</Button>
          </Stack>}
          {step === 2 && <Stack spacing={2}>
            <Box><Typography variant="h6">Zaimportuj transakcje</Typography><Typography variant="body2" color="text.secondary">Przejdź do dodawania transakcji, wybierz plik CSV/XLSX i potwierdź import. Po udanym imporcie tutorial automatycznie pokaże ostatni krok.</Typography></Box>
            <Alert severity="info">Możesz też dodać transakcje ręcznie. Jeśli nie masz teraz pliku, pomiń import i wróć do niego później.</Alert>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button variant="contained" onClick={props.onGoToImport}>Przejdź do importu</Button>
              <Button variant="text" onClick={props.onSkipImport}>Pomiń na razie</Button>
            </Stack>
          </Stack>}
          {step === 3 && <Stack spacing={2}>
            <Box><Typography variant="h6">Sprawdź kategorie i reguły</Typography><Typography variant="body2" color="text.secondary">Kategorie startowe są gotowe. W regułach możesz zdecydować, czy dopasowanie ma korzystać z opisu, odbiorcy/nadawcy czy dokładnej kwoty.</Typography></Box>
            <Alert severity="success">Podstawowa konfiguracja jest zakończona. Dashboard i raporty będą uzupełniały się wraz z kolejnymi danymi.</Alert>
            <Typography variant="body2">Pierwszy raz w programie? Samouczek pokaże, co jest w której zakładce i jak ustawić program pod siebie. Możesz go przerwać w każdej chwili.</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button variant="contained" onClick={props.onStartTour}>Zobacz, co gdzie jest</Button>
              <Button variant="outlined" onClick={props.onFinish}>Zakończ i sprawdź kategorie</Button>
            </Stack>
          </Stack>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, justifyContent: 'space-between', gap: 2 }}>
        <Typography variant="caption" color="text.secondary">Samouczek uruchomisz później w zakładce Pomoc.</Typography>
        <Button onClick={props.onDismiss} sx={{ flexShrink: 0 }}>Pomiń tutorial</Button>
      </DialogActions>
    </Dialog>
  );
}
