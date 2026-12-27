// Prognoza PIT z pensji — miesiąc po miesiącu (pensja brutto + premia w każdym miesiącu). Liczy to, co pracodawca
// pokaże w PIT-11, i zapisuje jako prognozę z zapamiętanymi miesiącami, żeby można ją było później poprawić.
import { useMemo, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, Dialog, MenuItem, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import type { AnnualTaxInput } from '@shared/taxPlanning';
import { taxRuleYearsText } from '@shared/taxYears';
import { forecastFromSalary, salaryForecastRules, type StoredSalaryForecast } from '@shared/salaryForecast';
import { inputMoney, parsePlanningMoney, planningMoney } from './TaxCalculatorPanel';

export const SALARY_FORECAST_NOTE_PREFIX = 'Prognoza z pensji';
export const MONTH_NAMES = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

/** Procent wpłaty na PPK (np. „1,5”) → punkty bazowe; puste lub błędne = 0. */
export const ppkBps = (value: string | null) => { if (value === null) return 0; const n = Number(value.trim().replace(',', '.')); return Number.isFinite(n) && n >= 0 && n <= 4 ? Math.round(n * 100) : 0; };
const toMinor = (v: string): string | null => { if (!v.trim()) return null; return parsePlanningMoney(v); };
const fromMinor = (v: string | null | undefined) => (v ? inputMoney(v) : '');
const bpsText = (bps: number) => String(bps / 100).replace('.', ',');

export function SalaryForecastDialog({ year, person, stored, existing, replaceIncomeIds, defaultEmployer, onClose, onSaved }: { year: number; person: any; stored: AnnualTaxInput; existing?: StoredSalaryForecast | null; replaceIncomeIds?: string[]; defaultEmployer?: string; onClose: () => void; onSaved: () => Promise<void> }): JSX.Element {
  const [employer, setEmployer] = useState(existing?.employer ?? defaultEmployer ?? '');
  const [salary, setSalary] = useState<string[]>(() => existing ? existing.monthlyGrossMinor.map(fromMinor) : Array(12).fill(''));
  const [bonus, setBonus] = useState<string[]>(() => existing ? existing.bonusMinor.map(fromMinor) : Array(12).fill(''));
  const [fill, setFill] = useState('');
  const [fillFrom, setFillFrom] = useState(1);
  const [pit2, setPit2] = useState(existing?.pit2 ?? true);
  const [elevated, setElevated] = useState(existing?.elevatedCosts ?? false);
  const [ppk, setPpk] = useState<string | null>(existing && existing.ppkEmployerBps > 0 ? bpsText(existing.ppkEmployerBps) : null);
  const [ppkOwn, setPpkOwn] = useState(existing && existing.ppkEmployeeBps > 0 ? bpsText(existing.ppkEmployeeBps) : '2');
  const [contract, setContract] = useState<'EMPLOYMENT' | 'MANDATE'>(existing?.contract ?? 'EMPLOYMENT');
  const [mandateSocial, setMandateSocial] = useState<'PENSION' | 'PENSION_SICK' | 'HEALTH_ONLY' | 'NONE'>(existing?.mandateSocial ?? 'PENSION');
  const mandate = contract === 'MANDATE';
  const [error, setError] = useState('');
  const save = trpc.taxFunding.saveSalaryForecast.useMutation();
  const remove = trpc.taxFunding.deleteSalaryForecast.useMutation();
  const busy = save.isLoading || remove.isLoading;
  const rules = salaryForecastRules(year), supported = rules !== null;

  const parsed = useMemo(() => {
    try { return { months: salary.map(toMinor), bonuses: bonus.map(toMinor), error: '' }; }
    catch { return { months: null, bonuses: null, error: 'Sprawdź kwoty: liczby nieujemne, najwyżej dwa miejsca po przecinku.' }; }
  }, [salary, bonus]);
  const forecast = useMemo(() => {
    if (!supported || !parsed.months || !parsed.bonuses) return null;
    if (!parsed.months.some(Boolean) && !parsed.bonuses.some(Boolean)) return null;
    try {
      const bonuses = parsed.bonuses.flatMap((amount, i) => amount && amount !== '0' ? [{ amountMinor: amount, month: i + 1 }] : []);
      return { result: forecastFromSalary({ year, monthlyGrossMinor: parsed.months, bonuses, pit2, elevatedCosts: !mandate && elevated, birthDate: person?.birthDate ?? null, youthMode: stored.youthMode === 'DISABLED' ? 'DISABLED' : 'AUTO', ppkEmployerBps: mandate ? 0 : ppkBps(ppk), ppkEmployeeBps: mandate || ppk === null ? 0 : ppkBps(ppkOwn), contract, mandateSocial }), error: '' };
    } catch (e) { return { result: null, error: e instanceof Error ? e.message : 'Sprawdź kwoty.' }; }
  }, [supported, parsed, pit2, elevated, ppk, ppkOwn, year, person?.birthDate, stored.youthMode, contract, mandateSocial, mandate]);
  const monthRow = (m: number) => forecast?.result?.monthly.find((x) => x.month === m);

  const submit = async () => {
    setError('');
    if (!employer.trim()) { setError('Podaj nazwę pracodawcy.'); return; }
    if (!forecast?.result || !parsed.months || !parsed.bonuses) { setError(forecast?.error || parsed.error || 'Wpisz pensję co najmniej w jednym miesiącu.'); return; }
    try {
      await save.mutateAsync({ year, personId: person.id, id: existing?.id, employer: employer.trim(), monthlyGrossMinor: parsed.months, bonusMinor: parsed.bonuses, pit2, elevatedCosts: !mandate && elevated, ppkEmployerBps: mandate ? 0 : ppkBps(ppk), ppkEmployeeBps: mandate || ppk === null ? 0 : ppkBps(ppkOwn), contract, mandateSocial, replaceIncomeIds });
      await onSaved(); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się zapisać prognozy.'); }
  };
  const r = forecast?.result;
  const netYear = r ? r.monthly.reduce((n, m) => n + BigInt(m.netMinor), 0n) : 0n;

  return <Dialog open onClose={() => !busy && onClose()} fullWidth maxWidth="md"><DialogTitle>{existing || replaceIncomeIds?.length ? 'Popraw prognozę' : 'Prognoza z pensji'} — {person?.name} · {year}</DialogTitle><DialogContent><Stack spacing={2.5} pt={1} data-salary-forecast>
    {!supported && <Alert severity="warning">Prognoza z pensji ma reguły tylko za {taxRuleYearsText}. Dla {year} wpisz kwoty prognozy ręcznie.</Alert>}
    {!existing && !!replaceIncomeIds?.length && <Alert severity="info">Ta prognoza była zapisana bez rozbicia na miesiące. Wpisz kwoty miesiąc po miesiącu — po zapisaniu zastąpią poprzednią prognozę.</Alert>}
    <Typography variant="body2" color="text.secondary">Wpisz pensję brutto (z umowy, przed składkami i podatkiem) w każdym miesiącu, w którym ją dostajesz — także miesiące, które już minęły. Puste pole = brak pensji w tym miesiącu. Premię, nagrodę lub trzynastkę wpisz w miesiącu wypłaty.</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 2 }}>
      <TextField label={mandate ? 'Zleceniodawca' : 'Pracodawca'} value={employer} onChange={(e) => setEmployer(e.target.value)} inputProps={{ maxLength: 120 }} />
      <TextField select label="Rodzaj umowy" value={contract} onChange={(e) => setContract(e.target.value as 'EMPLOYMENT' | 'MANDATE')} helperText={mandate ? 'koszty 20%, zaliczka zawsze 12%' : 'koszty 250 zł / 300 zł miesięcznie'}><MenuItem value="EMPLOYMENT">Umowa o pracę</MenuItem><MenuItem value="MANDATE">Umowa zlecenia</MenuItem></TextField>
    </Box>
    {mandate && <TextField select label="Składki od zlecenia" value={mandateSocial} onChange={(e) => setMandateSocial(e.target.value as typeof mandateSocial)} sx={{ maxWidth: 560 }} helperText="Od tego zależą składki, koszty i kwota na rękę.">
      <MenuItem value="PENSION">Emerytalna i rentowa (11,26%) + zdrowotna — typowe zlecenie</MenuItem>
      <MenuItem value="PENSION_SICK">Z dobrowolną chorobową (13,71%) + zdrowotna</MenuItem>
      <MenuItem value="HEALTH_ONLY">Tylko zdrowotna — mam też umowę o pracę z co najmniej minimalną pensją</MenuItem>
      <MenuItem value="NONE">Bez składek — jestem studentem lub uczniem do 26 lat</MenuItem>
    </TextField>}
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} alignItems={{ sm: 'center' }} sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
      <Typography variant="body2" fontWeight={600}>Szybkie wypełnienie:</Typography>
      <TextField size="small" label="Ta sama pensja brutto (PLN)" value={fill} onChange={(e) => setFill(e.target.value)} inputProps={{ inputMode: 'decimal' }} sx={{ maxWidth: 220 }} />
      <TextField size="small" select SelectProps={{ native: true }} label="od miesiąca" value={fillFrom} onChange={(e) => setFillFrom(Number(e.target.value))} sx={{ width: 150 }}>{MONTH_NAMES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}</TextField>
      <Button variant="outlined" disabled={!fill.trim()} onClick={() => setSalary(salary.map((v, i) => i + 1 >= fillFrom ? fill : v))}>Wpisz do grudnia</Button>
      <Button onClick={() => { setSalary(Array(12).fill('')); setBonus(Array(12).fill('')); }}>Wyczyść</Button>
    </Stack>
    <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ minWidth: 620, '& td, & th': { px: 1 } }}>
      <TableHead><TableRow><TableCell>Miesiąc</TableCell><TableCell>Pensja brutto</TableCell><TableCell>Premia brutto</TableCell><TableCell align="right">Zaliczka na podatek</TableCell><TableCell align="right">Na rękę ≈</TableCell></TableRow></TableHead>
      <TableBody>{MONTH_NAMES.map((name, i) => {
        const row = monthRow(i + 1);
        return <TableRow key={name}>
          <TableCell sx={{ whiteSpace: 'nowrap' }}>{name}{row && row.exemptMinor !== '0' && <Chip size="small" color="success" variant="outlined" label="ulga dla młodych" sx={{ ml: 1 }} />}</TableCell>
          <TableCell><TextField size="small" value={salary[i]} onChange={(e) => setSalary(salary.map((v, j) => j === i ? e.target.value : v))} inputProps={{ inputMode: 'decimal', 'aria-label': `Pensja brutto — ${name}` }} sx={{ width: 140 }} /></TableCell>
          <TableCell><TextField size="small" value={bonus[i]} onChange={(e) => setBonus(bonus.map((v, j) => j === i ? e.target.value : v))} inputProps={{ inputMode: 'decimal', 'aria-label': `Premia brutto — ${name}` }} sx={{ width: 140 }} /></TableCell>
          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{row ? planningMoney(row.advanceMinor) : '—'}</TableCell>
          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{row ? planningMoney(row.netMinor) : '—'}</TableCell>
        </TableRow>;
      })}</TableBody>
    </Table></Box>
    <Stack>
      <FormControlLabel control={<Checkbox checked={pit2} onChange={(e) => setPit2(e.target.checked)} />} label={`Złożyłem ${mandate ? 'zleceniodawcy' : 'pracodawcy'} PIT-2 (zaliczka mniejsza o 300 zł miesięcznie)`} />
      {!mandate && <><FormControlLabel control={<Checkbox checked={elevated} onChange={(e) => setElevated(e.target.checked)} />} label="Dojeżdżam z innej miejscowości — podwyższone koszty (300 zł zamiast 250 zł miesięcznie)" />
      <FormControlLabel control={<Checkbox checked={ppk !== null} onChange={(e) => setPpk(e.target.checked ? '1,5' : null)} />} label="Uczestniczę w PPK" /></>}
      {ppk !== null && !mandate && <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} sx={{ ml: 4 }}>
        <TextField size="small" label="Wpłata pracodawcy (% pensji)" value={ppk} onChange={(e) => setPpk(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText="opodatkowany przychód; zwykle 1,5%" sx={{ maxWidth: 260 }} />
        <TextField size="small" label="Twoja wpłata (% pensji)" value={ppkOwn} onChange={(e) => setPpkOwn(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText="obniża tylko kwotę na rękę; zwykle 2%" sx={{ maxWidth: 260 }} />
      </Stack>}
    </Stack>
    {(forecast?.error || parsed.error) && <Alert severity="error">{forecast?.error || parsed.error}</Alert>}
    {r && <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
      <Typography variant="subtitle2">Rok razem (tak to wyjdzie w PIT-11)</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,minmax(0,1fr))', sm: 'repeat(4,minmax(0,1fr))' }, gap: 1.5, mt: 1 }}>
        {([['Brutto', r.totals.revenueMinor], ['Składki społeczne', r.totals.socialMinor], ['Zaliczki na podatek', r.totals.advancesMinor], ['Na rękę ≈', String(netYear)]] as Array<[string, string]>).map(([label, value]) => <Box key={label}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography sx={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(value)}</Typography></Box>)}
      </Box>
      {rules && r.totals.exemptMinor !== '0' && <Typography variant="body2" sx={{ mt: 1 }}>Ulga dla młodych: zwolnione {planningMoney(r.totals.exemptMinor)} — miesiące przed miesiącem 26. urodzin, do limitu {planningMoney(String(rules.youthLimitMinor))}.</Typography>}
      {r.warnings.map((w) => <Alert key={w} severity="info" sx={{ mt: 1 }}>{w}</Alert>)}
    </Box>}
    <Typography variant="caption" color="text.secondary">Założenia: {mandate ? 'zlecenie — składki wg wybranej opcji, koszty 20% przychodu po składkach, zaliczka 12%, zdrowotna 9% (poza opcją bez składek); zlecenia do 200 zł miesięcznie u jednego zleceniodawcy mogą być objęte ryczałtem, którego prognoza nie liczy' : 'składki pracownika 13,71% brutto'}, zdrowotna 9%, zaliczki liczone miesiąc po miesiącu jak u pracodawcy, wypłata z miesiąca 26. urodzin liczona jako po urodzinach. Rzeczywiste kwoty mogą się różnić — np. przy dwóch pracodawcach lub nieregularnych dodatkach.</Typography>
    {error && <Alert severity="error">{error}</Alert>}
  </Stack></DialogContent><DialogActions>
    {existing && <Button color="error" disabled={busy} onClick={async () => { try { await remove.mutateAsync({ year, id: existing.id }); await onSaved(); onClose(); } catch (e) { setError(e instanceof Error ? e.message : 'Nie udało się usunąć.'); } }} sx={{ mr: 'auto' }}>Usuń prognozę</Button>}
    <Button disabled={busy} onClick={onClose}>Anuluj</Button>
    <Button variant="contained" disabled={busy || !supported || !r} onClick={() => void submit()}>{busy ? 'Zapisuję…' : existing || replaceIncomeIds?.length ? 'Zapisz poprawki' : 'Zapisz prognozę'}</Button>
  </DialogActions></Dialog>;
}
