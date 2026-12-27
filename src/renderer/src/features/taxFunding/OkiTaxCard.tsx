// Karta „OKI — podatek od wartości aktywów”: szacunek, ostrzeżenia, przypisanie aktywów do kwoty wolnej i stawka roku.
import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@main/ipc/router';
import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Divider, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { trpc } from '../../trpc';
import { okiRateFromReference, okiYearParams, type OkiAssetGroup, type OkiGroup } from '@shared/okiRules';
import { inputMoney, parsePlanningMoney, planningMoney } from './TaxCalculatorPanel';
import { TaxDisclosure } from './TaxDisclosure';
import { Tile } from './TaxTile';

type Oki = NonNullable<inferRouterOutputs<AppRouter>['taxFunding']['accountTaxBreakdown']['oki']>;
type OkiAsset = Oki['assets'][number];

const GROUP: Record<OkiGroup, string> = {
  QUALIFIED: 'Kwota wolna do 100 000 zł', SAVINGS: 'Oszczędnościowe (do 25 000 zł)', EXCLUDED: 'Bez kwoty wolnej', UNKNOWN: 'Do ustalenia'
};
const AUTO = 'AUTO';
const pct = (bps: number) => `${(bps / 100).toLocaleString('pl-PL', { minimumFractionDigits: 2 })}%`;
const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
/** „4,25” → 425. Null, gdy to nie jest procent z najwyżej dwoma miejscami. */
export const parsePercentBps = (value: string): number | null => {
  const m = value.trim().replace('%', '').trim().replace(',', '.').match(/^(\d{1,2})(?:\.(\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
};

export function OkiTaxCard({ oki }: { oki: Oki }): JSX.Element {
  const e = oki.estimate, low = oki.lowEstimate;
  const due = e ? `zeznanie i zapłata ${day(e.dueFrom)}–${day(e.dueTo)}.${e.dueTo.slice(0, 4)}` : 'uzupełnij wartość rachunku';
  const range = low?.taxMinor != null && low.taxMinor !== e?.taxMinor ? `od ${planningMoney(low.taxMinor)}, gdy nieustalone aktywa mają kwotę wolną; ` : '';
  const zl = (minor: string) => (Number(minor) / 100).toLocaleString('pl-PL');
  return <Card variant="outlined" data-oki-estimate><CardContent sx={{ p: 2.5, '&:last-child': { pb: 2.5 } }}>
    <Typography fontWeight={650}>OKI — podatek od wartości aktywów za {oki.year} r.</Typography>
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(190px,100%),1fr))', gap: 1.5, mt: 1.5 }}>
      <Tile label="Wartość OKI teraz" value={oki.valueMinor} caption="wszystkie OKI tej osoby" />
      <Tile label="Średnia w roku (podstawa)" value={oki.averageMinor} caption={oki.valuationsInYear ? `z ${oki.valuationsInYear} wycen w roku, reszta szacowana` : 'szacunek z obecnej wartości'} />
      <Tile label="Ponad kwotę wolną" value={e?.taxableMinor ?? null} caption={`kwota wolna ${zl(oki.exemption.totalMinor)} zł (oszczędnościowe do ${zl(oki.exemption.savingsMinor)} zł)${oki.groups && oki.groups.excludedMinor !== '0' ? `; bez niej: ${planningMoney(oki.groups.excludedMinor)}` : ''}`} />
      <Tile label={`Podatek${e?.rateBps ? ` (${pct(e.rateBps)})` : ''}`} value={e?.taxMinor ?? null} caption={`${range}${due}`} strong />
    </Box>
    {oki.warnings.map((w) => <Alert key={w} severity="warning" sx={{ mt: 1.5 }}>{w}</Alert>)}
    {oki.rate.source !== 'ACT' && <OkiYearForm key={oki.year} oki={oki} />}
    {!!oki.assets.length && <Box sx={{ mt: 1.5 }}><TaxDisclosure title="Które aktywa mają kwotę wolną" defaultExpanded={!!oki.groups && oki.groups.unknownMinor !== '0'} description="Decyduje rodzaj aktywa, a nie samo konto. Przy funduszach i ETF-ach sprawdź politykę inwestycyjną."><OkiAssets assets={oki.assets} /></TaxDisclosure></Box>}
    {[oki.note, ...(e?.notes ?? [])].map((n) => <Typography key={n} variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>{n}</Typography>)}
  </CardContent></Card>;
}

function OkiAssets({ assets }: { assets: OkiAsset[] }): JSX.Element {
  const utils = trpc.useUtils();
  const save = trpc.taxFunding.saveOkiAssetGroup.useMutation({ onSuccess: () => utils.taxFunding.accountTaxBreakdown.invalidate() });
  const choose = (asset: OkiAsset, value: string) => save.mutate({ instrumentId: asset.key, group: value === AUTO ? null : value as OkiAssetGroup });
  return <Stack spacing={1}>
    {save.error && <Alert severity="error">{save.error.message}</Alert>}
    <Stack component="ul" aria-label="Aktywa na OKI i kwota wolna" sx={{ listStyle: 'none', m: 0, p: 0 }} divider={<Divider component="li" />}>{assets.map((a) => <Box component="li" key={a.key} sx={{ py: 1.25, display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'minmax(0,1fr) minmax(0,220px)' }, gap: 1, alignItems: 'center' }}>
      <Box><Typography variant="body2" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{a.name}</Typography><Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>{planningMoney(a.valueMinor)}</Typography></Box>
      {a.editable
        ? <TextField select size="small" fullWidth value={a.source === 'USER' ? a.group : AUTO} disabled={save.isLoading} onChange={(ev) => choose(a, ev.target.value)} SelectProps={{ SelectDisplayProps: { 'aria-label': `Kwota wolna: ${a.name}` } }}>
          <MenuItem value={AUTO}>{a.source === 'USER' ? 'Automatycznie' : `Automatycznie: ${GROUP[a.group]}`}</MenuItem>
          {(['QUALIFIED', 'SAVINGS', 'EXCLUDED'] as const).map((g) => <MenuItem key={g} value={g}>{GROUP[g]}</MenuItem>)}
        </TextField>
        : <Typography variant="body2">{GROUP[a.group]}</Typography>}
    </Box>)}</Stack>
    <Typography variant="caption" color="text.secondary">Kwotę wolną mają m.in. akcje spółek z kapitałem zakładowym w złotych, obligacje w złotych, gotówka w złotych oraz fundusze i ETF-y, które co najmniej w 70% inwestują w takie aktywa (art. 26 ustawy). Akcje zagraniczne jej nie mają.</Typography>
  </Stack>;
}

/** Stawka po 2027 r.: wpisuje ją użytkownik, bo aplikacja nie zgaduje przyszłej stopy NBP. */
function OkiYearForm({ oki }: { oki: Oki }): JSX.Element {
  const utils = trpc.useUtils();
  const saved = oki.rate.params;
  const percent = (bps: number | null | undefined) => (bps == null ? '' : pct(bps).replace('%', ''));
  const [reference, setReference] = useState(percent(saved?.referenceRateBps));
  const [official, setOfficial] = useState(percent(saved?.officialRateBps));
  const [exemption, setExemption] = useState(saved?.exemptionMinor ? inputMoney(saved.exemptionMinor) : '');
  const [savings, setSavings] = useState(saved?.savingsExemptionMinor ? inputMoney(saved.savingsExemptionMinor) : '');
  const [error, setError] = useState('');
  const save = trpc.taxFunding.saveOkiYearParams.useMutation({ onSuccess: () => utils.taxFunding.accountTaxBreakdown.invalidate() });
  const referenceBps = parsePercentBps(reference);
  const submit = () => {
    const rate = (value: string) => { if (!value.trim()) return null; const bps = parsePercentBps(value); if (bps === null) throw new Error('percent'); return bps; };
    try {
      const params = okiYearParams.parse({ referenceRateBps: rate(reference), officialRateBps: rate(official), exemptionMinor: exemption.trim() ? parsePlanningMoney(exemption) : null, savingsExemptionMinor: savings.trim() ? parsePlanningMoney(savings) : null });
      setError(''); save.mutate({ year: oki.year, params });
    } catch { setError('Sprawdź liczby: procent z najwyżej dwoma miejscami (np. 4,25), stawka od 0,10%, kwoty nieujemne.'); }
  };
  return <Stack spacing={1.25} sx={{ mt: 1.5 }} data-oki-year-params>
    <Typography variant="body2">Stawka na {oki.year} r. to 19% stopy referencyjnej NBP z 31.10.{oki.year - 1}, najmniej 0,10%. Wpisz stopę albo gotową stawkę z Monitora Polskiego.</Typography>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5} flexWrap="wrap" useFlexGap>
      <TextField size="small" label={`Stopa NBP z 31.10.${oki.year - 1} (%)`} value={reference} onChange={(e) => setReference(e.target.value)} helperText={referenceBps === null ? ' ' : `daje stawkę ${pct(okiRateFromReference(referenceBps))}`} inputProps={{ inputMode: 'decimal' }} />
      <TextField size="small" label="Stawka z Monitora (%)" value={official} onChange={(e) => setOfficial(e.target.value)} helperText="ma pierwszeństwo" inputProps={{ inputMode: 'decimal' }} />
      {oki.year >= 2030 && <><TextField size="small" label="Kwota wolna (PLN)" value={exemption} onChange={(e) => setExemption(e.target.value)} inputProps={{ inputMode: 'decimal' }} /><TextField size="small" label="W tym oszczędnościowe (PLN)" value={savings} onChange={(e) => setSavings(e.target.value)} inputProps={{ inputMode: 'decimal' }} /></>}
      <Button variant="outlined" disabled={save.isLoading} onClick={submit} sx={{ alignSelf: 'flex-start' }}>Zapisz i przelicz</Button>
    </Stack>
    {(error || save.error) && <Alert severity="error">{error || save.error?.message}</Alert>}
  </Stack>;
}
