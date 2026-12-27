import { Alert } from '@mui/material';
import { hasTaxRules, taxRuleYearsText, taxYearNotice } from '@shared/taxYears';

/** Jedno miejsce na komunikat o roku: brak reguł albo zastrzeżenie do przepisów tego roku. */
export function TaxYearNotice({ year }: { year: number }): JSX.Element | null {
  if (!hasTaxRules(year)) return <Alert severity="warning" data-tax-year-notice>Kalkulator ma reguły tylko za {taxRuleYearsText}. Za {year} możesz porządkować dane, ale nie policzymy podatku.</Alert>;
  const notice = taxYearNotice(year);
  return notice ? <Alert severity="info" data-tax-year-notice>{notice}</Alert> : null;
}
