import { Alert, Button, Card, CardContent, CardHeader, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined';
import { useState } from 'react';
import { trpc } from '../../trpc';
import { personInput } from '@shared/taxFunding';
import { TableActionButton } from '../../ui/tableTools';

/** Osoba z gospodarstwa (ten sam model co w Podatkach: TaxPerson). */
export type HouseholdPerson = { id: string; name: string; birthDate?: string | null; taxResidence?: string; role?: 'ADULT' | 'CHILD' | 'OTHER'; accountCount?: number };

export const PERSON_ROLE_LABELS: Record<'ADULT' | 'CHILD' | 'OTHER', string> = { ADULT: 'Dorosły', CHILD: 'Dziecko', OTHER: 'Inna osoba' };

/** Po zmianie osób odświeża listę właścicieli kont i dane modułu podatków (te same osoby). */
function useRefreshPeople(): () => Promise<void> {
  const utils = trpc.useContext();
  return async () => { await Promise.all([utils.banking.listAccountOwners.invalidate(), utils.banking.listAccounts.invalidate(), utils.taxFunding.invalidate()]); };
}

/** Dodanie lub edycja osoby. Rezydencję podatkową zostawiamy bez zmian (ustawia się ją w Podatkach). */
export function PersonDialog({ open, person, onClose, onSaved }: { open: boolean; person?: HouseholdPerson | null; onClose: () => void; onSaved?: (id: string) => void }): JSX.Element {
  const [name, setName] = useState(person?.name ?? '');
  const [role, setRole] = useState<'ADULT' | 'CHILD' | 'OTHER'>(person?.role ?? 'ADULT');
  const [birthDate, setBirthDate] = useState(person?.birthDate ?? '');
  const refresh = useRefreshPeople();
  const [formError, setFormError] = useState<string | null>(null);
  const save = trpc.taxFunding.savePerson.useMutation({ onSuccess: async (result) => { await refresh(); onSaved?.(result.id); onClose(); } });
  const submit = (): void => {
    if (!name.trim() || save.isLoading) return;
    // Walidacja przed wysłaniem — czytelny komunikat zamiast surowego błędu z serwera.
    const parsed = personInput.safeParse({ ...(person?.id ? { id: person.id } : {}), name: name.trim(), birthDate: birthDate || null, taxResidence: (person?.taxResidence as 'UNKNOWN' | 'PL' | 'OTHER' | undefined) ?? 'UNKNOWN', role });
    if (!parsed.success) { setFormError(parsed.error.issues[0]?.message ?? 'Sprawdź dane osoby.'); return; }
    setFormError(null);
    save.mutate(parsed.data);
  };
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  return (
    <Dialog open={open} onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="xs">
      <DialogTitle>{person?.id ? 'Edytuj osobę' : 'Nowa osoba'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField autoFocus label="Imię lub nazwa osoby" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submit(); }} inputProps={{ maxLength: 80 }} />
          <TextField select label="Rola w gospodarstwie" value={role} onChange={(event) => setRole(event.target.value as 'ADULT' | 'CHILD' | 'OTHER')}>
            {(Object.entries(PERSON_ROLE_LABELS) as Array<[string, string]>).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <TextField label="Data urodzenia (opcjonalnie)" type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: today }} helperText="Przydaje się w Podatkach (np. wypłaty z IKE/IKZE)." />
          {formError && <Alert severity="error">{formError}</Alert>}
          {save.isError && <Alert severity="error">{save.error.message}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button>
        <Button variant="contained" disabled={!name.trim() || save.isLoading} onClick={submit}>Zapisz osobę</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Przycisk „+ Nowa osoba” przy wyborze właściciela konta — po zapisie od razu wybiera nową osobę. */
export function NewPersonButton({ onCreated, size = 'medium' }: { onCreated: (id: string) => void; size?: 'small' | 'medium' }): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} variant="text" startIcon={<PersonAddAltOutlinedIcon fontSize="small" />} onClick={() => setOpen(true)} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }} data-new-person>Nowa osoba</Button>
      {open && <PersonDialog open onClose={() => setOpen(false)} onSaved={onCreated} />}
    </>
  );
}

/** Ustawienia → Domownicy: osoby, którym przypisujesz konta (te same osoby co w Podatkach). */
export function HouseholdPeopleCard({ people }: { people: HouseholdPerson[] }): JSX.Element {
  const [editing, setEditing] = useState<HouseholdPerson | null | 'NEW'>(null);
  const refresh = useRefreshPeople();
  const remove = trpc.taxFunding.deletePerson.useMutation({ onSuccess: refresh });
  return (
    <Card variant="outlined" data-household-people data-tour="household">
      <CardHeader
        title="Domownicy"
        subheader="Osoby w gospodarstwie. Konto prowadzisz Ty, ale możesz je przypisać domownikowi (Konta → Właściciel). Te same osoby widzi moduł Podatki."
        action={<Button variant="contained" startIcon={<PersonAddAltOutlinedIcon />} onClick={() => setEditing('NEW')} sx={{ whiteSpace: 'nowrap' }}>Nowa osoba</Button>}
      />
      <CardContent sx={{ p: 0, overflowX: 'auto' }}>
        {remove.isError && <Alert severity="error" sx={{ m: 2 }}>{remove.error.message}</Alert>}
        {people.length === 0 ? (
          <Typography color="text.secondary" sx={{ px: 2.5, pb: 2.5 }}>Brak osób. Dodaj pierwszą osobę, aby przypisywać jej konta.</Typography>
        ) : (
          <Table size="small" sx={{ minWidth: 520 }}>
            <TableHead>
              <TableRow>
                <TableCell>Osoba</TableCell>
                <TableCell>Rola</TableCell>
                <TableCell>Data urodzenia</TableCell>
                <TableCell align="right">Przypisane konta</TableCell>
                <TableCell align="right">Akcje</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {people.map((person) => (
                <TableRow key={person.id}>
                  <TableCell sx={{ fontWeight: 600 }}>{person.name}</TableCell>
                  <TableCell>{PERSON_ROLE_LABELS[person.role ?? 'ADULT']}</TableCell>
                  <TableCell>{person.birthDate || '—'}</TableCell>
                  <TableCell align="right">{person.accountCount ?? 0}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <TableActionButton label="Edytuj osobę" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => setEditing(person)} />
                    <TableActionButton label="Usuń osobę" icon={<DeleteOutlineIcon fontSize="small" />} color="error" disabled={remove.isLoading} onClick={() => { if (window.confirm(`Usunąć osobę „${person.name}”?\n\nUsunięte zostaną też jej roczne dane podatkowe (ustawienia PIT za wszystkie lata) — tego nie da się cofnąć poza kopią zapasową. Jej konta zostaną bez właściciela; same konta i transakcje zostają.`)) remove.mutate({ id: person.id, confirmation: 'Usuń osobę' }); }} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {editing && <PersonDialog open person={editing === 'NEW' ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}
