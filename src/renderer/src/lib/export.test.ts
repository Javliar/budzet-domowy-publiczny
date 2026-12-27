import { describe, expect, it } from 'vitest';
import { escapeHtml,guardSpreadsheetCell } from './export';

describe('bezpieczny eksport arkuszy', () => {
  it('wyświetla nazwy z HTML jako tekst w dymkach wykresów',()=>{
    expect(escapeHtml('<img src=x onerror="alert(1)"> & test')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; test');
  });
  it('neutralizuje tekst, który arkusz mógłby wykonać jako formułę', () => {
    expect(guardSpreadsheetCell('=HYPERLINK("https://example.test")')).toBe("'=HYPERLINK(\"https://example.test\")");
    expect(guardSpreadsheetCell('  +SUM(1,2)')).toBe("'  +SUM(1,2)");
    expect(guardSpreadsheetCell('@polecenie')).toBe("'@polecenie");
    expect(guardSpreadsheetCell('\uFEFF=1+1')).toBe("'\uFEFF=1+1");
    expect(guardSpreadsheetCell('\u00A0\t=1+1')).toBe("'\u00A0\t=1+1");
  });

  it('nie zmienia zwykłego tekstu ani liczb', () => {
    expect(guardSpreadsheetCell('Zakupy spożywcze')).toBe('Zakupy spożywcze');
    expect(guardSpreadsheetCell(125.5)).toBe(125.5);
    expect(guardSpreadsheetCell(-125.5)).toBe(-125.5);
  });
});
