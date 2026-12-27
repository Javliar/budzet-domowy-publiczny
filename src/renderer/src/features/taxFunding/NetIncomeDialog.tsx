// Wynagrodzenie z wpływów na konto: wybierasz przelewy od pracodawcy, a z kwot netto odtwarzamy brutto, składki
// i zaliczki każdego miesiąca (odwrotność prognozy z pensji). Zapis jak prognoza z miesięcy — można ją potem poprawić.
import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import type { AnnualTaxInput } from '@shared/taxPlanning';
import { forecastFromSalary, grossFromNet } from '@shared/salaryForecast';
import { hasTaxRules } from '@shared/taxYears';
import { planningMoney } from './TaxCalculatorPanel';
import { MONTH_NAMES } from './SalaryForecastDialog';

type Contract = 'EMPLOYMENT' | 'MANDATE';
type MandateSocial = 'PENSION' | 'PENSION_SICK' | 'HEALTH_ONLY' | 'NONE';

export function NetIncomeDialog({ year, person, stored, accounts, onClose, onSaved }: { year: number; person: any; stored: AnnualTaxInput; accounts: any[]; onClose: () => void; onSaved: () => Promise<void> }): JSX.Element {
  const bank = accounts.filter((a) => a.isActive && !['INVESTMENT', 'BOND'].includes(a.type));
  const [accountId, setAccountId] = useState<string>(bank[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [employer, setEmployer] = useState('');
  const [contract, setContract] = useState<Contract>('EMPLOYMENT');
  const [mandateSocial, setMandateSocial] = useState<MandateSocial>('PENSION');
  const [pit2, setPit2] = useState(true);
  const [fillRest, setFillRest] = useState(true);
  const [error, setError] = useState('');
  const rows = trpc.taxFunding.bankIncomeCandidates.useQuery({ year, accountIds: accountId ? [accountId] : [], search: query, page: 0, size: 100 }, { enabled: !!accountId && query.length > 0, refetchOnWindowFocus: false });
  const save = trpc.taxFunding.saveSalaryForecast.useMutation();
  const items = rows.data?.items ?? [];
  const chosen = items.filter((r) => picked[r.id] ?? true);

  const plan = useMemo(() => {
    if (!chosen.length || !hasTaxRules(year)) return null;
    const net: Array<bigint> = Array(12).fill(0n);
    for (const r of chosen) { const m = Number(r.operationDate.slice(5, 7)) - 1; net[m] = (net[m] ?? 0n) + BigInt(r.amountMinor); }
    const last = net.reduce((idx, v, i) => (v > 0n ? i : idx), -1);
    const months = net.map((v, i) => (v > 0n ? String(v) : fillRest && last >= 0 && i > last ? String(net[last]) : null));
    try {
      const options = { year, pit2, elevatedCosts: false, birthDate: person?.birthDate ?? null, youthMode: stored.youthMode === 'DISABLED' ? 'DISABLED' as const : 'AUTO' as const, contract, mandateSocial };
      const gross = grossFromNet({ ...options, monthlyNetMinor: months });
      const result = forecastFromSalary({ ...options, monthlyGrossMinor: gross, bonuses: [] });
      return { months, gross, result, estimatedFrom: last + 1, error: '' };
    } catch (e) { return { months, gross: [], result: null, estimatedFrom: 0, error: e instanceof Error ? e.message : 'Nie udało się policzyć.' }; }
  }, [chosen, fillRest, pit2, contract, mandateSocial, person?.birthDate, stored.youthMode, year]);

  const submit = async () => {
    setError('');
    if (!employer.trim()) { setError('Podaj nazwę pracodawcy lub zleceniodawcy.'); return; }
    if (!plan?.result) { setError(plan?.error || 'Wybierz przelewy z wynagrodzeniem.'); return; }
    try {
      await save.mutateAsync({ year, personId: person.id, employer: employer.trim(), monthlyGrossMinor: plan.gross, bonusMinor: Array(12).fill(null), pit2, elevatedCosts: false, ppkEmployerBps: 0, ppkEmployeeBps: 0, contract, mandateSocial });
      await onSaved(); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się zapisać.'); }
  };

  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="md"><DialogTitle>Wynagrodzenie z wpływów na konto — {person?.name}</DialogTitle><DialogContent><Stack spacing={2} pt={1} data-net-income>
    <Typography variant="body2" color="text.secondary">Wybierz konto i wpisz nazwę pracodawcy, jak w tytule przelewu. Z kwot netto odtworzymy brutto, składki i zaliczki każdego miesiąca. To szacunek — po otrzymaniu PIT-11 zamień go na kwoty z dokumentu.</Typography>
    {!bank.length && <Alert severity="info">Brak kont bankowych w aplikacji. Dodaj konto i zaimportuj wyciąg albo wpisz pensje brutto z miesięcy.</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' }, gap: 1.5 }}>
      <TextField select size="small" label="Konto" value={accountId} onChange={(e) => setAccountId(e.target.value)}>{bank.map((a) => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}</TextField>
      <TextField size="small" label="Pracodawca w tytule przelewu" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setQuery(search.trim()); if (!employer) setEmployer(search.trim()); } }} />
      <Button variant="outlined" disabled={!search.trim() || !accountId} onClick={() => { setQuery(search.trim()); if (!employer) setEmployer(search.trim()); }}>Szukaj przelewów</Button>
    </Box>
    {rows.isFetching && <CircularProgress size={20} />}
    {query && !rows.isFetching && !items.length && <Typography variant="body2">Nie znaleziono wpływów pasujących do „{query}” w {year} r.</Typography>}
    {!!items.length && <Box sx={{ maxHeight: 220, overflowY: 'auto', border: 1, borderColor: 'divider', borderRadius: 2 }}><Table size="small" stickyHeader>
      <TableHead><TableRow><TableCell padding="checkbox" /><TableCell>Data</TableCell><TableCell>Od / tytuł</TableCell><TableCell align="right">Netto</TableCell></TableRow></TableHead>
      <TableBody>{items.map((r) => <TableRow key={r.id}><TableCell padding="checkbox"><Checkbox size="small" checked={picked[r.id] ?? true} onChange={(e) => setPicked({ ...picked, [r.id]: e.target.checked })} inputProps={{ 'aria-label': `Uwzględnij przelew z ${r.operationDate}` }} /></TableCell><TableCell>{r.operationDate}</TableCell><TableCell sx={{ maxWidth: 360, whiteSpace: 'normal' }}>{r.counterpartyName || ''} {r.transactionTitle || r.description || ''}</TableCell><TableCell align="right">{planningMoney(r.amountMinor)}</TableCell></TableRow>)}</TableBody>
    </Table></Box>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 1.5 }}>
      <TextField size="small" label="Nazwa pracodawcy" value={employer} onChange={(e) => setEmployer(e.target.value)} />
      <TextField select size="small" label="Rodzaj umowy" value={contract} onChange={(e) => setContract(e.target.value as Contract)}><MenuItem value="EMPLOYMENT">Umowa o pracę</MenuItem><MenuItem value="MANDATE">Umowa zlecenia</MenuItem></TextField>
      {contract === 'MANDATE' && <TextField select size="small" label="Składki od zlecenia" value={mandateSocial} onChange={(e) => setMandateSocial(e.target.value as MandateSocial)}><MenuItem value="PENSION">Emerytalna i rentowa + zdrowotna</MenuItem><MenuItem value="PENSION_SICK">Z chorobową + zdrowotna</MenuItem><MenuItem value="HEALTH_ONLY">Tylko zdrowotna</MenuItem><MenuItem value="NONE">Bez składek (student do 26 lat)</MenuItem></TextField>}
    </Box>
    <Stack><FormControlLabel control={<Checkbox checked={pit2} onChange={(e) => setPit2(e.target.checked)} />} label="Złożyłem PIT-2 (zaliczka mniejsza o 300 zł)" /><FormControlLabel control={<Checkbox checked={fillRest} onChange={(e) => setFillRest(e.target.checked)} />} label="Do końca roku przyjmij takie wypłaty jak ostatnia (prognoza)" /></Stack>
    {plan?.error && <Alert severity="error">{plan.error}</Alert>}
    {plan?.result && <Box sx={{ overflowX: 'auto' }}><Table size="small">
      <TableHead><TableRow><TableCell>Miesiąc</TableCell><TableCell align="right">Netto</TableCell><TableCell align="right">Brutto (odtworzone)</TableCell><TableCell align="right">Zaliczka</TableCell></TableRow></TableHead>
      <TableBody>{plan.months.map((net, i) => net && <TableRow key={i}><TableCell>{MONTH_NAMES[i]}{i >= plan.estimatedFrom ? ' (prognoza)' : ''}</TableCell><TableCell align="right">{planningMoney(net)}</TableCell><TableCell align="right">{planningMoney(plan.gross[i] ?? '0')}</TableCell><TableCell align="right">{planningMoney(plan.result!.monthly.find((m) => m.month === i + 1)?.advanceMinor ?? '0')}</TableCell></TableRow>)}</TableBody>
    </Table></Box>}
    {plan?.result && <Typography variant="body2">Rok: brutto <b>{planningMoney(plan.result.totals.revenueMinor)}</b>, zaliczki {planningMoney(plan.result.totals.advancesMinor)}{plan.result.totals.exemptMinor !== '0' ? `, zwolnione (ulga dla młodych) ${planningMoney(plan.result.totals.exemptMinor)}` : ''}.</Typography>}
    {error && <Alert severity="error">{error}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={save.isLoading || !plan?.result} onClick={() => void submit()}>{save.isLoading ? 'Zapisuję…' : 'Zapisz wynagrodzenie'}</Button></DialogActions></Dialog>;
}
