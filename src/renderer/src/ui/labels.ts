/** Presentation only: do not apply to tickers, account names or user-entered data. */
export function sectionLabel(value: string): string {
  if (value !== value.toLocaleUpperCase('pl-PL')) return value;
  const sentence = value.toLocaleLowerCase('pl-PL');
  return (sentence.charAt(0).toLocaleUpperCase('pl-PL') + sentence.slice(1))
    .replace(/\b(ike|ikze|pit|etf|nbp|usa|csv)\b/gi, word => word.toUpperCase());
}
