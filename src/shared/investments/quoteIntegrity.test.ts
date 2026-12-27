import {describe,it,expect} from 'vitest';
import {quoteIntegrityReason} from './quoteIntegrity';
const row={ticker:'AAPL.US',exchange:'NASDAQ',currency:'PLN',source:'YAHOO'};
describe('Pomocnicza kontrola zapisanych notowań',()=>{
  it('wskazuje stare nieoznaczone przeliczenie USA/PLN',()=>{expect(quoteIntegrityReason(row)).not.toBeNull();});
  it('nie oznacza ceny w prawidłowej walucie ani jawnie przeliczonej',()=>{expect(quoteIntegrityReason({...row,currency:'USD'})).toBeNull();expect(quoteIntegrityReason({...row,source:'YAHOO:FX:USD/PLN:2026-11-13'})).toBeNull();});
  it('odróżnia stare notowanie londyńskie od nowego przeliczenia jednostki',()=>{const r={ticker:'TEST.L',currency:'GBP',source:'YAHOO'};expect(quoteIntegrityReason(r)).not.toBeNull();expect(quoteIntegrityReason({...r,source:'YAHOO:UNIT'})).toBeNull();});
});
