import { afterEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { newestBondFileUrl, parsePublishedBondRates } from './treasuryBondRates';

const file = (sheets: Record<string, unknown[][]>): Uint8Array => {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return new Uint8Array(XLSX.write(book, { type: 'buffer', bookType: 'biff8' }) as Buffer);
};
const COI = [['Obligacje 4-letnie'], ['Seria', 'Marża', 'Oprocentowanie', null, null, null, 'Odsetki'], [null, null, 'w 1. roku', 'w 2. roku', 'w 3. roku', 'w 4. roku'],
  ['COI0129', 0.0125, 0.0655, 0.0615, null, null, 6.55], ['Razem', null, 1]];

describe('parsePublishedBondRates', () => {
  it('czyta stawki do pierwszej pustej komórki i nie bierze marży ani odsetek', () => {
    const rates = parsePublishedBondRates(file({ COI, INNE: [['x']] }));
    expect([...rates]).toEqual([['COI0129', [655, 615]]]);
  });
  it('zwraca pustą mapę dla pliku bez znanych arkuszy', () => {
    expect(parsePublishedBondRates(file({ INNE: [['Seria']] })).size).toBe(0);
  });
});

describe('newestBondFileUrl', () => {
  const item = (file_url: string, format = 'xls'): object => ({ attributes: { file_url, format } });
  it('bierze pierwszy plik Excela tylko z serwera dane.gov.pl', () => {
    expect(newestBondFileUrl({ data: [item('https://api.dane.gov.pl/a.csv', 'csv'), item('https://zly.example/a.xls'), item('http://api.dane.gov.pl/a.xls'), item('https://api.dane.gov.pl/dobry.xls')] })).toBe('https://api.dane.gov.pl/dobry.xls');
    expect(newestBondFileUrl({})).toBeNull();
  });
});

describe('publishedBondRates', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('po błędzie zwraca pustą mapę, ponawia po 10 minutach i potem trzyma wynik', async () => {
    const { publishedBondRates } = await import('./treasuryBondRates');
    const request = vi.fn(async (_url: string | URL): Promise<Response> => { throw new Error('offline'); });
    vi.stubGlobal('fetch', request);
    expect((await publishedBondRates(0)).size).toBe(0);
    await publishedBondRates(60_000);
    expect(request).toHaveBeenCalledTimes(1);
    request.mockImplementation(async (url) => String(url).includes('/resources?')
      ? Response.json({ data: [{ attributes: { format: 'xls', file_url: 'https://api.dane.gov.pl/x.xls' } }] })
      : new Response(Buffer.from(file({ COI }))));
    expect((await publishedBondRates(11 * 60_000)).get('COI0129')).toEqual([655, 615]);
    await publishedBondRates(60 * 60_000);
    expect(request).toHaveBeenCalledTimes(3);
  });
});
