// Pasek progów PIT (skala taka sama w 2026 i 2027): gdzie jest podstawa opodatkowania — indywidualnie i przy rozliczeniu wspólnym —
// oraz planer „co jeśli”: ile wyciągam z każdego IKE/IKZE, dopłata do IKZE, dodatkowy dochód. Liczone na bieżąco.
import { useState } from 'react';
import { Alert, Box, Chip, Slider, Stack, TextField, Typography, alpha, useTheme } from '@mui/material';
import { PIT_FREE_AMOUNT_MINOR, PIT_SCALE_2026, jointScaleTax, marginalRate, scaleTax } from '@shared/pitScale';
import { withdrawPlan } from '@shared/withdrawPlan';
import { parsePlanningMoney, planningMoney } from './TaxCalculatorPanel';

const T = PIT_SCALE_2026.thresholdMinor, FREE = PIT_FREE_AMOUNT_MINOR, T1 = T, FREE1 = FREE;
const max0 = (n: bigint) => (n > 0n ? n : 0n);
const money = (n: bigint) => planningMoney(String(n));
const signed = (n: bigint) => (n > 0n ? `+${money(n)}` : n < 0n ? `−${money(-n)}` : '0 zł');
const parse = (v: string): bigint => { try { return v.trim() ? BigInt(parsePlanningMoney(v)) : 0n; } catch { return 0n; } };
const zl = (minor: bigint) => Number(minor / 100n);

export type PensionAccount = { accountId: string; name: string; treatment: 'IKE' | 'IKZE'; valueMinor: string; contributionsMinor: string | null };
export type TaxBracketBarProps = {
  baseMinor: string | null;
  joint: { available: boolean; pairBaseMinor: string | null; partnerName: string | null } | undefined;
  accounts: PensionAccount[];
  ikzeLeftMinor: bigint;
  age: number | null;
  youth?: { exemptMinor: string; limitMinor: string; birthday26: string | null };
  year?: number;
};

export function TaxBracketBar({ baseMinor, joint, accounts, ikzeLeftMinor, age, youth, year }: TaxBracketBarProps): JSX.Element | null {
  const [extra, setExtra] = useState('');
  const [topUpZl, setTopUpZl] = useState(0);
  const [take, setTake] = useState<Record<string, number>>({});
  if (baseMinor === null) return <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>Pasek progów pojawi się po uzupełnieniu przychodów w ścieżce PIT.</Typography>;
  const base = BigInt(baseMinor);
  const topUp = BigInt(topUpZl) * 100n;
  const pairBase = joint?.available && joint.pairBaseMinor !== null ? BigInt(joint.pairBaseMinor) : null;
  const takeMinor = Object.fromEntries(Object.entries(take).map(([id, v]) => [id, BigInt(v) * 100n]));
  // Ulga dla młodych: dodatkowa pensja przed 26. urodzinami jest najpierw zwolniona do pozostałego limitu.
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  const youthActive = !!youth?.birthday26 && today <= youth.birthday26 && (!year || youth.birthday26 >= `${year}-01-01`);
  const youthLeft = youth ? max0(BigInt(youth.limitMinor) - BigInt(youth.exemptMinor)) : 0n;
  const extraRaw = parse(extra);
  const extraExempt = youthActive && extraRaw > 0n ? (extraRaw < youthLeft ? extraRaw : youthLeft) : 0n;
  const plan = withdrawPlan({ baseMinor: base, pairBaseMinor: pairBase, age, accounts, takeMinor, ikzeTopUpMinor: topUp, extraIncomeMinor: extraRaw - extraExempt });
  const { ikzeToScale, after, pairAfter, ikeTax, ikeUnknown, ikzeTaken, totalTaken } = plan;
  const ikeLines = plan.ike.map((l) => ({ a: { accountId: l.accountId, name: l.name }, amount: l.amountMinor, tax: l.taxMinor === null ? null : String(l.taxMinor) }));
  const ikzeTaxInd = plan.ikzeTaxIndividual, ikzeTaxJoint = plan.ikzeTaxJoint, roomTo32 = plan.roomTo32Minor;
  const partnerBase = pairBase === null ? null : max0(pairBase - base);
  const changed = after !== base;
  const scaleMax = [after, base, 16000000n].reduce((m, v) => (v > m ? v : m), 0n) * 115n / 100n;
  const pairScaleMax = pairAfter === null || pairBase === null ? 0n : [pairAfter, pairBase, 32000000n].reduce((m, v) => (v > m ? v : m), 0n) * 115n / 100n;
  const setAmount = (id: string, value: number) => setTake((t) => ({ ...t, [id]: Math.max(0, Math.round(value)) }));

  return <Box sx={{ mt: 2 }} data-tax-bracket>
    <Typography variant="subtitle2" component="h4">W którym progu jesteś</Typography>
    <Typography variant="body2" color="text.secondary">Skala {year}: do {money(FREE)} podatek 0 (kwota wolna), do {money(T)} — 12%, nadwyżka ponad {money(T)} — 32%. Ustaw kwoty w „Co jeśli”, a pasek i podatek przeliczą się od razu.</Typography>

    <Stack spacing={2.25} sx={{ mt: 1.75 }}>
      {youth && (BigInt(youth.exemptMinor) > 0n || youthActive) && <YouthStrip youth={youth} extraExempt={extraExempt} active={youthActive} />}
      <Variant title="Rozliczenie indywidualne" note="Próg 120 000 zł dotyczy tylko Twojego dochodu."
        before={base} after={after} scaleMax={scaleMax} taxBefore={scaleTax(base)} taxAfter={scaleTax(after)} changed={changed} />
      {pairBase !== null && pairAfter !== null && partnerBase !== null && <>
        <Variant title={`Rozliczenie wspólne z: ${joint?.partnerName ?? 'małżonek'}`} note={`Łączny dochód pary na wspólnej skali: kwota wolna ${money(FREE * 2n)}, próg 32% przy ${money(T * 2n)} (2 × 120 000 zł). Podatek jest dla pary.`}
          before={pairBase} after={pairAfter} scaleMax={pairScaleMax} factor={2n} taxBefore={jointScaleTax(pairBase)} taxAfter={jointScaleTax(pairAfter)} changed={changed} perPair />
        {(() => {
          const separate = scaleTax(after) + scaleTax(partnerBase), together = jointScaleTax(pairAfter), diff = separate - together;
          return <Typography variant="body2" sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }} data-joint-compare>
            Para osobno: <b>{money(separate)}</b> · wspólnie: <b>{money(together)}</b> → {diff > 0n ? <>wspólne rozliczenie taniej o <b>{money(diff)}</b></> : diff < 0n ? <>osobno taniej o <b>{money(-diff)}</b></> : 'bez różnicy'}.
          </Typography>;
        })()}
      </>}
    </Stack>

    <Box sx={{ mt: 2, p: 1.75, borderRadius: 2, border: 1, borderColor: 'divider' }} data-what-if>
      <Typography variant="body2" fontWeight={600}>Co jeśli…</Typography>
      <Stack spacing={2} sx={{ mt: 1 }}>
        {accounts.map((a) => {
          const value = BigInt(a.valueMinor), current = take[a.accountId] ?? 0, maxZl = zl(value);
          const scaleSensitive = a.treatment === 'IKZE' && ikzeToScale;
          const marks = scaleSensitive && roomTo32 > 0n && roomTo32 < value ? [{ value: zl(roomTo32), label: 'do progu 32%' }] : [];
          return <Box key={a.accountId} data-withdraw-account={a.treatment}>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
              <Typography variant="body2">wyciągnę z</Typography><Typography variant="body2" fontWeight={650}>{a.name}</Typography>
              <Chip size="small" color="success" label={a.treatment} /><Typography variant="caption" color="text.secondary">wartość {money(value)}</Typography>
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} gap={{ xs: 0.5, sm: 2.5 }} alignItems={{ sm: 'center' }} sx={{ mt: 0.5 }}>
              <Slider size="small" value={current} min={0} max={Math.max(maxZl, 1)} step={maxZl > 20000 ? 500 : 100} marks={marks} onChange={(_, v) => setAmount(a.accountId, v as number)} aria-label={`Kwota wypłaty z ${a.name}`} sx={{ flex: 1, maxWidth: 520, mb: marks.length ? 1.5 : 0 }} />
              <TextField size="small" label="kwota (PLN)" value={current ? String(current) : ''} onChange={(e) => setAmount(a.accountId, Math.min(maxZl, Number(e.target.value.replace(/\s/g, '').replace(',', '.')) || 0))} inputProps={{ inputMode: 'decimal', 'aria-label': `Kwota wypłaty z ${a.name} w złotych` }} sx={{ width: 150 }} />
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block">
              {a.treatment === 'IKE'
                ? (age !== null && age >= 60 ? 'Po 60. r.ż. (przy spełnionych warunkach) wypłata bez podatku.' : 'Podatek 19% od zysku przypadającego na tę kwotę pobiera instytucja. Nie zmienia paska ani PIT według skali. Zysk obejmuje wszystkie lata od założenia rachunku.')
                : scaleSensitive
                  ? 'Kwota dochodzi do dochodu według skali i przesuwa pasek. Uwaga: przed 65. r.ż. przepisy przewidują zwrot całego rachunku — kwota częściowa to wariant poglądowy, np. żeby zobaczyć, ile mieści się przed progiem 32%.'
                  : 'Po 65. r.ż.: 10% zryczałtowanego podatku od wypłaty, także w ratach. Nie zmienia paska.'}
            </Typography>
          </Box>;
        })}
        {!accounts.length && <Typography variant="caption" color="text.secondary">Brak rachunków IKE/IKZE z wyceną dla tej osoby — oznacz je w Ustawieniach → Konta.</Typography>}
        {ikzeLeftMinor > 0n && <Box>
          <Typography variant="body2">dopłacę do IKZE w tym roku: <b>{money(topUp)}</b> (z pozostałego limitu {money(ikzeLeftMinor)})</Typography>
          <Slider size="small" value={topUpZl} min={0} max={zl(ikzeLeftMinor)} step={100} onChange={(_, v) => setTopUpZl(v as number)} aria-label="Dopłata do IKZE" sx={{ maxWidth: 520 }} />
        </Box>}
        <TextField size="small" label="inny dodatkowy dochód według skali (PLN)" value={extra} onChange={(e) => setExtra(e.target.value)} inputProps={{ inputMode: 'decimal' }} helperText="np. premia, umowa zlecenia; zmniejszenie wpisz ze znakiem minus" sx={{ maxWidth: 360 }} />
      </Stack>

      {totalTaken > 0n && <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }} data-withdraw-summary>
        <Typography variant="body2" fontWeight={650}>Wyciągasz razem {money(totalTaken)}</Typography>
        <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.25, '& li': { fontSize: 14 } }}>
          {ikeLines.map((l) => <li key={l.a.accountId}>{l.a.name}: {money(l.amount)} → podatek {l.tax === null ? 'wymaga sumy wpłat (Symuluj w tabeli kont)' : money(BigInt(l.tax))} (pobiera instytucja)</li>)}
          {ikzeTaken > 0n && <li>IKZE: {money(ikzeTaken)} → {ikzeToScale ? <>wzrost PIT według skali o <b>{money(ikzeTaxInd)}</b> indywidualnie{ikzeTaxJoint !== null && <> · <b>{money(ikzeTaxJoint)}</b> przy rozliczeniu wspólnym (dla pary)</>}</> : <>podatek 10%: <b>{money(ikzeTaxInd)}</b></>}</li>}
        </Box>
        <Typography variant="body2" sx={{ mt: 0.75 }}>Podatek od wypłat razem: <b>{ikeUnknown ? 'co najmniej ' : ''}{money(ikeTax + ikzeTaxInd)}</b>{ikzeTaxJoint !== null && <> (wspólnie: {money(ikeTax + ikzeTaxJoint)})</>} · na rękę ≈ <b>{money(totalTaken - ikeTax - ikzeTaxInd)}</b> · efektywnie {((Number(ikeTax + ikzeTaxInd) / Number(totalTaken)) * 100).toFixed(1)}%</Typography>
        {ikzeToScale && ikzeTaken > 0n && <Typography variant="caption" color="text.secondary" display="block">Podatek z IKZE rozliczasz w zeznaniu rocznym (PIT-36); instytucja pobiera tylko zaliczkę.</Typography>}
      </Box>}
      {plan.partialIkze && <Alert severity="warning" sx={{ mt: 1.5 }}>Zwrot z IKZE przed 65. rokiem życia obejmuje cały rachunek — wariant częściowy pokazuje tylko, jak kwota przesuwa próg.</Alert>}
    </Box>
  </Box>;
}

function Variant({ title, note, before, after, scaleMax, taxBefore, taxAfter, changed, perPair, factor = 1n }: { title: string; note: string; before: bigint; after: bigint; scaleMax: bigint; taxBefore: bigint; taxAfter: bigint; changed: boolean; perPair?: boolean; factor?: bigint }): JSX.Element {
  const theme = useTheme();
  // Wariant wspólny: łączny dochód pary na skali z podwojonymi progami (to samo co 2 × podatek od połowy).
  const T = T1 * factor, FREE = FREE1 * factor;
  const pct = (n: bigint) => Math.min(100, Number(n * 10000n / (scaleMax || 1n)) / 100);
  const rate = marginalRate(after / factor);
  const over = after - T;
  const zones = [
    { from: 0n, to: FREE, label: '0%', color: theme.palette.text.disabled },
    { from: FREE, to: T, label: '12%', color: theme.palette.success.main },
    { from: T, to: scaleMax, label: '32%', color: theme.palette.warning.main }
  ];
  return <Box data-bracket-variant>
    <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap">
      <Typography variant="body2" fontWeight={650}>{title}</Typography>
      <Chip size="small" label={`stawka krańcowa ${rate}%`} sx={{ bgcolor: alpha(rate === 32 ? theme.palette.warning.main : rate === 12 ? theme.palette.success.main : theme.palette.text.disabled, 0.16), fontWeight: 600 }} />
    </Stack>
    <Box sx={{ position: 'relative', mt: 3.25, mb: 5 }} role="img" aria-label={`${title}: podstawa ${money(after)}, próg 32% ${over > 0n ? `przekroczony o ${money(over)}` : `za ${money(-over)}`}`}>
      <Box sx={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden' }}>
        {zones.map((z) => <Box key={z.label} sx={{ width: `${pct(z.to) - pct(z.from)}%`, bgcolor: alpha(z.color, 0.22), borderRight: z.label !== '32%' ? `2px solid ${theme.palette.background.paper}` : 'none' }} />)}
      </Box>
      <Box sx={{ position: 'absolute', top: 0, left: 0, height: 14, width: `${pct(after)}%`, borderRadius: 7, transition: 'width .25s ease', background: (() => { const w = Math.max(pct(after), 0.01), f = pct(FREE) / w * 100, t = pct(T) / w * 100; return `linear-gradient(90deg, ${theme.palette.text.disabled} ${f}%, ${alpha(theme.palette.success.main, 0.8)} ${f}% ${t}%, ${theme.palette.warning.main} ${t}%)`; })() }} />
      <Box aria-hidden sx={{ position: 'absolute', top: -3, left: `${pct(T)}%`, width: 2, height: 20, bgcolor: 'text.primary', opacity: 0.5, transform: 'translateX(-1px)' }} />
      {changed && <Box aria-hidden sx={{ position: 'absolute', top: -4, left: `${pct(before)}%`, width: 2, height: 22, bgcolor: 'text.secondary', opacity: 0.6, transform: 'translateX(-1px)' }} />}
      <Box aria-hidden sx={{ position: 'absolute', bottom: 18, left: `${pct(after)}%`, transform: pct(after) < 8 ? 'translateX(-4px)' : pct(after) > 92 ? 'translateX(calc(-100% + 4px))' : 'translateX(-50%)', transition: 'left .25s ease', whiteSpace: 'nowrap' }}><Typography variant="caption" fontWeight={700}>{money(after)}</Typography></Box>
      {zones.map((z) => <Typography key={z.label} aria-hidden variant="caption" color="text.secondary" sx={{ position: 'absolute', top: 16, left: `${(pct(z.from) + pct(z.to)) / 2}%`, transform: 'translateX(-50%)' }}>{z.label}</Typography>)}
      <Typography aria-hidden variant="caption" color="text.secondary" sx={{ position: 'absolute', top: 36, left: `${pct(T)}%`, transform: 'translateX(-50%)', whiteSpace: 'nowrap', fontWeight: 600 }}>próg {money(T)}</Typography>
    </Box>
    <Typography variant="body2" sx={{ mt: 1.5 }}>
      {over > 0n
        ? <>Próg 32% przekroczony o <b>{money(over)}</b>{perPair ? ' (łączny dochód pary)' : ''} — od tej nadwyżki płacicie 32%.</>
        : <>Do progu 32% brakuje <b>{money(-over)}</b>{perPair ? ' (łączny dochód pary)' : ''}.</>}
      {' '}Podatek{perPair ? ' pary' : ''}: <b>{money(taxAfter)}</b>{changed && <> (teraz {money(taxBefore)}, zmiana <b style={{ color: taxAfter > taxBefore ? theme.palette.error.main : theme.palette.success.main }}>{signed(taxAfter - taxBefore)}</b>)</>}.
    </Typography>
    <Typography variant="caption" color="text.secondary">{note}</Typography>
  </Box>;
}

/** Ulga dla młodych: ile przychodu jest zwolnione (poza skalą) i ile limitu zostało. */
function YouthStrip({ youth, extraExempt, active }: { youth: { exemptMinor: string; limitMinor: string; birthday26: string | null }; extraExempt: bigint; active: boolean }): JSX.Element {
  const theme = useTheme();
  const limit = BigInt(youth.limitMinor), used = BigInt(youth.exemptMinor) + extraExempt;
  const pct = (n: bigint) => Math.min(100, Number(n * 10000n / (limit || 1n)) / 100);
  const date = youth.birthday26 ? new Date(`${youth.birthday26}T12:00:00Z`).toLocaleDateString('pl-PL') : '';
  return <Box data-youth-strip sx={{ p: 1.5, borderRadius: 2, bgcolor: alpha(theme.palette.info.main, 0.08) }}>
    <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap"><Typography variant="body2" fontWeight={650}>Ulga dla młodych{date ? ` — do ${date}` : ''}</Typography><Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>zwolnione <b>{money(used)}</b> z {money(limit)}</Typography></Stack>
    <Box sx={{ position: 'relative', height: 10, borderRadius: 5, mt: 0.75, bgcolor: alpha(theme.palette.info.main, 0.18), overflow: 'hidden' }}><Box sx={{ position: 'absolute', inset: 0, width: `${pct(used)}%`, bgcolor: theme.palette.info.main, transition: 'width .25s ease' }} /></Box>
    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.75 }}>Przychód z pracy i zleceń do dnia 26. urodzin, do {money(limit)} w roku, jest zwolniony — nie wchodzi do skali poniżej. Pasek pokazuje tylko opodatkowaną część dochodu.{active ? ' Dodatkowy dochód w „Co jeśli” najpierw wykorzystuje pozostały limit ulgi.' : ''}{extraExempt > 0n ? ` Z dodatkowego dochodu zwolnione: ${money(extraExempt)}.` : ''}</Typography>
  </Box>;
}
