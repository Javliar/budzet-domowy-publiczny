// Podatek według kont (zwykłe / IKE / IKZE / PPK) — prostym językiem: ile zapłacisz dziś, skąd najtaniej wziąć pieniądze,
// co zrobić krok po kroku do końca roku. Warianty rozliczenia indywidualnego i wspólnego liczone osobno.
import { useMemo, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Link, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { ikeEarlyReturn, ppkEarlyReturn, type ExitResult } from '@shared/accountTaxRules';
import { annualReturnDeadlineLabel } from '@shared/taxDeadlines';
import { annualDefaults, annualTaxInput } from '@shared/taxPlanning';
import { inputMoney, parsePlanningMoney, planningMoney } from './TaxCalculatorPanel';
import { TaxBracketBar } from './TaxBracketBar';
import { CapitalBlockers } from './ImportedTradesTools';
import { OkiTaxCard } from './OkiTaxCard';
import { Tile } from './TaxTile';

const TREATMENT: Record<string, { label: string; color: 'default' | 'primary' | 'secondary' | 'success' | 'warning' }> = { STANDARD: { label: 'Zwykły', color: 'default' }, IKE: { label: 'IKE', color: 'success' }, IKZE: { label: 'IKZE', color: 'success' }, PPK: { label: 'PPK', color: 'secondary' }, OKI: { label: 'OKI', color: 'success' }, UNKNOWN: { label: 'Do ustalenia', color: 'warning' } };
const parse = (value: string): bigint | null => { try { return value.trim() ? BigInt(parsePlanningMoney(value)) : null; } catch { return null; } };
const big = (v: string | null | undefined): bigint | null => (v === null || v === undefined ? null : BigInt(v));
const minB = (a: bigint, b: bigint) => (a < b ? a : b);
const roundPln = (minor: bigint) => (minor > 0n ? (minor + 50n) / 100n * 100n : 0n);

/** Wyjaśnienie, od czego liczony jest podatek przy zwrocie z IKE — także zyski z lat ubiegłych. */
export const IKE_HISTORY_NOTE = 'Przy zwrocie z IKE podatek 19% liczony jest od całego zysku na rachunku: wartość minus suma Twoich wpłat. Wchodzą w to zyski ze wszystkich lat — np. akcje sprzedane z zyskiem w IKE w 2025 r. nie były wtedy opodatkowane (wewnątrz IKE nie ma PIT-38), więc ten zysk jest w wartości rachunku i zostanie opodatkowany dopiero przy wypłacie. Nie płacisz go drugi raz ani osobno za każdy rok.';

type Source = { accountId: string; name: string; treatment: string; amountMinor: bigint; taxMinor: bigint | null; otherMinor: bigint; note: string; wholeOnly?: boolean; jointTaxMinor?: bigint | null };

function rankSources(rows: any[], needMinor: bigint, age: number | null): Source[] {
  const out: Source[] = [];
  for (const r of rows) {
    const value = big(r.valueMinor);
    if (r.treatment === 'STANDARD') {
      if (value === null || value <= 0n) continue;
      const amount = minB(needMinor, value);
      const gain = big(r.unrealizedGainMinor) ?? 0n;
      const tax = gain > 0n ? roundPln(amount * gain / value * 1900n / 10000n) : 0n;
      out.push({ accountId: r.accountId, name: r.name, treatment: r.treatment, amountMinor: amount, taxMinor: tax, otherMinor: 0n, note: r.losingPositions?.length ? 'Najtaniej: najpierw pozycje ze stratą — ich sprzedaż nie da podatku, a strata obniży PIT-38. Podatek zapłacisz w PIT-38 do 30 kwietnia.' : 'Podatek 19% od zysku ze sprzedanej części (szacunek proporcjonalny), rozliczasz w PIT-38 do 30 kwietnia.' });
    } else if (r.treatment === 'IKE') {
      if (value === null || value <= 0n) continue;
      const amount = minB(needMinor, value);
      const res = ikeEarlyReturn({ valueMinor: value, contributionsMinor: big(r.contributionsMinor), amountMinor: amount, age });
      out.push({ accountId: r.accountId, name: r.name, treatment: r.treatment, amountMinor: amount, taxMinor: big(res.taxMinor), otherMinor: 0n, note: 'Zwrot częściowy możliwy. 19% od zysku przypadającego na wypłacaną kwotę — pobiera instytucja, nie ma tego w PIT-38. Wypłaconych środków nie wpłacisz z powrotem ponad roczny limit.' });
    } else if (r.treatment === 'IKZE') {
      if (value === null || value <= 0n) continue;
      out.push({ accountId: r.accountId, name: r.name, treatment: r.treatment, amountMinor: value, taxMinor: big(r.exit.taxMinor), otherMinor: 0n, wholeOnly: true, jointTaxMinor: big(r.exit.jointTaxMinor), note: 'Tylko całość rachunku. Cała kwota doliczana do dochodu w PIT według skali (12%/32%) — zwykle najdroższe źródło.' });
    } else if (r.treatment === 'OKI') {
      if (value === null || value <= 0n) continue;
      out.push({ accountId: r.accountId, name: r.name, treatment: r.treatment, amountMinor: minB(needMinor, value), taxMinor: 0n, otherMinor: 0n, note: 'Wypłata z OKI bez podatku od zysku, w dowolnym momencie. Zmniejsza też podstawę podatku od wartości aktywów.' });
    } else if (r.treatment === 'PPK') {
      out.push({ accountId: r.accountId, name: r.name, treatment: r.treatment, amountMinor: value ?? 0n, taxMinor: null, otherMinor: 0n, note: 'Policz w „Symuluj” — potrzebne wpłaty własne, pracodawcy i państwa. Przed 60 r.ż. tracisz dopłaty państwa i 30% części pracodawcy.' });
    }
  }
  const rate = (s: Source) => (s.taxMinor === null || s.amountMinor <= 0n ? Number.POSITIVE_INFINITY : Number(s.taxMinor) / Number(s.amountMinor));
  return out.sort((a, b) => rate(a) - rate(b));
}

export function AccountTaxPanel({ year, onGoStep }: { year: number; onGoStep?: (step: 1 | 2) => void }): JSX.Element {
  const overview = trpc.taxFunding.overview.useQuery({ year });
  const adults = overview.data?.people.filter((p) => p.role !== 'CHILD') ?? [];
  const [personId, setPersonId] = useState('');
  const person = personId || adults[0]?.id || '';
  const breakdown = trpc.taxFunding.accountTaxBreakdown.useQuery({ year, personId: person }, { enabled: !!person, refetchOnWindowFocus: false });
  const [sim, setSim] = useState<string | null>(null);
  const [need, setNeed] = useState('');
  const data = breakdown.data;
  const row = data?.rows.find((r) => r.accountId === sim) ?? null;
  const needMinor = parse(need);
  const sources = useMemo(() => (data && needMinor && needMinor > 0n ? rankSources(data.rows, needMinor, data.age) : []), [data, needMinor]);
  const joint = data?.pitScale.joint;
  return <Stack spacing={2.5} data-account-tax>
    <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap">
      {adults.length > 1 && <TextField select size="small" label="Osoba" value={person} onChange={(e) => setPersonId(e.target.value)} sx={{ minWidth: 220 }}>{adults.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>}
      <Button size="small" disabled={breakdown.isFetching} onClick={() => void breakdown.refetch()}>Przelicz</Button>
      {breakdown.isFetching && <CircularProgress size={18} />}
    </Stack>
    {!adults.length && <Alert severity="info">Dodaj osobę w ścieżce PIT (krok „Kto się rozlicza”) i przypisz jej rachunki.</Alert>}
    {breakdown.error && <Alert severity="error">{breakdown.error.message}</Alert>}
    {data && <>
      <Card variant="outlined"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <StepHeading n={1} title="Ile zapłacisz, jeśli nic nie zmienisz" />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(4,minmax(0,1fr))' }, gap: 1.5, mt: 1.5 }}>
          <Tile label="PIT-38 ze sprzedaży akcji/ETF" value={data.pit38.saleTaxMinor} caption={`zysk zrealizowany ${planningMoney(data.pit38.realizedGainMinor)} — tylko zwykłe rachunki`} />
          <Tile label="PIT-38 z dywidend" value={data.pit38.dividendTaxMinor} caption="zagraniczne, po odliczeniu podatku u źródła" />
          <Tile label="PIT-38 razem" value={data.pit38.totalMinor} caption={`do zapłaty do ${annualReturnDeadlineLabel(year)}`} strong />
          <Tile label="PIT według skali — indywidualnie" value={data.pitScale.taxMinor} caption="podatek należny z PIT-36/37 tej osoby" />
        </Box>
        {joint?.available && <Alert severity="info" icon={false} sx={{ mt: 1.5 }} data-joint-variant>
          <b>Wariant wspólny z: {joint.partnerName ?? 'małżonek'}</b> — PIT według skali dla pary: {planningMoney(joint.taxMinor)}. Przy wspólnym rozliczeniu próg 120 000 zł (12% → 32%) dotyczy połowy łącznego dochodu pary, a nie każdej osoby osobno. Oba warianty pokazujemy obok siebie — nie są sumowane.
        </Alert>}
        {!joint?.available && joint?.requested && !!joint.errors.length && <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>Wariant wspólny niedostępny: {joint.errors[0]}</Typography>}
        <TaxBracketBar year={year} youth={data.pitScale.youth} baseMinor={data.pitScale.baseMinor} joint={joint} accounts={data.rows.filter((r) => (r.treatment === 'IKE' || r.treatment === 'IKZE') && r.valueMinor !== null && BigInt(r.valueMinor) > 0n).map((r) => ({ accountId: r.accountId, name: r.name, treatment: r.treatment as 'IKE' | 'IKZE', valueMinor: r.valueMinor as string, contributionsMinor: r.contributionsMinor }))} ikzeLeftMinor={(() => { const left = BigInt(data.limits.ikzeMinor ?? '0') - BigInt(data.limits.ikzePaidMinor); return left > 0n ? left : 0n; })()} age={data.age} />
        {data.pit38.totalMinor === null && (data.pit38.blockers.length ? <Box sx={{ mt: 1.5 }}><CapitalBlockers blockers={data.pit38.blockers} onGoStep={onGoStep} /></Box> : <Alert severity="info" sx={{ mt: 1.5 }}>PIT-38 nie jest jeszcze policzony — w kroku 2 przygotuj transakcje z importu i potwierdź rachunki.</Alert>)}
      </CardContent></Card>

      {data.oki && <OkiTaxCard oki={data.oki} />}

      <Card variant="outlined"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }} data-need-money>
        <StepHeading n={2} title="Potrzebujesz pieniędzy? Sprawdź, skąd najtaniej" />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Wpisz kwotę — pokażemy rachunki od najtańszego podatkowo. Wolna gotówka na koncie bankowym nie kosztuje podatku, więc sięgnij po nią najpierw.</Typography>
        <TextField size="small" label="Potrzebuję (PLN)" value={need} onChange={(e) => setNeed(e.target.value)} inputProps={{ inputMode: 'decimal' }} sx={{ mt: 1.5, maxWidth: 240 }} />
        {!!sources.length && <Stack spacing={1} sx={{ mt: 1.5 }}>
          {sources.map((s, i) => {
            const partial = needMinor !== null && s.amountMinor < needMinor && !s.wholeOnly;
            return <Box key={s.accountId} sx={{ p: 1.5, borderRadius: 2, border: 1, borderColor: i === 0 && s.taxMinor !== null ? 'success.main' : 'divider', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '28px minmax(0,1.3fr) minmax(0,1fr)' }, gap: 1.5, alignItems: 'start' }}>
              <Typography sx={{ fontWeight: 700, color: 'text.secondary' }}>{i + 1}.</Typography>
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap"><Typography fontWeight={650}>{s.name}</Typography><Chip size="small" color={TREATMENT[s.treatment]?.color ?? 'default'} label={TREATMENT[s.treatment]?.label ?? s.treatment} />{i === 0 && s.taxMinor !== null && <Chip size="small" color="success" variant="outlined" label="najtaniej" />}</Stack>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>{s.note}</Typography>
              </Box>
              <Box>
                <Typography variant="body2">{s.wholeOnly ? 'Wypłacisz całość' : 'Wypłacisz'}: <b>{planningMoney(String(s.amountMinor))}</b>{partial ? ' (cały rachunek — resztę weź z kolejnego)' : ''}</Typography>
                <Typography variant="body2">Podatek{s.jointTaxMinor ? ' indywidualnie' : ''}: <b>{s.taxMinor === null ? 'wymaga danych' : planningMoney(String(s.taxMinor))}</b></Typography>
                {!!s.jointTaxMinor && <Typography variant="body2">Podatek przy wspólnym rozliczeniu: <b>{planningMoney(String(s.jointTaxMinor))}</b></Typography>}
                {s.taxMinor !== null && <Typography variant="body2" color="text.secondary">Na rękę ≈ {planningMoney(String(s.amountMinor - s.taxMinor - s.otherMinor))}</Typography>}
              </Box>
            </Box>;
          })}
        </Stack>}
        {needMinor !== null && needMinor > 0n && !sources.length && <Typography variant="body2" sx={{ mt: 1.5 }}>Brak rachunków z wyceną dla tej osoby.</Typography>}
      </CardContent></Card>

      <Card variant="outlined"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <StepHeading n={3} title={`Co możesz zrobić do 31 grudnia ${year}, żeby zapłacić mniej`} />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Od największej oszczędności. Kwoty to szacunek zmiany podatku, nie rekomendacja zakupu ani sprzedaży.</Typography>
        <IkzeContributions year={year} personId={person} limits={data.limits} onSaved={() => void breakdown.refetch()} />
        <Stack spacing={1.5} sx={{ mt: 1.5 }}>
          {!data.actions.length && <Typography variant="body2">Na podstawie danych w aplikacji nie widzimy działań obniżających podatek w tym roku.</Typography>}
          {[...data.actions].sort((a, b) => Number(BigInt(b.savingMinor ?? '0') - BigInt(a.savingMinor ?? '0'))).map((a, i) => <Box key={a.id} sx={{ p: 2, borderRadius: 2, border: 1, borderColor: 'divider' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap"><Typography fontWeight={650}>{i + 1}. {a.title}</Typography><Typography sx={{ fontWeight: 700, color: a.savingMinor ? 'success.main' : 'text.secondary' }}>{a.savingMinor ? `podatek mniejszy o ≈ ${planningMoney(a.savingMinor)}${'jointSavingMinor' in a && a.jointSavingMinor ? ' (indywidualnie)' : ''}` : 'korzyść w kolejnych latach'}</Typography></Stack>
            {'jointSavingMinor' in a && a.jointSavingMinor && <Typography variant="body2" sx={{ color: 'success.main', textAlign: { sm: 'right' } }}>przy wspólnym rozliczeniu: mniej o ≈ {planningMoney(a.jointSavingMinor)} (dla pary)</Typography>}
            <Box component="dl" sx={{ m: 0, mt: 1, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '110px minmax(0,1fr)' }, columnGap: 1.5, rowGap: 0.5, '& dt': { color: 'text.secondary', fontSize: 13 }, '& dd': { m: 0, fontSize: 14 } }}>
              <dt>Co i dlaczego</dt><dd>{a.detail}</dd>
              <dt>Gdzie</dt><dd>{a.id === 'harvest' ? 'U brokera, na zwykłym rachunku (nie IKE/IKZE/OKI).' : a.id === 'ikze' ? 'Przelew na rachunek IKZE.' : a.id === 'oki' ? 'Rachunek OKI w banku, domu maklerskim lub TFI (oferty od 2027 r.).' : 'Przelew na rachunek IKE.'}</dd>
              <dt>Kiedy</dt><dd>{a.id === 'harvest' ? 'Zlecenie najpóźniej 2 dni robocze przed końcem roku (rozliczenie T+2).' : a.id === 'oki' ? 'Od 1 stycznia 2027 r. Wpłaty bez limitu; kwota wolna liczona od średniej wartości w roku.' : 'Pieniądze muszą wpłynąć na rachunek do 31 grudnia.'}</dd>
              {!!a.items.length && <><dt>Pozycje</dt><dd><Box component="ul" sx={{ m: 0, pl: 2.25 }}>{a.items.map((item) => <li key={item}>{item}</li>)}</Box></dd></>}
              <dt>Uważaj</dt><dd><Typography variant="body2" color="text.secondary">{a.caution}</Typography></dd>
            </Box>
          </Box>)}
        </Stack>
      </CardContent></Card>

      <Card variant="outlined"><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
        <StepHeading n={4} title="Szczegóły: podatek według kont" />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Na zwykłym rachunku zysk ze sprzedaży wchodzi do PIT-38. W IKE, IKZE i PPK zyski wewnątrz są wolne od podatku — podatek pojawia się dopiero przy wcześniejszej wypłacie.</Typography>
        <Box sx={{ overflowX: 'auto', mt: 1.5 }}><Table size="small" sx={{ minWidth: 860 }}>
          <TableHead><TableRow>{['Konto', 'Rodzaj', 'Wartość', 'Zysk zrealizowany ' + year, 'W trakcie', 'Gdy wypłacisz / sprzedasz teraz', ''].map((h) => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
          <TableBody>{data.rows.map((r) => <TableRow key={r.accountId}>
            <TableCell sx={{ fontWeight: 600 }}>{r.name}</TableCell>
            <TableCell><Chip size="small" color={TREATMENT[r.treatment]?.color ?? 'default'} label={TREATMENT[r.treatment]?.label ?? r.treatment} /></TableCell>
            <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{planningMoney(r.valueMinor)}</TableCell>
            <TableCell sx={{ fontVariantNumeric: 'tabular-nums' }}>{r.treatment === 'STANDARD' ? planningMoney(r.realizedGainMinor) : 'nie dotyczy'}</TableCell>
            <TableCell sx={{ maxWidth: 260, whiteSpace: 'normal' }}><Typography variant="caption">{r.insideTaxNote}</Typography></TableCell>
            <TableCell sx={{ maxWidth: 280, whiteSpace: 'normal' }}>
              <Typography variant="body2" fontWeight={600}>{r.exit.taxMinor === null ? 'wymaga danych' : `podatek ${planningMoney(r.exit.taxMinor)}${r.exit.jointTaxMinor ? ' (indywidualnie)' : ''}`}</Typography>
              {r.exit.jointTaxMinor && <Typography variant="body2" fontWeight={600}>podatek {planningMoney(r.exit.jointTaxMinor)} (wspólnie)</Typography>}
              <Typography variant="caption" color="text.secondary" display="block">{r.exit.label}</Typography>
              {r.treatment === 'IKE' && <Typography variant="caption" color="text.secondary" display="block">Od całego zysku od założenia rachunku, także z lat ubiegłych.</Typography>}
            </TableCell>
            <TableCell align="right"><Button size="small" variant="outlined" disabled={r.treatment === 'UNKNOWN'} onClick={() => setSim(r.accountId)}>Symuluj</Button></TableCell>
          </TableRow>)}</TableBody>
        </Table></Box>
        {!data.rows.length && <Typography variant="body2" sx={{ mt: 1 }}>Brak rachunków inwestycyjnych, IKE, IKZE ani PPK przypisanych tej osobie (Ustawienia → Konta oraz krok 1 tej ścieżki).</Typography>}
      </CardContent></Card>
      <Typography variant="caption" color="text.secondary">{data.disclaimer} Źródła: {data.sources.map((s, i) => <span key={s.url}>{i ? ', ' : ''}<Link href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</Link></span>)}.</Typography>
    </>}
    {row && data && <SimulationDialog row={row} age={data.age} pit38TotalMinor={data.pit38.totalMinor} onClose={() => setSim(null)} />}
  </Stack>;
}

function StepHeading({ n, title }: { n: number; title: string }): JSX.Element {
  return <Stack direction="row" gap={1.25} alignItems="center"><Box aria-hidden sx={{ width: 26, height: 26, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700, bgcolor: 'action.selected' }}>{n}</Box><Typography component="h3" sx={{ fontSize: 16, fontWeight: 650 }}>{title}</Typography></Stack>;
}

/** Wpłaty na IKZE w roku: z raportów brokera albo wpisane ręcznie (zapis do danych rocznych PIT). */
export function IkzeContributions({ year, personId, limits, onSaved }: { year: number; personId: string; limits: any; onSaved: () => void }): JSX.Element {
  const utils = trpc.useUtils();
  const report = trpc.taxFunding.taxReport.useQuery({ year });
  const save = trpc.taxFunding.saveAnnual.useMutation({ onSuccess: async () => { await utils.taxFunding.taxReport.invalidate(); onSaved(); } });
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const stored = report.data?.settings.find((s: any) => s.personId === personId) ?? annualDefaults(personId, year);
  const persist = (ikzeMinor: string) => { setError(''); try { save.mutate(annualTaxInput.parse({ ...stored, ikzeMinor })); } catch { setError('Sprawdź kwotę: nieujemna, najwyżej dwa miejsca po przecinku.'); } };
  const fromAccount = String(limits.ikzeFromAccountMinor ?? '0'), declared = String(limits.ikzeDeclaredMinor ?? '0');
  return <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }} data-ikze-contributions>
    <Typography variant="body2" fontWeight={600}>Wpłaty na IKZE w {year}: liczymy {planningMoney(limits.ikzePaidMinor)}{limits.ikzeMinor === null ? ' (brak limitu na ten rok w aplikacji)' : ` z limitu ${planningMoney(limits.ikzeMinor)}`}</Typography>
    <Typography variant="caption" color="text.secondary" display="block">Z rachunku IKZE (raporty brokera): {planningMoney(fromAccount)} · wpisane w PIT: {planningMoney(declared)}. Bierzemy wyższą kwotę.</Typography>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} sx={{ mt: 1 }}>
      {BigInt(fromAccount) > 0n && fromAccount !== declared && <Button size="small" variant="outlined" disabled={save.isLoading} onClick={() => persist(fromAccount)}>Zapisz kwotę z rachunku w PIT</Button>}
      <TextField size="small" label="Wpisz ręcznie (PLN)" value={manual} onChange={(e) => setManual(e.target.value)} inputProps={{ inputMode: 'decimal' }} sx={{ maxWidth: 200 }} />
      <Button size="small" disabled={save.isLoading || !manual.trim()} onClick={() => { try { persist(parsePlanningMoney(manual)); } catch { setError('Sprawdź kwotę IKZE.'); } }}>Zapisz</Button>
    </Stack>
    {(error || save.error) && <Alert severity="error" sx={{ mt: 1 }}>{error || save.error?.message}</Alert>}
  </Box>;
}

/** Suma wpłat na IKE od założenia: z raportów brokera albo wpisana z zestawienia instytucji (np. po przeniesieniu). */
export function PensionContributions({ year, row, onSaved }: { year: number; row: any; onSaved: () => void }): JSX.Element {
  const utils = trpc.useUtils();
  const save = trpc.taxFunding.savePensionContributions.useMutation({ onSuccess: async () => { setManual(''); await utils.taxFunding.accountTaxBreakdown.invalidate(); onSaved(); } });
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const fromStatement = row.contributionsSource === 'STATEMENT';
  const warnings: string[] = row.contributionsWarnings ?? [];
  return <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }} data-pension-contributions={row.accountId}>
    <Typography variant="body2" fontWeight={600}>{row.name}: suma Twoich wpłat od założenia {row.contributionsMinor === null ? '—' : planningMoney(row.contributionsMinor)}</Typography>
    <Typography variant="caption" color="text.secondary" display="block">{fromStatement ? 'Wpisana z zestawienia instytucji; późniejsze wpłaty i wypłaty z raportów brokera doliczamy.' : row.contributionsSource === 'CONFIRMED' ? 'Podstawa z ewidencji IKE (Inwestycje i wypłaty).' : row.contributionsSource === 'BROKER_REPORT' ? 'Policzona z raportów brokera (wpłaty minus wypłaty).' : 'Brak sumy z raportów — wpisz kwotę z zestawienia instytucji.'} Od tej kwoty zależy podatek przy wypłacie przed 60. rokiem życia.</Typography>
    {warnings.map((w) => <Alert key={w} severity="warning" sx={{ mt: 1 }}>{w}</Alert>)}
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} sx={{ mt: 1 }}>
      <TextField size="small" label="Suma wpłat z zestawienia (PLN)" value={manual} onChange={(e) => setManual(e.target.value)} inputProps={{ inputMode: 'decimal' }} sx={{ maxWidth: 240 }} />
      <Button size="small" disabled={save.isLoading || !manual.trim()} onClick={() => { setError(''); try { save.mutate({ year, accountId: row.accountId, contributionsMinor: parsePlanningMoney(manual) }); } catch { setError('Sprawdź kwotę: nieujemna, najwyżej dwa miejsca po przecinku.'); } }}>Zapisz</Button>
      {fromStatement && <Button size="small" color="inherit" disabled={save.isLoading} onClick={() => save.mutate({ year, accountId: row.accountId, contributionsMinor: null })}>Usuń sumę z zestawienia</Button>}
    </Stack>
    {(error || save.error) && <Alert severity="error" sx={{ mt: 1 }}>{error || save.error?.message}</Alert>}
  </Box>;
}

function SimulationDialog({ row, age, pit38TotalMinor, onClose }: { row: any; age: number | null; pit38TotalMinor: string | null; onClose: () => void }): JSX.Element {
  const [value, setValue] = useState(row.valueMinor ? inputMoney(row.valueMinor) : '');
  const [amount, setAmount] = useState(row.valueMinor ? inputMoney(row.valueMinor) : '');
  const [contrib, setContrib] = useState(row.contributionsMinor ? inputMoney(row.contributionsMinor) : '');
  const [ppk, setPpk] = useState({ own: '', employer: '', state: '' });
  const result: ExitResult = useMemo(() => {
    const v = parse(value);
    if (row.treatment === 'IKE') return v === null ? { ...row.exit, taxMinor: null, netMinor: null } : ikeEarlyReturn({ valueMinor: v, contributionsMinor: parse(contrib), amountMinor: parse(amount) ?? v, age });
    if (row.treatment === 'PPK') return v === null ? { ...row.exit, taxMinor: null, netMinor: null } : ppkEarlyReturn({ valueMinor: v, ownMinor: parse(ppk.own) ?? 0n, employerMinor: parse(ppk.employer) ?? 0n, stateMinor: parse(ppk.state) ?? 0n, age });
    return row.exit;
  }, [value, amount, contrib, ppk, row, age]);
  const total = pit38TotalMinor !== null && result.taxMinor !== null ? String(BigInt(pit38TotalMinor) + (row.treatment === 'STANDARD' ? BigInt(result.taxMinor) : 0n)) : null;
  const gain = (() => { const v = parse(value), c = parse(contrib); return v !== null && c !== null ? v - c : null; })();
  return <Dialog open onClose={onClose} fullWidth maxWidth="sm"><DialogTitle>{row.exit.label} — {row.name}</DialogTitle><DialogContent><Stack spacing={2} pt={0.5}>
    <Typography variant="body2">{result.rule}</Typography>
    {row.treatment === 'IKE' && <Alert severity="info" icon={false}>{IKE_HISTORY_NOTE}</Alert>}
    {(row.treatment === 'IKE' || row.treatment === 'PPK') && <TextField label="Wartość rachunku (PLN)" value={value} onChange={(e) => setValue(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText={row.valueMinor ? 'z wyceny portfela' : 'wpisz z zestawienia instytucji'} />}
    {row.treatment === 'IKE' && <>
      <TextField label="Kwota przelewu na zwykłe konto (PLN)" value={amount} onChange={(e) => setAmount(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText="cała wartość = zwrot całkowity; mniej = zwrot częściowy" />
      <TextField label="Suma Twoich wpłat na IKE od założenia (PLN)" value={contrib} onChange={(e) => setContrib(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText={row.contributionsSource === 'STATEMENT' ? 'z zestawienia instytucji (plus późniejsze operacje)' : row.contributionsSource === 'CONFIRMED' ? 'potwierdzona w ewidencji' : row.contributionsSource === 'BROKER_REPORT' ? 'z raportów brokera (wpłaty minus wypłaty) — sprawdź z zestawieniem instytucji' : 'wpisz z zestawienia instytucji'} />
      {gain !== null && <Typography variant="body2" color="text.secondary">Zysk na rachunku (wartość − wpłaty): <b>{planningMoney(String(gain))}</b> — od tej kwoty (proporcjonalnie do wypłaty) liczony jest podatek.</Typography>}
    </>}
    {row.treatment === 'PPK' && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' }, gap: 1.5 }}>
      {([['own', 'Wpłaty własne'], ['employer', 'Wpłaty pracodawcy'], ['state', 'Dopłaty państwa']] as const).map(([k, label]) => <TextField key={k} size="small" label={`${label} (PLN)`} value={ppk[k]} onChange={(e) => setPpk({ ...ppk, [k]: e.target.value })} inputProps={{ inputMode: 'decimal' }} />)}
    </Box>}
    <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
      {result.taxMinor === null ? <Typography variant="body2">Uzupełnij dane, aby policzyć podatek.</Typography> : <>
        <Typography variant="body2" color="text.secondary">Podatek{row.treatment === 'IKZE' && row.exit.jointTaxMinor ? ' — rozliczenie indywidualne' : ''}</Typography>
        <Typography sx={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(result.taxMinor)}</Typography>
        {row.treatment === 'IKZE' && row.exit.jointTaxMinor && <><Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Podatek — rozliczenie wspólne z małżonkiem (dla pary)</Typography><Typography sx={{ fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(row.exit.jointTaxMinor)}</Typography></>}
        {result.otherDeductionsMinor !== '0' && <Typography variant="body2">Inne potrącenia (ZUS, dopłaty państwa): {planningMoney(result.otherDeductionsMinor)}</Typography>}
        {result.netMinor !== null && <Typography variant="body2">Na konto trafi ≈ {planningMoney(result.netMinor)}{row.treatment === 'IKZE' ? ' (indywidualnie; podatek dopłacasz w zeznaniu rocznym)' : ''}</Typography>}
        {row.treatment === 'STANDARD' && total !== null && <Typography variant="body2" sx={{ mt: 1 }}>PIT-38 za ten rok wzrósłby do ≈ {planningMoney(total)} (bez kompensaty strat z innych pozycji).</Typography>}
        {row.treatment !== 'STANDARD' && <Typography variant="body2" sx={{ mt: 1 }}>{row.treatment === 'IKZE' ? 'Ta kwota dochodzi do PIT według skali (PIT-36), nie do PIT-38.' : 'Ten podatek pobiera instytucja przy wypłacie — nie zwiększa PIT-38, który przy obecnym stanie wynosi ' + planningMoney(pit38TotalMinor) + '.'}</Typography>}
      </>}
    </Box>
    {result.notes.map((n) => <Alert key={n} severity="info">{n}</Alert>)}
  </Stack></DialogContent><DialogActions><Button onClick={onClose}>Zamknij</Button></DialogActions></Dialog>;
}
