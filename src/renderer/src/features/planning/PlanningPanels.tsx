import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import PauseCircleOutlineRoundedIcon from '@mui/icons-material/PauseCircleOutlineRounded';
import PlayCircleOutlineRoundedIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import { alpha, Alert, Box, Button, Card, CardContent, CardHeader, Chip, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { AccountDto, CategoryDto, NoteDto, RecurringPaymentDto } from '@shared/contracts';
import { formatDateISO, formatMoney } from '../../lib/format';
import { TableActionButton } from '../../ui/tableTools';
import { SidePanel } from '../../ui/kit';
import { taxDeadlines, type TaxDeadline } from '@shared/taxDeadlines';

function majorToMinor(value: string): string | null {
  const raw = value.replace(/\s+/g, '').replace(',', '.');
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const negative = raw.startsWith('-');
  const [majorRaw, minorRaw = ''] = raw.replace('-', '').split('.');
  return `${negative ? '-' : ''}${BigInt(majorRaw || '0') * 100n + BigInt((minorRaw + '00').slice(0, 2))}`;
}

function minorToMajor(value: string): string {
  const minor = BigInt(value || '0');
  const sign = minor < 0n ? '-' : '';
  const abs = minor < 0n ? -minor : minor;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
}

const MONTHS = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];

export function RecurringPaymentsPanel({ recurringPayments, visibleAccounts, activeCategories, upsertRecurringPayment, deleteRecurringPayment }: { recurringPayments: any; visibleAccounts: AccountDto[]; activeCategories: CategoryDto[]; upsertRecurringPayment: any; deleteRecurringPayment: any }): JSX.Element {
  const accounts = visibleAccounts ?? [];
  const categories = activeCategories ?? [];
  const firstAccount = accounts[0];
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState(firstAccount?.id ?? '');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [frequency, setFrequency] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [monthOfYear, setMonthOfYear] = useState('1');
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [reminderDaysBefore, setReminderDaysBefore] = useState('0');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!accountId && firstAccount) setAccountId(firstAccount.id);
  }, [accountId, firstAccount]);

  const accountName = (id: string): string => accounts.find((account) => account.id === id)?.name ?? '—';
  const categoryName = (id: string | null | undefined): string => categories.find((category) => category.id === id)?.name ?? 'Brak';
  const reset = (): void => {
    setEditingId(null);
    setName('');
    setAmount('');
    setCategoryId('');
    setFrequency('MONTHLY');
    setMonthOfYear('1');
    setDayOfMonth('1');
    setReminderDaysBefore('0');
    setUrl('');
    setNote('');
  };
  const save = (): void => {
    const amountMinor = majorToMinor(amount);
    const account = accounts.find((item) => item.id === accountId);
    if (!amountMinor || !account || !name.trim()) return;
    upsertRecurringPayment.mutate({
      id: editingId ?? undefined,
      accountId,
      name: name.trim(),
      amountMinor,
      currency: account.currency,
      categoryId: categoryId || null,
      frequency,
      monthOfYear: frequency === 'YEARLY' ? Number(monthOfYear) : null,
      dayOfMonth: Number(dayOfMonth),
      reminderDaysBefore: reminderDaysBefore === '' ? null : Number(reminderDaysBefore),
      url: url.trim() || null,
      note: note.trim() || null,
      isActive: editingId ? items.find((item: RecurringPaymentDto) => item.id === editingId)?.isActive ?? true : true
    }, { onSuccess: () => { reset(); setPanelOpen(false); } });
  };
  const edit = (payment: RecurringPaymentDto): void => {
    setEditingId(payment.id);
    setName(payment.name);
    setAccountId(payment.accountId);
    setAmount(minorToMajor(payment.amountMinor));
    setCategoryId(payment.categoryId ?? '');
    setFrequency(payment.frequency ?? 'MONTHLY');
    setMonthOfYear(String(payment.monthOfYear ?? 1));
    setDayOfMonth(String(payment.dayOfMonth));
    setReminderDaysBefore(payment.reminderDaysBefore === null || payment.reminderDaysBefore === undefined ? '0' : String(payment.reminderDaysBefore));
    setUrl(payment.url ?? '');
    setNote(payment.note ?? '');
    setPanelOpen(true);
  };
  const items = recurringPayments?.data ?? [];
  const parsedDay = Number(dayOfMonth);
  const parsedMonth = Number(monthOfYear);
  const parsedReminder = reminderDaysBefore === '' ? null : Number(reminderDaysBefore);
  const scheduleValid = Number.isInteger(parsedDay)
    && parsedDay >= 1
    && parsedDay <= 31
    && (frequency === 'MONTHLY' || (Number.isInteger(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12))
    && (parsedReminder === null || (Number.isInteger(parsedReminder) && parsedReminder >= 0 && parsedReminder <= 365));

  const upcoming = items
    .filter((payment: RecurringPaymentDto) => payment.isActive && payment.daysUntilNextPayment >= 0 && payment.daysUntilNextPayment <= 30)
    .sort((a: RecurringPaymentDto, b: RecurringPaymentDto) => a.daysUntilNextPayment - b.daysUntilNextPayment)
    .slice(0, 6);
  const isSoon = (payment: RecurringPaymentDto): boolean => payment.daysUntilNextPayment <= Math.max(3, payment.reminderDaysBefore ?? 0);
  const openNew = (): void => { reset(); setPanelOpen(true); };
  const closePanel = (): void => { setPanelOpen(false); reset(); };
  return (
    <Card variant="outlined">
      <CardHeader title="Płatności cykliczne" subheader="Plan i odliczanie do kolejnych płatności. Te pozycje nie tworzą historii transakcji." action={<Button variant="contained" data-tour="add-recurring" onClick={openNew}>+ Płatność cykliczna</Button>} />
      <CardContent>
        <Stack spacing={2}>
          {upcoming.length > 0 && (
            <Box component="section" aria-label="Najbliższe 30 dni">
              <Typography variant="subtitle2" component="h3" sx={{ m: 0 }}>Najbliższe 30 dni</Typography>
              <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 1.25 }}>
                {upcoming.map((payment: RecurringPaymentDto) => {
                  const date = new Date(payment.nextPaymentDate);
                  const soon = isSoon(payment);
                  return (
                    <Stack key={payment.id} direction="row" gap={1.5} alignItems="center" sx={{ minWidth: 0, p: 1.25, borderRadius: '10px', border: 1, borderColor: soon ? (t) => alpha(t.palette.warning.main, 0.4) : 'divider', bgcolor: soon ? (t) => alpha(t.palette.warning.main, t.palette.mode === 'dark' ? 0.12 : 0.07) : 'action.hover' }}>
                      <Box sx={{ minWidth: 46, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.25, borderRadius: '8px', border: 1, borderColor: 'divider', bgcolor: 'background.paper', py: 0.75 }}>
                        <Typography sx={{ fontSize: 18, fontWeight: 700, lineHeight: 1.1 }}>{date.getDate()}</Typography>
                        <Typography variant="caption" display="block" color="text.secondary" sx={{ lineHeight: 1.2 }}>{date.toLocaleDateString('pl-PL', { month: 'short' })}</Typography>
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" fontWeight={650} noWrap>{payment.name}</Typography>
                        <Typography variant="caption" display="block" sx={{ overflowWrap: 'anywhere' }} color={soon ? 'warning.main' : 'text.secondary'}>{formatMoney({ amountMinor: payment.amountMinor, currency: payment.currency })} · {payment.daysUntilNextPayment === 0 ? 'dziś' : `za ${payment.daysUntilNextPayment} dni`}</Typography>
                      </Box>
                    </Stack>
                  );
                })}
              </Box>
            </Box>
          )}
          {recurringPayments?.isLoading ? <Alert severity="info">Ładowanie płatności cyklicznych...</Alert> : items.length > 0 ? (
            <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ minWidth: 880, '& .MuiTableCell-root': { minWidth: 0 }, '& .MuiTableCell-body': { whiteSpace: 'normal', overflowWrap: 'normal', wordBreak: 'normal', hyphens: 'auto', textOverflow: 'clip', overflow: 'visible', verticalAlign: 'middle' }, '& .MuiChip-label': { overflow: 'visible' } }}>
              <TableHead><TableRow><TableCell>Status</TableCell><TableCell>Nazwa</TableCell><TableCell>Konto i kategoria</TableCell><TableCell>Cykl</TableCell><TableCell>Następna płatność</TableCell><TableCell>Przypomnienie</TableCell><TableCell align="right">Kwota</TableCell><TableCell align="right">Akcje</TableCell></TableRow></TableHead>
              <TableBody>
                {items.map((payment: RecurringPaymentDto) => (
                  <TableRow key={payment.id}>
                    <TableCell><Chip size="small" color={payment.isActive ? 'success' : 'default'} variant="outlined" label={payment.isActive ? 'Aktywna' : 'Wyłączona'} /></TableCell>
                    <TableCell sx={{ minWidth: '160px !important', maxWidth: 280 }}><Typography variant="body2" fontWeight={600}>{payment.name}</Typography>{payment.note && <Typography variant="caption" color="text.secondary" display="block">{payment.note}</Typography>}</TableCell>
                    <TableCell sx={{ minWidth: '140px !important' }}><Typography variant="body2">{accountName(payment.accountId)}</Typography><Typography variant="caption" color="text.secondary">{categoryName(payment.categoryId)}</Typography></TableCell>
                    <TableCell>{payment.frequency === 'YEARLY' ? `Co rok · ${MONTHS[(payment.monthOfYear ?? 1) - 1]} ${payment.dayOfMonth}` : `Co miesiąc · ${payment.dayOfMonth}. dnia`}</TableCell>
                    <TableCell sx={{ minWidth: 120 }}><Stack spacing={0.5} alignItems="flex-start"><span>{formatDateISO(payment.nextPaymentDate)}</span><Chip size="small" color={isSoon(payment) && payment.isActive ? 'warning' : 'default'} label={payment.daysUntilNextPayment === 0 ? 'dziś' : `za ${payment.daysUntilNextPayment} dni`} /></Stack></TableCell>
                    <TableCell>{payment.reminderDaysBefore ? `${payment.reminderDaysBefore} dni wcześniej` : 'W dniu płatności'}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap !important' }}>{formatMoney({ amountMinor: payment.amountMinor, currency: payment.currency })}</TableCell>
                    <TableCell align="right" sx={{ width: '1%', whiteSpace: 'nowrap !important', maxWidth: 'none !important' }}><Stack direction="row" spacing={0.25} justifyContent="flex-end" alignItems="center" flexWrap="nowrap">{payment.url && <TableActionButton label="Otwórz link" icon={<OpenInNewRoundedIcon fontSize="small" />} onClick={() => window.open(payment.url!, '_blank', 'noreferrer')} />}<TableActionButton label={payment.isActive ? 'Wyłącz płatność' : 'Wznów płatność'} icon={payment.isActive ? <PauseCircleOutlineRoundedIcon fontSize="small" /> : <PlayCircleOutlineRoundedIcon fontSize="small" />} color={payment.isActive ? 'warning' : 'success'} onClick={() => upsertRecurringPayment.mutate({ id: payment.id, accountId: payment.accountId, name: payment.name, amountMinor: payment.amountMinor, currency: payment.currency, categoryId: payment.categoryId ?? null, frequency: payment.frequency, monthOfYear: payment.monthOfYear ?? null, dayOfMonth: payment.dayOfMonth, reminderDaysBefore: payment.reminderDaysBefore ?? null, url: payment.url ?? null, note: payment.note ?? null, isActive: !payment.isActive })} /><TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => edit(payment)} /><TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" onClick={() => { if (window.confirm(`Usunąć płatność ${payment.name}?`)) deleteRecurringPayment.mutate({ id: payment.id }); }} /></Stack></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table></Box>
          ) : <Alert severity="info">Brak zapisanych płatności cyklicznych.</Alert>}
        </Stack>
      </CardContent>
      <SidePanel open={panelOpen} onClose={closePanel} eyebrow="Planer" title={editingId ? 'Edycja płatności cyklicznej' : 'Nowa płatność cykliczna'} width={480}
        footer={<Stack direction="row" justifyContent="space-between" gap={1}><Button variant="outlined" onClick={closePanel}>Zamknij</Button><Button variant="contained" disableElevation disabled={!name.trim() || !accountId || !majorToMinor(amount) || !scheduleValid || !upsertRecurringPayment || upsertRecurringPayment.isLoading} onClick={save}>{editingId ? 'Zapisz' : 'Dodaj'}</Button></Stack>}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.5, alignItems: 'start' }}>
            <TextField label="Nazwa" value={name} onChange={(event) => setName(event.target.value)} size="small" fullWidth />
            <TextField select label="Konto" value={accountId} onChange={(event) => setAccountId(event.target.value)} size="small" fullWidth>{accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name} · {account.currency}</MenuItem>)}</TextField>
            <TextField label="Kwota" value={amount} onChange={(event) => setAmount(event.target.value)} size="small" fullWidth />
            <TextField select label="Kategoria" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} size="small" fullWidth><MenuItem value="">Brak</MenuItem>{categories.map((category) => <MenuItem key={category.id} value={category.id}>{category.name}</MenuItem>)}</TextField>
            <Box sx={{ }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>Częstotliwość płatności</Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={frequency}
                onChange={(_, value: 'MONTHLY' | 'YEARLY' | null) => { if (value) setFrequency(value); }}
              >
                <ToggleButton value="MONTHLY">Co miesiąc</ToggleButton>
                <ToggleButton value="YEARLY">Co rok</ToggleButton>
              </ToggleButtonGroup>
            </Box>
            {frequency === 'YEARLY' && (
              <TextField select label="Miesiąc płatności" value={monthOfYear} onChange={(event) => setMonthOfYear(event.target.value)} size="small" fullWidth>
                {MONTHS.map((month, index) => <MenuItem key={month} value={String(index + 1)}>{month}</MenuItem>)}
              </TextField>
            )}
            <TextField
              label={frequency === 'YEARLY' ? 'Dzień miesiąca płatności' : 'Dzień każdego miesiąca'}
              type="number"
              value={dayOfMonth}
              onChange={(event) => setDayOfMonth(event.target.value)}
              size="small"
              fullWidth
              inputProps={{ min: 1, max: 31 }}
              helperText="Jeżeli miesiąc ma mniej dni, termin przypadnie w jego ostatnim dniu."
            />
            <TextField label="Przypomnij dni wcześniej" type="number" value={reminderDaysBefore} onChange={(event) => setReminderDaysBefore(event.target.value)} size="small" fullWidth inputProps={{ min: 0, max: 365 }} />
            <TextField label="Link WWW" value={url} onChange={(event) => setUrl(event.target.value)} size="small" fullWidth />
            <TextField label="Notatka" value={note} onChange={(event) => setNote(event.target.value)} size="small" multiline minRows={1} maxRows={3} fullWidth />
          </Box>
      </SidePanel>
    </Card>
  );
}

export function NotesPanel({ notes, upsertNote, deleteNote }: { notes: any; upsertNote: any; deleteNote: any }): JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mode, setMode] = useState<'plain' | 'list'>('plain');
  const reset = (): void => {
    setEditingId(null);
    setTitle('');
    setBody('');
  };
  const save = (): void => {
    if (!title.trim() && !body.trim()) return;
    upsertNote.mutate({ id: editingId ?? undefined, title: title.trim() || 'Notatka', body }, { onSuccess: reset });
  };
  const edit = (note: NoteDto): void => {
    setEditingId(note.id);
    setTitle(note.title);
    setBody(note.body);
  };
  const addListPrefix = (): void => setBody((current) => current ? `${current}\n- ` : '- ');
  const appendFormat = (prefix: string, suffix = prefix): void => setBody((current) => `${current}${current ? '\n' : ''}${prefix}tekst${suffix}`);
  const items = notes?.data ?? [];

  return (
    <Card variant="outlined">
      <CardHeader title="Notatki" subheader="Szybkie notatki z podstawową edycją tekstu." />
      <CardContent>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems="flex-start">
            <TextField label="Tytuł" value={title} onChange={(event) => setTitle(event.target.value)} size="small" sx={{ minWidth: 260 }} />
            <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, value) => value && setMode(value)}>
              <ToggleButton value="plain">Tekst</ToggleButton>
              <ToggleButton value="list" onClick={addListPrefix}>Lista</ToggleButton>
            </ToggleButtonGroup>
            <Button variant="outlined" onClick={() => appendFormat('## ', '')}>Nagłówek</Button>
            <Button variant="outlined" onClick={() => appendFormat('**')}>Pogrub</Button>
            <Button variant="outlined" onClick={() => appendFormat('_')}>Kursywa</Button>
            <Button variant="contained" disableElevation disabled={!upsertNote || upsertNote.isLoading} onClick={save}>{editingId ? 'Zapisz' : 'Dodaj'}</Button>
            {editingId && <Button onClick={reset}>Anuluj</Button>}
          </Stack>
          <TextField multiline minRows={4} label="Treść" value={body} onChange={(event) => setBody(event.target.value)} fullWidth />
          {notes?.isLoading ? <Alert severity="info">Ładowanie notatek...</Alert> : items.length > 0 ? (
            <Stack spacing={1}>
              {items.map((note: NoteDto) => (
                <Card key={note.id} variant="outlined">
                  <CardContent>
                    <Stack direction="row" justifyContent="space-between" spacing={2}>
                      <Box>
                        <Typography variant="subtitle2" fontWeight={600}>{note.title}</Typography>
                        <Typography variant="caption" color="text.secondary">Aktualizacja: {formatDateISO(note.updatedAt)}</Typography>
                      </Box>
                      <Stack direction="row" spacing={0.5}>
                        <TableActionButton label="Edytuj" icon={<EditOutlinedIcon fontSize="small" />} onClick={() => edit(note)} />
                        <TableActionButton label="Usuń" icon={<DeleteOutlineIcon fontSize="small" />} color="error" onClick={() => deleteNote.mutate({ id: note.id })} />
                      </Stack>
                    </Stack>
                    <Typography component="pre" sx={{ mt: 1, mb: 0, fontFamily: 'inherit', whiteSpace: 'pre-wrap' }}>{note.body}</Typography>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          ) : <Alert severity="info">Brak notatek.</Alert>}
        </Stack>
      </CardContent>
    </Card>
  );
}

/** Terminy podatkowe osoby prywatnej (zeznanie roczne, PIT-8C, IKE/IKZE, OKI) — na górze Planera. */
export function TaxDeadlinesCard({ accounts, today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }) }: { accounts: AccountDto[]; today?: string }): JSX.Element {
  const active = accounts.filter((a) => a.isActive !== false);
  // Zamknięte konto nie przyjmie już wpłat, ale PIT-8C i OKI za rok zamknięcia nadal obowiązują.
  const lastClosed = (match: (a: AccountDto) => boolean) => accounts.filter((a) => a.isActive === false && match(a)).flatMap((a) => a.closedOn ? [a.closedOn] : []).sort().at(-1);
  const isBroker = (a: AccountDto) => a.type === 'INVESTMENT' && (a.taxTreatment ?? 'STANDARD') === 'STANDARD';
  const has = {
    okiClosedOn: lastClosed((a) => a.taxTreatment === 'OKI'), brokerClosedOn: lastClosed(isBroker),
    ike: active.some((a) => a.taxTreatment === 'IKE'), ikze: active.some((a) => a.taxTreatment === 'IKZE'), oki: active.some((a) => a.taxTreatment === 'OKI'),
    broker: active.some(isBroker)
  };
  const list = taxDeadlines(today, has);
  const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('pl-PL');
  const days = (n: number) => n === 0 ? 'dziś ostatni dzień' : n === 1 ? '1 dzień' : `${n} dni`;
  const left = (n: number) => n === 0 ? 'dziś ostatni dzień' : `zostało ${days(n)}`;
  const when = (d: TaxDeadline) => d.state === 'OPEN' ? `trwa — do ${fmt(d.to)} (${left(d.daysLeft)})`
    : d.from ? `${fmt(d.from)} – ${fmt(d.to)}${d.state === 'SOON' ? ` · za ${days(d.daysLeft)}` : ''}` : `do ${fmt(d.to)}${d.state === 'SOON' ? ` · ${left(d.daysLeft)}` : ''}`;
  return <Card variant="outlined" data-tax-deadlines>
    <CardHeader title="Terminy podatkowe" subheader="Najbliższe terminy dla Twoich kont. Gdy termin wypada w weekend lub święto, przesuwa się na najbliższy dzień roboczy." titleTypographyProps={{ fontWeight: 700 }} />
    <CardContent sx={{ pt: 0 }}>
      {/* Bez `spacing`: odstęp nad wierszem przesuwałby tekst w dół względem linii. */}
      <Stack>
        {list.map((d) => <Box key={d.id} data-deadline={d.id} data-state={d.state} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(220px, 0.9fr) minmax(200px, 0.8fr) minmax(0, 1.6fr)' }, gap: { xs: 0.25, md: 2 }, alignItems: 'center', py: 1.25, borderBottom: 1, borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}>
          <Stack direction="row" spacing={1} alignItems="center"><Chip size="small" color={d.state === 'OPEN' ? 'warning' : d.state === 'SOON' ? 'info' : 'default'} variant={d.state === 'LATER' ? 'outlined' : 'filled'} label={d.state === 'OPEN' ? 'teraz' : d.state === 'SOON' ? 'wkrótce' : 'później'} sx={{ flexShrink: 0, minWidth: 76 }} /><Typography variant="body2" fontWeight={650} sx={{ lineHeight: 1.35 }}>{d.title}</Typography></Stack>
          <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>{when(d)}</Typography>
          <Typography variant="caption" color="text.secondary">{d.detail}</Typography>
        </Box>)}
      </Stack>
    </CardContent>
  </Card>;
}
