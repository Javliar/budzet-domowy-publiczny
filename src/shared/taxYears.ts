/** Lata, dla których aplikacja ma sprawdzone reguły podatkowe. Kolejny rok dopisujemy dopiero po sprawdzeniu przepisów. */
export const TAX_RULE_YEARS = [2026, 2027] as const;
export type TaxRuleYear = (typeof TAX_RULE_YEARS)[number];

export const hasTaxRules = (year: number): year is TaxRuleYear => (TAX_RULE_YEARS as readonly number[]).includes(year);

/** „2026 i 2027” — do komunikatów o obsługiwanych latach. */
export const taxRuleYearsText = TAX_RULE_YEARS.join(' i ');

/** Zastrzeżenia do przepisów danego roku, które użytkownik musi widzieć obok wyniku. */
const YEAR_NOTICES: Record<TaxRuleYear, string | null> = {
  2026: null,
  2027: 'Skala na 2027 jest taka jak w 2026 (12% do 120 000 zł, potem 32%). Ustawę z nowymi progami (130 000 zł i stawka 24%) Prezydent zawetował, a Sejm może to weto jeszcze odrzucić. Stan sprawdzony 22.12.2026: jeśli przepisy się zmienią, wynik trzeba policzyć od nowa po aktualizacji aplikacji.'
};
export const taxYearNotice = (year: number): string | null => hasTaxRules(year) ? YEAR_NOTICES[year] : null;

/** Ulga internetowa jest zniesiona od 2027; zostaje tylko za 2027 dla osób, które pierwszy raz użyły jej za 2026. */
export const internetReliefNeedsContinuation = (year: number) => year === 2027;

/** Kwartalny limit działalności nierejestrowanej: 225% płacy minimalnej (4 806 zł w 2026, 4 950 zł w 2027). */
const UNREGISTERED_QUARTER_LIMIT_MINOR: Record<TaxRuleYear, bigint> = { 2026: 1081350n, 2027: 1113750n };
export const unregisteredQuarterLimitMinor = (year: number): bigint | null => hasTaxRules(year) ? UNREGISTERED_QUARTER_LIMIT_MINOR[year] : null;
