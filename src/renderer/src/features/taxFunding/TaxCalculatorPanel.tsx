import { useEffect, useState } from 'react';
import { Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Link, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { trpc } from '../../trpc';
import { formatMoney } from '../../lib/format';
import { annualDefaults, annualTaxInput, type AnnualTaxInput } from '@shared/taxPlanning';
import { ReportExportButtons } from '../reports/ReportExportButtons';
import { AmountExplanation } from './AmountExplanation';
import { TaxDisclosure } from './TaxDisclosure';
import { CHILD_RELIEF_ASSUMED, CHILD_RELIEF_COUNTED, CHILD_RELIEF_DETAILS, CHILD_RELIEF_NOT_COUNTED } from '@shared/childRelief';

export const planningMoney = (value: string | null | undefined) => value == null ? 'Brak wyliczenia' : formatMoney({ amountMinor: value, currency: 'PLN' });
export const inputMoney = (value: string) => { const n = BigInt(value), a = n < 0n ? -n : n; return `${n < 0n ? '-' : ''}${a / 100n},${(a % 100n).toString().padStart(2, '0')}`; };
export const parsePlanningMoney = (value: string): string => {
  const m = value.trim().replace(/\s/g, '').replace(',', '.').match(/^(\d{1,14})(?:\.(\d{0,2}))?$/);
  if (!m) throw new Error('Podaj nieujemną kwotę z najwyżej dwoma miejscami po przecinku.');
  return String(BigInt(m[1]!) * 100n + BigInt((m[2] ?? '').padEnd(2, '0')));
};

export function TaxCalculatorPanel({ year, focusPersonId, preferredForm }: { year: number; focusPersonId?: string; preferredForm?: 'PIT36' | 'PIT37' }) {
  const report = trpc.taxFunding.taxReport.useQuery({ year });
  const [edit, setEdit] = useState<AnnualTaxInput | null>(null);
  const utils = trpc.useContext();
  const r = report.data;
  const [focused, setFocused] = useState(false);
  const editSettings = (personId: string) => { const stored = r?.settings.find(s => s.personId === personId) ?? annualDefaults(personId, year); return stored.returnForm === 'AUTO' && preferredForm ? { ...stored, returnForm: preferredForm } : stored; };
  useEffect(() => {
    if (!focused && focusPersonId && r?.people.some(p => p.personId === focusPersonId)) { setEdit(editSettings(focusPersonId)); setFocused(true); }
  }, [focusPersonId, focused, r, year, preferredForm]);
  return <Stack spacing={2}>
    <Typography variant="body2" color="text.secondary">Szacunek PIT-36 / PIT-37, nie gotowe zeznanie. PIT-38 rozliczamy osobno.</Typography>
    {report.isError && <Alert severity="error" action={<Button onClick={() => void report.refetch()}>Ponów</Button>}>{report.error.message}</Alert>}
    {report.isLoading && <Typography>Wczytywanie obliczeń…</Typography>}
    {r && <>
      {!!r.excludedDependents.length && <Alert severity="warning">Nie rozliczamy dochodów osób: {r.excludedDependents.map(p => p.name).join(', ')}. Liczymy je tylko jako dzieci do ulgi. {CHILD_RELIEF_ASSUMED}</Alert>}
      {r.children.count > 0 && !r.children.eligible && <Alert severity="info">Ulga na dzieci nie jest naliczona. {r.children.reason}</Alert>}
      {(r.people.length > 1 || r.joint.requested) && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: r.joint.requested ? 'repeat(3,minmax(0,1fr))' : 'minmax(0,1fr)' }, gap: 2 }}>
        {[['PIT indywidualny dorosłych łącznie', r.individualTotalMinor], ...(r.joint.requested ? [['PIT wspólny wybranej pary', r.joint.taxMinor], ['Różnica dla tej pary', r.joint.benefitMinor]] : [])].map(([title, value]) => <Card key={title} variant="outlined"><CardContent><Typography variant="body2" color="text.secondary">{title}</Typography><Typography variant="h6" mt={1}>{planningMoney(value)}</Typography></CardContent></Card>)}
      </Box>}
      {!r.people.length && <Alert severity="warning">Najpierw dodaj osoby i przychody w odpowiednich zakładkach.</Alert>}
      {r.people.map(person => <Card key={person.personId} variant="outlined"><CardHeader title={person.name} subheader={person.status === 'INCOMPLETE' ? 'Dane niepełne — podatek nie został obliczony' : 'Szacunek według podanych danych'} action={<Button onClick={() => setEdit(editSettings(person.personId))}>Ustawienia roczne</Button>} /><CardContent><Stack spacing={2}>
        {preferredForm && person.form.replace('-', '') !== preferredForm && <Alert severity="warning">Wybrano ścieżkę {preferredForm.replace('PIT', 'PIT-')}, ale dane tej osoby wskazują {person.form}. Sprawdź formularz i źródła w ustawieniach rocznych. Nie pomijamy dochodów przy zmianie ścieżki.</Alert>}
        <Typography variant="body2">Formularz w zadeklarowanym zakresie: {person.form}. Wybór nie jest potwierdzeniem kompletności całego zeznania.</Typography>
        {!!person.errors.length && <Alert severity="warning"><Typography variant="body2" fontWeight={500} sx={{ mb: .5 }}>Uzupełnij dane, aby obliczyć podatek</Typography><Box component="ul" sx={{ m: 0, pl: 2 }}>{person.errors.map(message => <li key={message}><Typography variant="body2">{message}</Typography></li>)}</Box></Alert>}
        {!!person.warnings.length && <TaxDisclosure title="Uwagi do tego wyliczenia" count={person.warnings.length}><Stack spacing={1}>{person.warnings.map(message => <Typography key={message} variant="body2">{message}</Typography>)}</Stack></TaxDisclosure>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 3, py: 2, borderTop: '1px solid', borderBottom: '1px solid', borderColor: 'divider' }}>
          <Box><Typography variant="body2" color="text.secondary">Podatek należny</Typography><Typography sx={{ mt: .5, fontSize: { xs: 24, md: 28 }, lineHeight: 1.3, fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{planningMoney(person.taxMinor)}</Typography></Box>
          <Box><Typography variant="body2" color="text.secondary">{person.refundMinor == null ? 'Zwrot lub dopłata' : BigInt(person.refundMinor) >= 0n ? 'Przewidywany zwrot' : 'Przewidywana dopłata'}</Typography><Typography sx={{ mt: .5, fontSize: { xs: 24, md: 28 }, lineHeight: 1.3, fontWeight: 500, color: person.refundMinor == null ? 'text.secondary' : BigInt(person.refundMinor) < 0n ? 'error.main' : BigInt(person.refundMinor) > 0n ? 'success.main' : 'text.primary', fontVariantNumeric: 'tabular-nums' }}>{person.refundMinor == null ? 'Brak wyliczenia' : planningMoney(String(BigInt(person.refundMinor) < 0n ? -BigInt(person.refundMinor) : BigInt(person.refundMinor)))}</Typography></Box>
        </Box>
        <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' }, columnGap: 4, rowGap: 1.5, m: 0 }}>
          {[['Przychód', person.revenueMinor], ['Zwolnienie dla młodych', person.exemptionMinor], ['Podstawa po odliczeniach', person.baseMinor], ['Pobrane zaliczki', person.advancesMinor], ['Odliczenie IKZE', person.ikzeDeductionMinor], ['Korzyść IKZE indywidualnie', person.ikzeBenefitMinor], ...(BigInt(person.childCreditMinor) > 0n ? [['Ulga na dzieci', person.childCreditMinor]] : [])].map(([title, value]) => <Box key={title} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}><Typography component="dt" variant="body2" color="text.secondary">{title}</Typography><Typography component="dd" variant="body2" sx={{ m: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{planningMoney(value)}</Typography></Box>)}
        </Box>
        <AmountExplanation capturedAt={r.calculatedAt} rule={`Reguły ${r.rules?.version ?? 'niedostępne dla tego roku'}, silnik ${r.rules?.engineVersion ?? 'brak'}. Zwrot lub dopłata to pobrane zaliczki minus podatek należny${BigInt(person.childRefundMinor) > 0n ? ', plus zwrot niewykorzystanej ulgi na dzieci' : ''}.`} rows={[
          ['Przychód', person.revenueMinor, 'Suma zapisanych wypłat przypisanych tej osobie w wybranym roku; dokument kontrolny nie zwiększa tej sumy.'],
          ['Zwolnienie dla młodych', person.exemptionMinor, 'Według ustawień rocznych, dat otrzymania, wieku, rodzaju źródła i wspólnego limitu; nie według dzisiejszego wieku.'],
          ['Koszty', person.costsMinor, 'Wpisane koszty źródeł lub jawne roczne nadpisanie; ograniczenia wyjaśniono w ostrzeżeniach.'],
          ['Składki społeczne', person.socialMinor, 'Składki do odliczenia z wpisów lub ustawień rocznych, z kontrolą przychodu zwolnionego.'],
          ['Odliczenie IKZE', person.ikzeDeductionMinor, 'Potwierdzona własna wpłata, ograniczona obsługiwanym limitem i dostępnym dochodem.'],
          ['Podstawa', person.baseMinor, 'Przychód minus zwolnienie, koszty, składki i IKZE, z zaokrągleniem podstawy.'],
          ...(BigInt(person.childCreditMinor) > 0n ? [
            ['Podatek przed ulgą na dzieci', person.taxBeforeChildMinor, 'Skala w obsługiwanym zakresie i zaokrąglenie końcowe.'],
            ['Ulga na dzieci', person.childCreditMinor, `${CHILD_RELIEF_COUNTED} Najpierw odejmujemy ją osobie z wyższym podatkiem.`]
          ] satisfies Array<[string, string | null, string]> : []),
          ['Podatek', person.taxMinor, BigInt(person.childCreditMinor) > 0n ? 'Podatek po odjęciu ulgi na dzieci, nie mniej niż zero.' : 'Skala w obsługiwanym zakresie i zaokrąglenie końcowe. Przy brakach nie pokazujemy zera.'],
          ...(BigInt(person.childRefundMinor) > 0n ? [['Zwrot niewykorzystanej ulgi', person.childRefundMinor, 'Część ulgi na dzieci ponad podatek, do wysokości zapłaconych składek.']] satisfies Array<[string, string | null, string]> : []),
          ['Zaliczki', person.advancesMinor, 'Suma pobranych zaliczek z wpisów, a nie wpłat netto na konto.'],
          ['Zwrot (+) / dopłata (−)', person.refundMinor, `Zaliczki minus podatek${BigInt(person.childRefundMinor) > 0n ? ' plus zwrot niewykorzystanej ulgi na dzieci' : ''}. Znak minus oznacza potrzebę dopłaty.`],
          ['Korzyść IKZE', person.ikzeBenefitMinor, 'Różnica między szacowanym podatkiem przed i po odliczeniu IKZE. To nie dodatkowa wypłata.']
        ]} sources={r.inputs.filter(i => i.personId === person.personId).map(i => ({ id: i.id, date: i.receivedOn, description: `${i.evidence === 'DOCUMENT' ? 'Dane z dokumentu' : i.evidence === 'ESTIMATE' ? 'Prognoza' : 'Wpis ręczny'} · ${i.note || 'Nie podano nazwy dokumentu'} · przychód ${planningMoney(i.revenueMinor)}` }))} limitations={`Szacunek zależy od kompletności danych i potwierdzonego zakresu. ${CHILD_RELIEF_NOT_COUNTED} Pozostałych nieobsługiwanych sytuacji też tu nie doliczamy.`} />
        <Accordion disableGutters><AccordionSummary expandIcon={<ExpandMoreIcon />}>Pokaż obliczenia</AccordionSummary><AccordionDetails><Stack spacing={1}>
          <Typography variant="body2">Przychód minus zwolnienie, koszty ({planningMoney(person.costsMinor)}) i składki do odliczenia ({planningMoney(person.socialMinor)}), następnie IKZE. Podstawa i końcowy podatek są zaokrąglane do pełnych złotych.</Typography>
          <Box sx={{ overflowX: 'auto' }}><Table size="small"><TableHead><TableRow>{['Otrzymano', 'Przychód', 'Zwolnione', 'Opodatkowane'].map(t => <TableCell key={t}>{t}</TableCell>)}</TableRow></TableHead><TableBody>{person.lines.map(line => <TableRow key={line.id}><TableCell>{line.date}</TableCell>{[line.revenueMinor, line.youthExemptMinor, line.taxableRevenueMinor].map((value, i) => <TableCell align="right" key={i}>{planningMoney(value)}</TableCell>)}</TableRow>)}</TableBody></Table></Box>
        </Stack></AccordionDetails></Accordion>
      </Stack></CardContent></Card>)}
      {r.joint.requested && <Card variant="outlined"><CardHeader title="Wspólne rozliczenie wskazanej pary" subheader={r.people.filter(p => r.joint.personIds.includes(p.personId)).map(p => p.name).join(' i ')} /><CardContent><Stack spacing={1}>
        <Typography variant="body2">Formularz dla zadeklarowanych źródeł obojga osób: {r.joint.form}.</Typography>
        {r.joint.errors.map(message => <Alert key={message} severity="warning">{message}</Alert>)}
        <Typography>Zwrot (+) / dopłata (−) wspólnie: {planningMoney(r.joint.refundMinor)}</Typography>
        {r.joint.taxMinor !== null && <Typography variant="body2">Podatek to dwukrotność podatku od połowy łącznej podstawy ({planningMoney(r.joint.halfBaseMinor)}){BigInt(r.joint.childCreditMinor) > 0n ? `, pomniejszona o ulgę na dzieci. Ulga razem ze zwrotem niewykorzystanej części: ${planningMoney(r.joint.childCreditMinor)}` : ''}. Wynik zależy od prawidłowego potwierdzenia uprawnień i kompletności danych obu osób.</Typography>}
      </Stack></CardContent></Card>}
      <ReportExportButtons baseName={`pit-szacunek-${year}`} headers={['Osoba', 'Status', 'Przychód PLN', 'Zwolnienie PLN', 'Podstawa PLN', 'PIT PLN', 'Zwrot/dopłata PLN', 'Reguły']} rows={r.people.map(p => [p.name, p.status === 'INCOMPLETE' ? 'Niepełne' : 'Szacunek', inputMoney(p.revenueMinor), inputMoney(p.exemptionMinor), inputMoney(p.baseMinor), p.taxMinor === null ? 'Brak wyliczenia' : inputMoney(p.taxMinor), p.refundMinor === null ? 'Brak wyliczenia' : planningMoney(p.refundMinor), r.rules?.version ?? 'Brak reguł'])} />
      <TaxDisclosure title="Zakres kalkulatora i ograniczenia"><Typography variant="body2">PIT-36 / PIT-37 według skali za {year} — szacunek, nie gotowe zeznanie. Obsługujemy etat, kwalifikowane zlecenie, potwierdzone krajowe dochody według skali bez płatnika oraz zwrot IKZE. PIT-38 i opodatkowane ryczałtowo zyski IKE są osobno. {CHILD_RELIEF_DETAILS.join(' ')} Działalność, zagranica i pozostałe ulgi odliczane od podatku wymagają odrębnego rozliczenia.</Typography></TaxDisclosure>
      {r.rules && <Accordion><AccordionSummary expandIcon={<ExpandMoreIcon />}>Reguły, źródła i ograniczenia</AccordionSummary><AccordionDetails><Stack spacing={1}><Typography variant="body2">{r.rules.scope}</Typography><Typography variant="caption">Wersja {r.rules.version}; sprawdzenie źródeł: {r.rules.checkedAt}. Silnik: {r.rules.engineVersion}.</Typography>{r.rules.sources.map(source => <Link key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</Link>)}<Typography variant="caption" sx={{ overflowWrap: 'anywhere' }}>Identyfikator reguł: {r.rules.checksum}</Typography></Stack></AccordionDetails></Accordion>}
    </>}
    {edit && <AnnualForm key={`${edit.personId}-${edit.taxYear}`} initial={edit} name={r?.people.find(p => p.personId === edit.personId)?.name ?? ''} onClose={() => setEdit(null)} onSaved={async () => { await utils.taxFunding.taxReport.invalidate(); await utils.taxFunding.journey.invalidate(); }} />}
  </Stack>;
}

function AnnualForm({ initial, name, onClose, onSaved }: { initial: AnnualTaxInput; name: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState(initial), [error, setError] = useState('');
  const [amounts, setAmounts] = useState({ eligibleCostsMinor: initial.eligibleCostsMinor === null ? '' : inputMoney(initial.eligibleCostsMinor), deductibleSocialMinor: initial.deductibleSocialMinor === null ? '' : inputMoney(initial.deductibleSocialMinor), ikzeMinor: inputMoney(initial.ikzeMinor) });
  const save = trpc.taxFunding.saveAnnual.useMutation({ onSuccess: async () => { await onSaved(); onClose(); } });
  const checks: Array<[keyof Pick<AnnualTaxInput, 'incomeComplete' | 'noIncome' | 'scopeConfirmed' | 'jointConditionsConfirmed' | 'qualifiedMandateConfirmed' | 'ikzeConfirmed'>, string]> = [
    ['incomeComplete', 'Dane obejmują cały rok, w tym wyraźnie oznaczone prognozy brakujących wypłat.'],
    ['noIncome', 'Potwierdzam brak przychodów za ten rok (tylko gdy nie ma wpisów przychodów).'],
    ['scopeConfirmed', 'Obejmuje mnie polska skala podatkowa i tylko obsługiwane źródła. Nie mam działalności, 50% kosztów autorskich, dochodów zagranicznych, innych ulg ani innych zwolnień PIT-0. Sprawdziłem, że łączne dochody istotne dla daniny solidarnościowej (także z PIT-38) nie przekraczają 1 mln zł. Kwoty kosztów i składek podałem prawidłowo.'],
    ['jointConditionsConfirmed', 'Sprawdziłem warunki wspólnego rozliczenia: małżeństwo i wspólność do końca roku, polska rezydencja oraz brak form opodatkowania i innych okoliczności wyłączających to prawo.'],
    ['qualifiedMandateConfirmed', 'Moje zlecenia są rozliczane według skali; przy korzystaniu z ulgi dla młodych spełniają ustawowe warunki tej ulgi.'],
    ['ikzeConfirmed', 'Kwota IKZE dotyczy moich udokumentowanych wpłat w tym roku, nieodliczonych w inny sposób. Nie prowadzę działalności gospodarczej.']
  ];
  return <Dialog open onClose={() => !save.isLoading && onClose()} fullWidth maxWidth="md"><DialogTitle>{name} — ustawienia {initial.taxYear}</DialogTitle><DialogContent><Stack spacing={2} pt={1}>
    <Alert severity="info">Potwierdzenia są danymi wejściowymi użytkownika, nie opinią podatkową aplikacji. Jeśli któryś warunek jest niepewny, pozostaw go niezaznaczony.</Alert>
    <TextField select label="Formularz według skali" value={draft.returnForm} onChange={e => setDraft({ ...draft, returnForm: e.target.value as AnnualTaxInput['returnForm'] })}><MenuItem value="AUTO">Podpowiedz według wpisanych źródeł</MenuItem><MenuItem value="PIT36">PIT-36</MenuItem><MenuItem value="PIT37">PIT-37</MenuItem></TextField>
    <Alert severity="info">PIT-36 dotyczy m.in. dochodów według skali bez płatnika, działalności na skali i niektórych dochodów zagranicznych. Dwie ostatnie grupy są poza zakresem obliczeń aplikacji. Przy rozliczeniu wspólnym sprawdź sytuację obojga małżonków. Wcześniejszy zwrot IKZE jest dochodem według skali; wypłata po spełnieniu warunków emerytalnych ma inny podatek.</Alert>
    <FormControlLabel control={<Checkbox checked={draft.domesticScaleConfirmed} onChange={e => setDraft({ ...draft, domesticScaleConfirmed: e.target.checked })} />} label="Dodatkowe przychody prawidłowo zakwalifikowano do krajowej skali. Nie stosuję do nich automatycznie ulgi dla młodych." />
    <FormControlLabel control={<Checkbox checked={draft.exclusionsConfirmed} onChange={e => setDraft({ ...draft, exclusionsConfirmed: e.target.checked })} />} label="Brak działalności, zagranicy, doliczeń dochodów dzieci, szczególnych zwolnień i innych przypadków wymagających odrębnej kalkulacji PIT-36." />
    {checks.map(([key, label]) => <FormControlLabel key={key} sx={{ alignItems: 'flex-start', m: 0 }} control={<Checkbox checked={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.checked })} />} label={label} />)}
    <TextField select label="Ulga dla młodych" value={draft.youthMode} onChange={e => setDraft({ ...draft, youthMode: e.target.value as AnnualTaxInput['youthMode'] })}><MenuItem value="AUTO">Według wieku, dat wypłat i limitu</MenuItem><MenuItem value="DISABLED">Nie stosuj w tym szacunku</MenuItem></TextField>
    <Typography variant="body2">Przy częściowym zwolnieniu dla młodych uzupełnij obie poniższe roczne kwoty z dokumentów. Nie wpisuj składek dotyczących zwolnionego przychodu. W pozostałych przypadkach puste pola oznaczają sumy wpisów przychodów.</Typography>
    {([['eligibleCostsMinor', 'Roczne koszty podlegające odliczeniu (PLN)'], ['deductibleSocialMinor', 'Roczne składki społeczne do odliczenia (PLN)'], ['ikzeMinor', 'Wpłaty na IKZE w tym roku (PLN)']] as const).map(([key, label]) => <TextField key={key} label={label} value={amounts[key]} inputProps={{ inputMode: 'decimal' }} onChange={e => setAmounts({ ...amounts, [key]: e.target.value })} />)}
    {(error || save.isError) && <Alert severity="error">{error || save.error?.message}</Alert>}
  </Stack></DialogContent><DialogActions><Button disabled={save.isLoading} onClick={onClose}>Anuluj</Button><Button variant="contained" disabled={save.isLoading} onClick={() => { try { const value = annualTaxInput.parse({ ...draft, eligibleCostsMinor: amounts.eligibleCostsMinor.trim() ? parsePlanningMoney(amounts.eligibleCostsMinor) : null, deductibleSocialMinor: amounts.deductibleSocialMinor.trim() ? parsePlanningMoney(amounts.deductibleSocialMinor) : null, ikzeMinor: parsePlanningMoney(amounts.ikzeMinor) }); setError(''); save.mutate(value); } catch { setError('Sprawdź kwoty: podaj wartości nieujemne, z najwyżej dwoma miejscami po przecinku.'); } }}>Zapisz i przelicz</Button></DialogActions></Dialog>;
}
