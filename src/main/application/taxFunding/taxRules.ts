import { createHash } from 'node:crypto';
import { hasTaxRules, type TaxRuleYear } from '@shared/taxYears';
import { CHILD_RELIEF_DETAILS } from '@shared/childRelief';

/** A deliberately limited, immutable rule pack. No silent reuse for another year. */
export const PIT_2026 = {
  year: 2026, version: 'PL-PIT-2026-scale-v2', engineVersion: 'tax-funding-3.0', checkedAt: '2026-11-01',
  thresholdMinor: '12000000', reductionMinor: '360000', lowerRateBps: 1200, upperRateBps: 3200,
  youthLimitMinor: '8552800', ikzeStandardLimitMinor: '1130400',
  internetLimitMinor: '76000', donationsLimitBps: 600,
  /** Ulga na dzieci (art. 27f): 1. i 2. dziecko 1 112,04 zł, 3. — 2 000,04 zł, 4. i kolejne — 2 700 zł rocznie; przy 1 dziecku limit dochodu. */
  childCreditMinor: ['111204', '111204', '200004', '270000'], oneChildIncomeLimitCoupleMinor: '11200000', oneChildIncomeLimitSingleMinor: '5600000',
  solidarityReviewThresholdMinor: '100000000',
  sources: [
    { title: 'MF — skala podatkowa', url: 'https://podatki.gov.pl/podatki-osobiste/pit/stawki-i-limity' },
    { title: 'MF — ulga dla młodych', url: 'https://podatki.gov.pl/ulgi-i-odliczenia/ulga-dla-mlodych-pit' },
    { title: 'MF — wspólne rozliczenie', url: 'https://podatki.gov.pl/poradniki-i-informatory/wspolne-rozliczenie-malzonkow' },
    { title: 'MF — IKZE', url: 'https://podatki.gov.pl/ulgi-i-odliczenia/ulga-na-ikze-pit' },
    { title: 'MF — ulga internetowa', url: 'https://www.podatki.gov.pl/ulgi-i-odliczenia/ulga-internetowa-pit/' },
    { title: 'MF — ulga na dzieci', url: 'https://www.podatki.gov.pl/ulgi-i-odliczenia/ulga-na-dzieci-pit/' },
    { title: 'MF — darowizny', url: 'https://www.podatki.gov.pl/ulgi-i-odliczenia/darowizny-pit/' },
    { title: 'MF — składki od przychodów zwolnionych', url: 'https://www.gov.pl/attachment/c0a3c569-120e-4bc8-a8a9-860c09937cb4' },
    { title: 'MF — warunki PIT-36 i zwrot IKZE', url: 'https://podatki.gov.pl/twoj-e-pit-rozlicz-roczny-pit-online/pit-36-za-2025-rok' },
    { title: 'MF — PIT-38, koszty, kursy i straty (broszura 2025, nie formularz 2026)', url: 'https://www.podatki.gov.pl/media/g5ebnm2e/broszura-do-pit-38-za-2025-r.pdf' },
    { title: 'MRPiPS — warunki IKE', url: 'https://www.gov.pl/web/rodzina/co-trzeba-wiedziec-o-ike' },
    { title: 'MRPiPS — warunki IKZE', url: 'https://www.gov.pl/web/rodzina/roczny-limit-wplat-na-ikze' }
  ],
  scope: 'Polscy rezydenci, skala PIT-36/PIT-37: etat, potwierdzone zlecenia, zakwalifikowane krajowe przychody bez płatnika i zwrot IKZE. Bez działalności, 50% KUP, zagranicy, innych ulg i dodatkowego zwrotu na dzieci. PIT-38 jest osobnym rozliczeniem.'
} as const;

/**
 * Reguły dla dochodów z 2027, stan prawny na 22.12.2026. Skala bez zmian: ustawa z druku 3293 (130 000 zł, 24%) jest zawetowana.
 * Ulga internetowa (Dz.U. 2026 poz. 1541) zostaje tylko dla osób, które pierwszy raz odliczyły ją za 2026.
 */
export const PIT_2027 = {
  year: 2027, version: 'PL-PIT-2027-scale-v1', engineVersion: 'tax-funding-3.1', checkedAt: '2026-12-22',
  thresholdMinor: '12000000', reductionMinor: '360000', lowerRateBps: 1200, upperRateBps: 3200,
  youthLimitMinor: '8552800', ikzeStandardLimitMinor: '1203960',
  internetLimitMinor: '76000', donationsLimitBps: 600,
  childCreditMinor: ['111204', '111204', '200004', '270000'], oneChildIncomeLimitCoupleMinor: '11200000', oneChildIncomeLimitSingleMinor: '5600000',
  solidarityReviewThresholdMinor: '100000000',
  sources: [
    { title: 'Ustawa o PIT, tekst jednolity (Dz.U. 2026 poz. 592)', url: 'https://dziennikustaw.gov.pl/D2026000059201.pdf' },
    { title: 'Zniesienie ulgi internetowej (Dz.U. 2026 poz. 1541)', url: 'https://dziennikustaw.gov.pl/D2026000154101.pdf' },
    { title: 'Zmiany w PIT od 2027 (Dz.U. 2026 poz. 1585)', url: 'https://dziennikustaw.gov.pl/D2026000158501.pdf' },
    { title: 'Limit wpłat na IKZE 2027 (M.P. 2026 poz. 1062)', url: 'https://monitorpolski.gov.pl/M2026000106201.pdf' },
    { title: 'Sejm — druk 3293: zawetowana zmiana skali (nie obowiązuje)', url: 'https://www.sejm.gov.pl/Sejm10.nsf/PrzebiegProc.xsp?nr=3293' }
  ],
  scope: PIT_2026.scope
} as const;

export type PitRules = typeof PIT_2026 | typeof PIT_2027;
const checksum = (rules: PitRules) => createHash('sha256').update(JSON.stringify(rules)).digest('hex');
export const taxRulesChecksum = checksum(PIT_2026);
const PACKS: Record<TaxRuleYear, PitRules> = { 2026: PIT_2026, 2027: PIT_2027 };

/** Reguły dla roku albo null: brak pakietu nigdy nie oznacza użycia reguł z innego roku. */
export const pitRules = (year: number): PitRules | null => hasTaxRules(year) ? PACKS[year] : null;
/**
 * Opis zakresu i adresy źródeł nakładamy dopiero przy wyświetlaniu. Pakiet z sumą kontrolną zostaje bez zmian, bo od sumy zależą
 * potwierdzone kroki rozliczenia: poprawka opisu albo przeniesiona strona ministerstwa nie może ich cofać do sprawdzenia.
 */
const PIT_SCOPE = `Polscy rezydenci, skala PIT-36/PIT-37: etat, potwierdzone zlecenia, zakwalifikowane krajowe przychody bez płatnika i zwrot IKZE. ${CHILD_RELIEF_DETAILS.join(' ')} Bez działalności, 50% KUP, zagranicy i pozostałych ulg odliczanych od podatku. PIT-38 jest osobnym rozliczeniem.`;
const MOVED_SOURCES: Record<string, string> = {
  'https://www.podatki.gov.pl/ulgi-i-odliczenia/ulga-internetowa-pit/': 'https://podatki.gov.pl/ulgi-i-odliczenia/ulga-na-internet-pit',
  'https://www.podatki.gov.pl/ulgi-i-odliczenia/ulga-na-dzieci-pit/': 'https://podatki.gov.pl/ulgi-i-odliczenia/ulga-na-dziecko-pit',
  'https://www.podatki.gov.pl/ulgi-i-odliczenia/darowizny-pit/': 'https://podatki.gov.pl/ulgi-i-odliczenia/darowizny-na-cele-pozytku-publicznego-pit'
};
export const pitRulesWithChecksum = (year: number) => {
  const rules = pitRules(year);
  if (!rules) return null;
  const sources = rules.sources.map(source => ({ title: source.title, url: MOVED_SOURCES[source.url] ?? source.url }));
  return { ...rules, scope: PIT_SCOPE, sources, checksum: checksum(rules) };
};
