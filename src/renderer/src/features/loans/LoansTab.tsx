// Moduł „Kredyty”: lista kredytów, harmonogram rat, nadpłaty i inne zdarzenia, symulator nadpłaty.
// Harmonogram liczy wspólny silnik (src/shared/loanSchedule.ts) — tak samo w procesie głównym i tutaj (symulacje).
import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, MenuItem, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography, useTheme } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type { AccountDto } from '@shared/contracts';
import { overpaymentEffect, type OverpaymentMode } from '@shared/loanSchedule';
import { compareOverpaymentVariants, rateStress, requiredMonthlyOverpayment, type OverpaymentPlan } from '@shared/loanSimulator';
import { LOAN_KINDS, LOAN_KIND_LABELS, loanToScheduleInput, type LoanEventDto, type LoanKind, type LoanSummaryDto } from '@shared/loans';
import { trpc } from '../../trpc';
import { KpiCard, PageToolbar, ProgressRow, SectionCard, SectionTabs, SelectTile } from '../../ui/kit';
import { Chart } from '../../ui/Chart';
import { applyChartTheme, chartPaletteFor } from '../../ui/chartTheme';
import { bpsToText, minorToText, monthsLabel, parseAmountMinor, parseRateBps, pln, yearlySummary } from './loanForm';
import { fillHeightSx } from '../../ui/fillHeight';

type Section = 'SCHEDULE' | 'EVENTS' | 'SIMULATOR';
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const axisZl = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 0 })} tys.` : v.toLocaleString('pl-PL'));
const fmtDate = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('pl-PL') : '—');
const EVENT_LABELS: Record<LoanEventDto['type'], string> = { OVERPAYMENT: 'Nadpłata', RATE_CHANGE: 'Zmiana oprocentowania', PAYMENT_HOLIDAY: 'Wakacje kredytowe', BALANCE: 'Saldo z banku' };
const MODE_LABELS: Record<OverpaymentMode, string> = { REDUCE_TERM: 'skrócenie okresu', REDUCE_INSTALLMENT: 'niższa rata' };

export function LoansTab({ accounts }: { accounts: AccountDto[] }): JSX.Element {
  const loans = trpc.loans.list.useQuery(undefined, { staleTime: 30_000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('SCHEDULE');
  const [editing, setEditing] = useState<LoanSummaryDto | 'new' | null>(null);
  const list = loans.data ?? [];
  const selected = list.find((l) => l.id === selectedId) ?? list[0] ?? null;

  return <Stack spacing={2.5} sx={fillHeightSx} data-loans-tab>
    <PageToolbar title="Kredyty" actions={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing('new')}>Dodaj kredyt</Button>} />
    {loans.error && <Alert severity="error">{loans.error.message}</Alert>}
    {loans.isLoading ? <Alert severity="info">Wczytywanie kredytów…</Alert>
      : list.length === 0 ? <EmptyState onAdd={() => setEditing('new')} />
      : <>
        {list.length > 1 && <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 1.5 }}>
          {list.map((l) => <SelectTile key={l.id} selected={l.id === selected?.id} onClick={() => setSelectedId(l.id)} label={l.name}
            detail={`${pln(l.status.balanceMinor, l.currency)} do spłaty`} badge={l.status.next ? `rata ${fmtDate(l.status.next.date)}` : 'spłacony'} />)}
        </Box>}
        {selected && <LoanDetail key={selected.id} loan={selected} section={section} setSection={setSection} onEdit={() => setEditing(selected)} />}
      </>}
    {editing && <LoanDialog loan={editing === 'new' ? null : editing} accounts={accounts} onClose={() => setEditing(null)} onSaved={(id) => { setSelectedId(id); setEditing(null); }} />}
  </Stack>;
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return <SectionCard title="Dodaj pierwszy kredyt">
    <Stack spacing={1.5} alignItems="flex-start">
      <Typography variant="body2" color="text.secondary">
        Wpisz dane z umowy: kwotę, liczbę rat, oprocentowanie i datę pierwszej raty. Aplikacja policzy harmonogram, pokaże, ile zostało do spłaty i ile oszczędzasz na nadpłatach.
        Saldo i rata trafią też do Majątku (zobowiązania) i do wartości netto.
      </Typography>
      <Typography variant="body2" color="text.secondary">Kredyt już spłacasz? Wpisz dane z umowy, a potem w „Nadpłaty i zdarzenia” dodaj nadpłaty, zmiany oprocentowania albo saldo z banku.</Typography>
      <Button variant="contained" startIcon={<AddIcon />} onClick={onAdd}>Dodaj kredyt</Button>
    </Stack>
  </SectionCard>;
}

function LoanDetail({ loan, section, setSection, onEdit }: { loan: LoanSummaryDto; section: Section; setSection: (s: Section) => void; onEdit: () => void }) {
  const utils = trpc.useUtils();
  const remove = trpc.loans.remove.useMutation({ onSuccess: () => { void utils.loans.list.invalidate(); void utils.finance.invalidate(); } });
  const s = loan.status;
  const cur = loan.currency;
  return <Stack spacing={2.5} sx={fillHeightSx}>
    <SectionCard title={loan.name} subtitle={[LOAN_KIND_LABELS[loan.kind], loan.lender, `${pln(Number(loan.principalMinor), cur)} na ${monthsLabel(loan.termMonths)}`, loan.installmentType === 'ANNUITY' ? 'raty równe' : 'raty malejące'].filter(Boolean).join(' · ')}
      action={<Stack direction="row" gap={0.5}>
        <Button size="small" startIcon={<EditOutlinedIcon />} onClick={onEdit}>Edytuj</Button>
        <Button size="small" color="error" startIcon={<DeleteOutlineIcon />} disabled={remove.isLoading} onClick={() => { if (window.confirm(`Usunąć kredyt „${loan.name}” razem z nadpłatami i zdarzeniami? Zobowiązanie w Majątku zostanie ukryte.`)) remove.mutate({ id: loan.id }); }}>Usuń</Button>
      </Stack>}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 1.5 }}>
        <Box sx={{ gridColumn: { sm: 'span 2' } }}>
          <KpiCard hero label="Zostało do spłaty" value={pln(s.balanceMinor, cur)} caption={`${s.paidInstallments} rat spłaconych, ${s.remainingInstallments} przed tobą`} tone="primary" />
        </Box>
        <KpiCard label="Najbliższa rata" value={s.next ? pln(s.next.paymentMinor, cur) : '—'} caption={s.next ? `${fmtDate(s.next.date)} · odsetki ${pln(s.next.interestMinor, cur)}` : s.finished ? 'Kredyt spłacony' : 'Brak kolejnych rat'} />
        <KpiCard label="Oprocentowanie" value={s.currentRateBps === null ? '—' : `${bpsToText(s.currentRateBps)}%`} caption="w skali roku, teraz" />
        <KpiCard label="Koniec spłaty" value={fmtDate(loan.totals.endDate)} caption={loan.monthsSaved > 0 ? `o ${monthsLabel(loan.monthsSaved)} wcześniej dzięki nadpłatom` : 'według harmonogramu'} tone={loan.monthsSaved > 0 ? 'positive' : 'neutral'} />
        <KpiCard label="Odsetki łącznie" value={pln(loan.totals.interestMinor, cur)} caption={`zapłacone: ${pln(s.interestPaidMinor, cur)}`} />
        <KpiCard label="Oszczędność z nadpłat" value={pln(Math.max(0, loan.interestSavedMinor), cur)} caption={loan.totals.overpaidMinor > 0 ? `nadpłacono ${pln(loan.totals.overpaidMinor, cur)}${loan.totals.feesMinor ? `, prowizje ${pln(loan.totals.feesMinor, cur)}` : ''}` : 'brak nadpłat'} tone={loan.interestSavedMinor > 0 ? 'positive' : 'neutral'} />
      </Box>
      <Box sx={{ mt: 2 }}><ProgressRow label="Spłacony kapitał" value={s.principalPaidMinor} max={Number(loan.principalMinor)} valueLabel={`${s.progressPct.toLocaleString('pl-PL')}%`} tone="positive" /></Box>
      {loan.warnings.map((w) => <Alert key={w} severity="warning" sx={{ mt: 1.5 }}>{w}</Alert>)}
      {remove.error && <Alert severity="error" sx={{ mt: 1.5 }}>{remove.error.message}</Alert>}
    </SectionCard>
    <SectionTabs label="Sekcje kredytu" value={section} onChange={setSection} options={[{ value: 'SCHEDULE', label: 'Harmonogram' }, { value: 'EVENTS', label: `Nadpłaty i zdarzenia${loan.events.length ? ` (${loan.events.length})` : ''}` }, { value: 'SIMULATOR', label: 'Symulator nadpłaty' }]} />
    {section === 'SCHEDULE' && <ScheduleSection loan={loan} />}
    {section === 'EVENTS' && <EventsSection loan={loan} />}
    {section === 'SIMULATOR' && <SimulatorSection loan={loan} />}
  </Stack>;
}

function ScheduleSection({ loan }: { loan: LoanSummaryDto }) {
  const theme = useTheme();
  const data = trpc.loans.schedule.useQuery({ id: loan.id });
  const [year, setYear] = useState<number | null>(null);
  const rows = data.data?.schedule.rows ?? [];
  const years = useMemo(() => yearlySummary(rows), [rows]);
  const now = today();
  const activeYear = year ?? Number(now.slice(0, 4));
  const chart = useMemo(() => {
    const palette = chartPaletteFor(theme.palette.mode, theme.palette);
    return applyChartTheme({
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => pln(v * 100, loan.currency) },
      legend: { top: 0 },
      grid: { left: 70, right: 70, top: 36, bottom: 28 },
      xAxis: { type: 'category', data: years.map((y) => String(y.year)) },
      yAxis: [{ type: 'value', name: 'Rocznie', axisLabel: { formatter: axisZl } }, { type: 'value', name: 'Saldo', splitLine: { show: false }, axisLabel: { formatter: axisZl } }],
      series: [
        { name: 'Kapitał', type: 'bar', stack: 'r', data: years.map((y) => y.principalMinor / 100), itemStyle: { color: palette.seriesColors[0] } },
        { name: 'Odsetki', type: 'bar', stack: 'r', data: years.map((y) => y.interestMinor / 100), itemStyle: { color: palette.seriesColors[2] } },
        { name: 'Nadpłaty', type: 'bar', stack: 'r', data: years.map((y) => y.overpaymentMinor / 100), itemStyle: { color: palette.seriesColors[1] } },
        { name: 'Saldo na koniec roku', type: 'line', yAxisIndex: 1, smooth: true, symbol: 'none', data: years.map((y) => y.endBalanceMinor / 100), itemStyle: { color: palette.seriesColors[3] } }
      ]
    }, palette);
  }, [years, theme.palette, loan.currency]);
  if (data.error) return <Alert severity="error">{data.error.message}</Alert>;
  if (!data.data) return <Alert severity="info">Liczę harmonogram…</Alert>;
  const yearRows = rows.filter((r) => r.date.startsWith(String(activeYear)));
  const cur = loan.currency;
  const payments = data.data.payments;
  const paidByDate = new Map((payments?.matches ?? []).map((m) => [m.date, m]));
  const missing = new Set(payments?.missing ?? []);
  const pending = new Set(payments?.pending ?? []);
  return <Stack spacing={2.5} sx={fillHeightSx}>
    <SectionCard title="Kapitał, odsetki i saldo w kolejnych latach" subtitle={data.data.baseline.interestMinor !== loan.totals.interestMinor ? `Bez nadpłat odsetki wyniosłyby ${pln(data.data.baseline.interestMinor, cur)}, a spłata skończyłaby się ${fmtDate(data.data.baseline.endDate)}.` : 'Słupki: kapitał i odsetki zapłacone w danym roku. Linia: saldo na koniec roku.'}>
      <Chart option={chart} height={300} />
    </SectionCard>
    {payments === null ? <Alert severity="info">Wybierz w danych kredytu konto spłaty — aplikacja sprawdzi wtedy, które raty widać w zaimportowanych wyciągach.</Alert>
      : payments.currencyMismatch ? <Alert severity="info">Konto spłaty jest w {payments.currencyMismatch}, a kredyt w {loan.currency} — rat nie da się porównać kwotowo, więc ich nie sprawdzamy.</Alert>
      : payments.checked > 0 && <Alert severity={payments.missing.length ? 'warning' : 'success'} data-loan-payments>
        {payments.missing.length === 0 ? `Na koncie spłaty widać ${payments.matches.length} z ${payments.checked} dotychczasowych rat${payments.pending.length ? ` (${payments.pending.length} z ostatnich dni czeka na zaksięgowanie)` : ''}.`
          : `Na koncie spłaty widać ${payments.matches.length} z ${payments.checked} dotychczasowych rat. Brak obciążenia dla: ${payments.missing.slice(-6).map(fmtDate).join(', ')}${payments.missing.length > 6 ? ' i wcześniejszych' : ''}. Może to być brak importu wyciągu z tego okresu albo rata z innego konta.`}
      </Alert>}
    <SectionCard title="Raty" subtitle="Odsetki liczone jako 1/12 stopy rocznej od salda. Bank może liczyć dni rzeczywiste — różnice to zwykle kilka złotych." action={
      <TextField select size="small" label="Rok" value={years.some((y) => y.year === activeYear) ? activeYear : years[0]?.year ?? ''} onChange={(e) => setYear(Number(e.target.value))} sx={{ minWidth: 110 }}>
        {years.map((y) => <MenuItem key={y.year} value={y.year}>{y.year}</MenuItem>)}
      </TextField>}>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" data-loan-schedule>
          <TableHead><TableRow><TableCell>Nr</TableCell><TableCell>Data</TableCell><TableCell align="right">Rata</TableCell><TableCell align="right">Kapitał</TableCell><TableCell align="right">Odsetki</TableCell><TableCell align="right">Nadpłata</TableCell><TableCell align="right">Oproc.</TableCell><TableCell align="right">Saldo po racie</TableCell>{payments && <TableCell align="center">W banku</TableCell>}</TableRow></TableHead>
          <TableBody>
            {(yearRows.length ? yearRows : rows.filter((r) => r.date.startsWith(String(years[0]?.year)))).map((r) => <TableRow key={r.n} sx={{ opacity: r.date <= now ? 0.6 : 1, fontVariantNumeric: 'tabular-nums' }}>
              <TableCell>{r.n}</TableCell>
              <TableCell>{fmtDate(r.date)}{r.holiday && <Chip size="small" label="wakacje" sx={{ ml: 1 }} />}</TableCell>
              <TableCell align="right">{pln(r.paymentMinor, cur)}</TableCell>
              <TableCell align="right">{pln(r.principalMinor, cur)}</TableCell>
              <TableCell align="right">{pln(r.interestMinor, cur)}</TableCell>
              <TableCell align="right">{r.overpaymentMinor ? pln(r.overpaymentMinor, cur) : '—'}</TableCell>
              <TableCell align="right">{bpsToText(r.annualRateBps)}%</TableCell>
              <TableCell align="right">{pln(r.balanceMinor, cur)}</TableCell>
              {payments && <TableCell align="center">{(() => {
                const m = paidByDate.get(r.date);
                if (m) return <Tooltip title={`Obciążenie ${fmtDate(m.paidOn)}: ${pln(m.amountMinor, cur)}${m.differenceMinor ? ` (${m.differenceMinor > 0 ? '+' : ''}${pln(m.differenceMinor, cur)} względem harmonogramu)` : ''}`}><Chip size="small" color="success" variant="outlined" label="✓" /></Tooltip>;
                if (pending.has(r.date)) return <Tooltip title="Rata z ostatnich dni — bank mógł jej jeszcze nie zaksięgować albo wyciąg nie jest jeszcze zaimportowany."><Chip size="small" variant="outlined" label="czeka" /></Tooltip>;
                return missing.has(r.date) ? <Tooltip title="Nie znaleziono obciążenia o zbliżonej kwocie w ciągu 7 dni od daty raty."><Chip size="small" color="warning" variant="outlined" label="brak" /></Tooltip> : '';
              })()}</TableCell>}
            </TableRow>)}
          </TableBody>
        </Table>
      </Box>
    </SectionCard>
  </Stack>;
}

type EventDraft = { type: LoanEventDto['type']; date: string; amount: string; rate: string; mode: OverpaymentMode; repeatMonthly: boolean; untilDate: string; fee: string; note: string };
const emptyEvent = (): EventDraft => ({ type: 'OVERPAYMENT', date: today(), amount: '', rate: '', mode: 'REDUCE_TERM', repeatMonthly: false, untilDate: '', fee: '', note: '' });

function EventsSection({ loan }: { loan: LoanSummaryDto }) {
  const utils = trpc.useUtils();
  const refresh = () => { void utils.loans.invalidate(); void utils.finance.invalidate(); };
  const add = trpc.loans.addEvent.useMutation({ onSuccess: () => { refresh(); setDraft(emptyEvent()); } });
  const del = trpc.loans.deleteEvent.useMutation({ onSuccess: refresh });
  const [draft, setDraft] = useState<EventDraft>(emptyEvent);
  const amount = parseAmountMinor(draft.amount), rate = parseRateBps(draft.rate), fee = draft.fee.trim() ? parseRateBps(draft.fee) : 0;
  const missing = !draft.date ? 'Podaj datę.'
    : (draft.type === 'OVERPAYMENT' || draft.type === 'BALANCE') && amount === null ? 'Podaj kwotę.'
    : draft.type === 'OVERPAYMENT' && !amount ? 'Podaj kwotę nadpłaty.'
    : draft.type === 'RATE_CHANGE' && rate === null ? 'Podaj nowe oprocentowanie.'
    : fee === null ? 'Sprawdź prowizję.' : null;
  const submit = () => {
    if (missing) return;
    const base = { loanId: loan.id, date: draft.date, note: draft.note.trim() || null };
    if (draft.type === 'OVERPAYMENT') add.mutate({ ...base, type: 'OVERPAYMENT', amountMinor: String(amount), mode: draft.mode, repeatMonthly: draft.repeatMonthly, untilDate: draft.repeatMonthly && draft.untilDate ? draft.untilDate : null, feeBps: fee || null });
    else if (draft.type === 'RATE_CHANGE') add.mutate({ ...base, type: 'RATE_CHANGE', annualRateBps: rate! });
    else if (draft.type === 'BALANCE') add.mutate({ ...base, type: 'BALANCE', amountMinor: String(amount) });
    else add.mutate({ ...base, type: 'PAYMENT_HOLIDAY' });
  };
  const describe = (e: LoanEventDto) => {
    switch (e.type) {
      case 'OVERPAYMENT': return `${pln(Number(e.amountMinor), loan.currency)}${e.repeatMonthly ? ` co miesiąc${e.untilDate ? ` do ${fmtDate(e.untilDate)}` : ''}` : ''} · ${MODE_LABELS[e.mode ?? 'REDUCE_TERM']}${e.feeBps ? ` · prowizja ${bpsToText(e.feeBps)}%` : ''}`;
      case 'RATE_CHANGE': return `nowe oprocentowanie ${bpsToText(e.annualRateBps ?? 0)}%`;
      case 'BALANCE': return `saldo według banku ${pln(Number(e.amountMinor), loan.currency)}`;
      default: return 'rata przesunięta na koniec kredytu';
    }
  };
  return <Stack spacing={2.5} sx={fillHeightSx}>
    <SectionCard title="Dodaj zdarzenie" subtitle="Nadpłata zmniejsza saldo po racie z tego samego okresu. Zmiana oprocentowania działa od najbliższej raty. Saldo z banku nadpisuje wyliczenie, jeśli bank liczy inaczej.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1.5 }}>
        <TextField select size="small" label="Rodzaj" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as EventDraft['type'] })}>
          {Object.entries(EVENT_LABELS).map(([v, l]) => <MenuItem key={v} value={v}>{l}</MenuItem>)}
        </TextField>
        <TextField size="small" type="date" label={draft.type === 'OVERPAYMENT' && draft.repeatMonthly ? 'Od' : 'Data'} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} InputLabelProps={{ shrink: true }} />
        {(draft.type === 'OVERPAYMENT' || draft.type === 'BALANCE') && <TextField size="small" label={draft.type === 'BALANCE' ? 'Saldo (zł)' : 'Kwota (zł)'} value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} error={!!draft.amount && amount === null} />}
        {draft.type === 'RATE_CHANGE' && <TextField size="small" label="Nowe oprocentowanie (%)" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} error={!!draft.rate && rate === null} helperText="Marża + WIBOR/WIRON" />}
        {draft.type === 'OVERPAYMENT' && <TextField select size="small" label="Efekt" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as OverpaymentMode })}>
          <MenuItem value="REDUCE_TERM">Skrócenie okresu (ta sama rata)</MenuItem>
          <MenuItem value="REDUCE_INSTALLMENT">Niższa rata (ten sam okres)</MenuItem>
        </TextField>}
        {draft.type === 'OVERPAYMENT' && <FormControlLabel control={<Switch checked={draft.repeatMonthly} onChange={(e) => setDraft({ ...draft, repeatMonthly: e.target.checked })} />} label="Co miesiąc" />}
        {draft.type === 'OVERPAYMENT' && draft.repeatMonthly && <TextField size="small" type="date" label="Do (opcjonalnie)" value={draft.untilDate} onChange={(e) => setDraft({ ...draft, untilDate: e.target.value })} InputLabelProps={{ shrink: true }} />}
        {draft.type === 'OVERPAYMENT' && <TextField size="small" label="Prowizja banku (%)" value={draft.fee} onChange={(e) => setDraft({ ...draft, fee: e.target.value })} error={fee === null} helperText="Zwykle 0% po 3 latach" />}
        <TextField size="small" label="Notatka" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
      </Box>
      <Stack direction="row" alignItems="center" gap={1.5} sx={{ mt: 1.5 }}>
        <Button variant="contained" disabled={!!missing || add.isLoading} onClick={submit}>Dodaj</Button>
        {missing && <Typography variant="caption" color="text.secondary">{missing}</Typography>}
        {add.error && <Typography variant="caption" color="error.main">{add.error.message}</Typography>}
      </Stack>
    </SectionCard>
    <SectionCard title="Zapisane zdarzenia">
      {loan.events.length === 0 ? <Typography variant="body2" color="text.secondary">Brak nadpłat i zmian — harmonogram liczony z danych umowy.</Typography>
        : <Table size="small" data-loan-events>
          <TableHead><TableRow><TableCell>Data</TableCell><TableCell>Rodzaj</TableCell><TableCell>Szczegóły</TableCell><TableCell>Notatka</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>{loan.events.map((e) => <TableRow key={e.id}>
            <TableCell>{fmtDate(e.date)}</TableCell><TableCell>{EVENT_LABELS[e.type]}</TableCell><TableCell>{describe(e)}</TableCell><TableCell>{e.note ?? ''}</TableCell>
            <TableCell align="right"><Tooltip title="Usuń zdarzenie"><IconButton size="small" aria-label="Usuń zdarzenie" disabled={del.isLoading} onClick={() => del.mutate({ id: e.id })}><DeleteOutlineIcon fontSize="small" /></IconButton></Tooltip></TableCell>
          </TableRow>)}</TableBody>
        </Table>}
    </SectionCard>
  </Stack>;
}

/** `initial` — wartości startowe pól (testy). */
export function SimulatorSection({ loan, initial }: { loan: LoanSummaryDto; initial?: { oneOff?: string; oneOffDate?: string; monthly?: string; target?: string; fee?: string; feeFixed?: string } }) {
  const [oneOff, setOneOff] = useState(initial?.oneOff ?? '');
  const [oneOffDate, setOneOffDate] = useState(initial?.oneOffDate ?? today());
  const [monthly, setMonthly] = useState(initial?.monthly ?? '');
  const [monthlyFrom, setMonthlyFrom] = useState(today());
  const [monthlyUntil, setMonthlyUntil] = useState('');
  const [fee, setFee] = useState(initial?.fee ?? '');
  const [feeFixed, setFeeFixed] = useState(initial?.feeFixed ?? '');
  const [target, setTarget] = useState(initial?.target ?? '');
  const cur = loan.currency;
  const unit = cur === 'PLN' ? 'zł' : cur;
  const oneOffMinor = parseAmountMinor(oneOff) ?? 0, monthlyMinor = parseAmountMinor(monthly) ?? 0;
  const feeBps = fee ? parseRateBps(fee) : 0, feeFixedMinor = feeFixed ? parseAmountMinor(feeFixed) : 0;
  const input = useMemo(() => loanToScheduleInput(loan), [loan]);
  const plan: OverpaymentPlan = { oneOffMinor, oneOffDate: oneOffDate || today(), monthlyMinor, monthlyFrom: monthlyFrom || today(), monthlyUntil: monthlyUntil || null, feeBps: feeBps ?? 0, feeFixedMinor: feeFixedMinor ?? 0 };
  const comparison = useMemo(() => compareOverpaymentVariants(input, plan, today()), [input, oneOffMinor, plan.oneOffDate, monthlyMinor, plan.monthlyFrom, plan.monthlyUntil, plan.feeBps, plan.feeFixedMinor]);
  const goal = useMemo(() => /^\d{4}-\d{2}$/.test(target) ? requiredMonthlyOverpayment(input, { ...plan, monthlyMinor: 0 }, target) : undefined, [input, target, oneOffMinor, plan.oneOffDate, plan.monthlyFrom]);
  const stress = useMemo(() => rateStress(input, today()), [input]);
  const rate = loan.status.currentRateBps ?? loan.annualRateBps;
  const untilError = !!monthlyUntil && monthlyUntil < plan.monthlyFrom;
  const signed = (minor: number) => `${minor > 0 ? '+' : ''}${pln(minor, cur)}`;
  const variantRows = comparison ? [{ label: 'Obecny plan', v: comparison.current }, { label: 'Krótszy okres', v: comparison.variants[0]! }, { label: 'Niższa rata', v: comparison.variants[1]! }] : [];
  const best = comparison ? [...comparison.variants].sort((a, b) => b.savedNetMinor - a.savedNetMinor)[0] : null;
  return <Stack spacing={2.5} sx={fillHeightSx}>
    <SectionCard title="Co, jeśli nadpłacę?" subtitle="Symulacja nie zapisuje niczego. Porównuje obecny plan (z zapisanymi nadpłatami) z dodatkową nadpłatą — od razu w obu wariantach rozliczenia.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1.5 }}>
        <TextField size="small" label={`Jednorazowo (${unit})`} value={oneOff} onChange={(e) => setOneOff(e.target.value)} error={!!oneOff && parseAmountMinor(oneOff) === null} />
        <TextField size="small" type="date" label="Kiedy" value={oneOffDate} onChange={(e) => setOneOffDate(e.target.value)} InputLabelProps={{ shrink: true }} />
        <TextField size="small" label="Prowizja banku (%)" value={fee} onChange={(e) => setFee(e.target.value)} error={feeBps === null} helperText="od każdej nadpłaty" />
        <TextField size="small" label={`Opłata stała (${unit})`} value={feeFixed} onChange={(e) => setFeeFixed(e.target.value)} error={feeFixedMinor === null} helperText="za każdą nadpłatę" />
        <TextField size="small" label={`Co miesiąc (${unit})`} value={monthly} onChange={(e) => setMonthly(e.target.value)} error={!!monthly && parseAmountMinor(monthly) === null} />
        <TextField size="small" type="date" label="Co miesiąc od" value={monthlyFrom} onChange={(e) => setMonthlyFrom(e.target.value)} InputLabelProps={{ shrink: true }} />
        <TextField size="small" type="date" label="Co miesiąc do (opcjonalnie)" value={monthlyUntil} onChange={(e) => setMonthlyUntil(e.target.value)} InputLabelProps={{ shrink: true }} error={untilError} helperText={untilError ? 'Koniec przed startem.' : 'puste = do spłaty'} />
      </Box>
      {comparison && <Box sx={{ mt: 2, overflowX: 'auto' }} data-loan-variants>
        <Table size="small">
          <TableHead><TableRow>
            <TableCell>Wariant</TableCell><TableCell>Koniec spłaty</TableCell><TableCell align="right">Odsetki</TableCell><TableCell align="right">Opłaty za nadpłaty</TableCell><TableCell align="right">Oszczędność netto</TableCell><TableCell align="right">Rata po nadpłacie</TableCell>
          </TableRow></TableHead>
          <TableBody>{variantRows.map(({ label, v }) => <TableRow key={label} selected={v === best && v.savedNetMinor > 0}>
            <TableCell sx={{ fontWeight: v.mode ? 600 : 400 }}>{label}</TableCell>
            <TableCell>{fmtDate(v.endDate)}{v.monthsSaved > 0 && <Typography component="span" variant="caption" color="success.main"> · {monthsLabel(v.monthsSaved)} wcześniej</Typography>}</TableCell>
            <TableCell align="right">{pln(v.interestMinor, cur)}</TableCell>
            <TableCell align="right">{v.mode ? pln(v.extraFeesMinor, cur) : '—'}</TableCell>
            <TableCell align="right" sx={{ color: v.mode ? (v.savedNetMinor > 0 ? 'success.main' : 'error.main') : undefined, fontWeight: v.mode ? 600 : 400 }}>{v.mode ? pln(v.savedNetMinor, cur) : '—'}</TableCell>
            <TableCell align="right">{v.paymentAfterMinor === null ? '—' : pln(v.paymentAfterMinor, cur)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Oszczędność netto = mniej odsetek niż w obecnym planie minus opłaty za dodatkowe nadpłaty. Krótszy okres zwykle oszczędza więcej, niższa rata daje większy luz w budżecie co miesiąc.</Typography>
      </Box>}
    </SectionCard>
    <SectionCard title="Ile nadpłacać, żeby spłacić wcześniej?" subtitle={`Według obecnego planu kredyt skończy się ${fmtDate(loan.totals.endDate)}. Podaj miesiąc, w którym chcesz zapłacić ostatnią ratę.`}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
        <TextField size="small" type="month" label="Spłacić do" value={target} onChange={(e) => setTarget(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ minWidth: 180 }} />
        {goal === null && <Typography variant="body2" color="error.main">Tego terminu nie da się osiągnąć nadpłatami od {fmtDate(plan.monthlyFrom)}.</Typography>}
        {goal && goal.amountMinor === 0 && <Typography variant="body2">Obecny plan{oneOffMinor > 0 ? ' z jednorazową nadpłatą' : ''} wystarcza — nie trzeba nadpłacać co miesiąc.</Typography>}
        {goal && goal.amountMinor > 0 && <Box data-loan-goal>
          <Typography variant="body2">Nadpłacaj <b>{pln(goal.amountMinor, cur)}</b> co miesiąc od {fmtDate(plan.monthlyFrom)} (ze skróceniem okresu).</Typography>
          <Typography variant="caption" color="text.secondary">Ostatnia rata: {fmtDate(goal.endDate)} · mniej odsetek o {pln(Math.max(0, goal.interestSavedMinor), cur)}{oneOffMinor > 0 ? ' · z jednorazową nadpłatą z góry' : ''} · bez prowizji banku</Typography>
        </Box>}
      </Stack>
    </SectionCard>
    {stress && <SectionCard title="Rata przy innym oprocentowaniu" subtitle={`Najbliższa rata przy oprocentowaniu niższym lub wyższym niż obecne ${bpsToText(stress.find((r) => r.deltaBps === 0)?.rateBps ?? rate)}%. Zmiana działa od najbliższej raty do kolejnej zapisanej zmiany oprocentowania.`}>
      <Box sx={{ overflowX: 'auto' }} data-loan-rate-stress>
        <Table size="small">
          <TableHead><TableRow>
            <TableCell>Zmiana</TableCell><TableCell align="right">Oprocentowanie</TableCell><TableCell align="right">Rata</TableCell><TableCell align="right">Różnica miesięcznie</TableCell><TableCell align="right">Różnica rocznie</TableCell><TableCell align="right">Odsetki do końca</TableCell>
          </TableRow></TableHead>
          <TableBody>{stress.map((r) => <TableRow key={r.rateBps} selected={r.deltaBps === 0}>
            <TableCell>{r.deltaBps === 0 ? 'Obecne' : `${r.deltaBps > 0 ? '+' : '−'}${bpsToText(Math.abs(r.deltaBps))} pp`}</TableCell>
            <TableCell align="right">{bpsToText(r.rateBps)}%</TableCell>
            <TableCell align="right" sx={{ fontWeight: 600 }}>{pln(r.paymentMinor, cur)}</TableCell>
            <TableCell align="right" sx={{ color: r.monthlyChangeMinor > 0 ? 'error.main' : r.monthlyChangeMinor < 0 ? 'success.main' : undefined }}>{r.deltaBps === 0 ? '—' : signed(r.monthlyChangeMinor)}</TableCell>
            <TableCell align="right">{r.deltaBps === 0 ? '—' : signed(r.yearlyChangeMinor)}</TableCell>
            <TableCell align="right">{pln(r.interestMinor, cur)}{r.deltaBps !== 0 && <Typography component="span" variant="caption" color="text.secondary"> ({signed(r.interestChangeMinor)})</Typography>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Przy oprocentowaniu zmiennym bank zwykle zmienia je co 3 lub 6 miesięcy, razem z WIBOR/WIRON. Wyliczenie nie uwzględnia ubezpieczeń ani innych opłat.</Typography>
      </Box>
    </SectionCard>}
    <SectionCard title="Nadpłacać czy inwestować?">
      <Stack spacing={1}>
        <Typography variant="body2">Nadpłata to „zysk” równy oprocentowaniu kredytu: teraz <b>{bpsToText(rate)}%</b> rocznie, bez ryzyka i bez podatku.</Typography>
        <Typography variant="body2">Na zwykłym rachunku maklerskim inwestycja musiałaby zarabiać ponad <b>{bpsToText(Math.round(rate / 0.81))}%</b> rocznie przed 19% podatkiem Belki, żeby wyjść lepiej.
          Na IKE, IKZE albo OKI (od 2027) podatku od zysku nie ma, więc wystarczy ponad {bpsToText(rate)}% — kosztem ryzyka.</Typography>
        <Typography variant="caption" color="text.secondary">To porównanie orientacyjne, nie rekomendacja. Pamiętaj o poduszce finansowej przed nadpłatą i o prowizji banku za wcześniejszą spłatę (przy oprocentowaniu zmiennym bank może ją pobierać tylko przez pierwsze 3 lata).</Typography>
      </Stack>
    </SectionCard>
  </Stack>;
}

type LoanDraft = { name: string; lender: string; kind: LoanKind; principal: string; startDate: string; firstPaymentDate: string; termMonths: string; rate: string; installmentType: 'ANNUITY' | 'DECREASING'; paymentAccountId: string; liabilityId: string; note: string };

function LoanDialog({ loan, accounts, onClose, onSaved }: { loan: LoanSummaryDto | null; accounts: AccountDto[]; onClose: () => void; onSaved: (id: string) => void }) {
  const utils = trpc.useUtils();
  const liabilities = trpc.finance.listLiabilities.useQuery(undefined, { enabled: !loan });
  const linked = new Set((utils.loans.list.getData() ?? []).map((l) => l.liabilityId).filter(Boolean));
  const free = (liabilities.data ?? []).filter((l) => !linked.has(l.id) && (l.type === 'MORTGAGE' || l.type === 'LOAN' || l.type === 'OTHER'));
  const save = trpc.loans.save.useMutation({ onSuccess: (r) => { void utils.loans.invalidate(); void utils.finance.invalidate(); onSaved(r.id); } });
  const [d, setD] = useState<LoanDraft>(() => loan ? {
    name: loan.name, lender: loan.lender ?? '', kind: loan.kind, principal: minorToText(Number(loan.principalMinor)), startDate: loan.startDate ?? '', firstPaymentDate: loan.firstPaymentDate,
    termMonths: String(loan.termMonths), rate: bpsToText(loan.annualRateBps), installmentType: loan.installmentType, paymentAccountId: loan.paymentAccountId ?? '', liabilityId: loan.liabilityId ?? '', note: loan.note ?? ''
  } : { name: '', lender: '', kind: 'MORTGAGE', principal: '', startDate: '', firstPaymentDate: '', termMonths: '360', rate: '', installmentType: 'ANNUITY', paymentAccountId: '', liabilityId: '', note: '' });
  const set = (patch: Partial<LoanDraft>) => setD((x) => ({ ...x, ...patch }));
  // Wybór istniejącego zobowiązania podpowiada nazwę, saldo i oprocentowanie.
  useEffect(() => {
    const l = free.find((x) => x.id === d.liabilityId);
    if (l && !d.name) set({ name: l.name, kind: l.type === 'MORTGAGE' ? 'MORTGAGE' : 'CASH', rate: l.interestRateBps ? bpsToText(l.interestRateBps) : d.rate });
  }, [d.liabilityId]);
  const principal = parseAmountMinor(d.principal), rate = parseRateBps(d.rate), term = Number.parseInt(d.termMonths, 10);
  const missing = !d.name.trim() ? 'Podaj nazwę.' : !principal ? 'Podaj kwotę kredytu.' : !d.firstPaymentDate ? 'Podaj datę pierwszej raty.' : !(term > 0 && term <= 600) ? 'Podaj liczbę rat (1–600).' : rate === null ? 'Podaj oprocentowanie.' : null;
  const preview = !missing ? overpaymentEffect({ principalMinor: principal!, firstPaymentDate: d.firstPaymentDate, termMonths: term, annualRateBps: rate!, installmentType: d.installmentType, events: [] }).withOverpayments : null;
  return <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-loan-dialog>
    <DialogTitle>{loan ? 'Edytuj kredyt' : 'Nowy kredyt'}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 0.5 }}>
        {!loan && free.length > 0 && <TextField select size="small" label="Powiąż z zobowiązaniem z Majątku (opcjonalnie)" value={d.liabilityId} onChange={(e) => set({ liabilityId: e.target.value })}
          helperText="Wybrane zobowiązanie będzie aktualizowane z harmonogramu zamiast tworzenia nowego.">
          <MenuItem value="">Utwórz nowe zobowiązanie</MenuItem>
          {free.map((l) => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}
        </TextField>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField size="small" label="Nazwa" value={d.name} onChange={(e) => set({ name: e.target.value })} autoFocus placeholder="np. Hipoteka — mieszkanie" />
          <TextField size="small" label="Bank" value={d.lender} onChange={(e) => set({ lender: e.target.value })} />
          <TextField select size="small" label="Rodzaj" value={d.kind} onChange={(e) => set({ kind: e.target.value as LoanKind })}>
            {LOAN_KINDS.map((k) => <MenuItem key={k} value={k}>{LOAN_KIND_LABELS[k]}</MenuItem>)}
          </TextField>
          <TextField size="small" label="Kwota kredytu (zł)" value={d.principal} onChange={(e) => set({ principal: e.target.value })} error={!!d.principal && !principal} helperText="Kapitał z umowy (bez odsetek)" />
          <TextField size="small" type="date" label="Wypłata kredytu" value={d.startDate} onChange={(e) => set({ startDate: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" type="date" label="Pierwsza rata" value={d.firstPaymentDate} onChange={(e) => set({ firstPaymentDate: e.target.value })} InputLabelProps={{ shrink: true }} />
          <TextField size="small" label="Liczba rat (miesięcy)" value={d.termMonths} onChange={(e) => set({ termMonths: e.target.value.replace(/\D/g, '') })} helperText={term > 0 ? monthsLabel(term) : ' '} />
          <TextField size="small" label="Oprocentowanie (% rocznie)" value={d.rate} onChange={(e) => set({ rate: e.target.value })} error={!!d.rate && rate === null} helperText="Marża + WIBOR/WIRON albo stała stopa" />
          <TextField select size="small" label="Raty" value={d.installmentType} onChange={(e) => set({ installmentType: e.target.value as LoanDraft['installmentType'] })}>
            <MenuItem value="ANNUITY">Równe (annuitetowe)</MenuItem>
            <MenuItem value="DECREASING">Malejące</MenuItem>
          </TextField>
          <TextField select size="small" label="Spłacany z konta" value={d.paymentAccountId} onChange={(e) => set({ paymentAccountId: e.target.value })}>
            <MenuItem value="">—</MenuItem>
            {accounts.map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}
          </TextField>
        </Box>
        <TextField size="small" label="Notatka" value={d.note} onChange={(e) => set({ note: e.target.value })} multiline minRows={1} />
        {preview && preview.rows[0] && <Alert severity="info" icon={false}>
          Pierwsza rata: <b>{pln(preview.rows[0].paymentMinor)}</b> · odsetki łącznie: <b>{pln(preview.totals.interestMinor)}</b> · koniec: <b>{fmtDate(preview.totals.endDate)}</b>
        </Alert>}
        {save.error && <Alert severity="error">{save.error.message}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      {missing && <Typography variant="caption" color="warning.main" sx={{ mr: 'auto', pl: 1 }}>{missing}</Typography>}
      <Button onClick={onClose}>Anuluj</Button>
      <Button variant="contained" disabled={!!missing || save.isLoading} onClick={() => save.mutate({
        id: loan?.id, name: d.name.trim(), lender: d.lender.trim() || null, kind: d.kind, principalMinor: String(principal), currency: loan?.currency ?? 'PLN',
        startDate: d.startDate || null, firstPaymentDate: d.firstPaymentDate, termMonths: term, annualRateBps: rate!, installmentType: d.installmentType,
        paymentAccountId: d.paymentAccountId || null, liabilityId: loan ? undefined : d.liabilityId || null, note: d.note.trim() || null
      })}>Zapisz</Button>
    </DialogActions>
  </Dialog>;
}
