import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseCsv, parseRawTable, parseRawWorkbook } from './textTable';

describe('bezpieczny import XLSX', () => {
  it('nadal odczytuje zwykły arkusz', () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Data', 'Kwota'],
      ['2026-07-17', '125,50']
    ]), 'Transakcje');
    const archive = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    expect(parseRawWorkbook({ format: 'XLSX', base64: archive.toString('base64') })).toEqual({
      Transakcje: {
        columns: ['Data', 'Kwota'],
        rows: [{ Data: '2026-07-17', Kwota: '125,50' }]
      }
    });
  });

  it('odrzuca archiwum deklarujące nadmierny rozmiar po rozpakowaniu', () => {
    const archive = createSingleEntryZip('xl/sharedStrings.xml', Buffer.from('x'), 256 * 1024 * 1024);

    expect(() => parseRawWorkbook({ format: 'XLSX', base64: archive.toString('base64') }))
      .toThrow('Plik XLSX jest zbyt duży lub ma nieprawidłową strukturę.');
  });

  it('odrzuca arkusz o zakresie, który mógłby nadmiernie obciążyć pamięć', () => {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['Data', 'Kwota']]);
    sheet['!ref'] = 'A1:SS1';
    XLSX.utils.book_append_sheet(workbook, sheet, 'Zbyt duży');
    const archive = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    expect(() => parseRawWorkbook({ format: 'XLSX', base64: archive.toString('base64') }))
      .toThrow('Plik zawiera zbyt wiele wierszy, kolumn albo zbyt długie pola.');
  });
});

describe('bezpieczny import CSV', () => {
  it('dopuszcza szeroki wiersz z poprawnymi polami mimo nietrafionych separatorów próbnych', () => {
    const headers = Array.from({ length: 512 }, (_, i) => `Kolumna${i}`).join(';');
    const row = Array(512).fill('x'.repeat(100)).join(';');
    const table = parseCsv(headers + '\n' + row);
    expect(table.columns).toHaveLength(512);
    expect(Object.values(table.rows[0]!)).toHaveLength(512);
  });
  it('nie gubi pola, gdy nazwa kolumny koliduje z dodanym numerem', () => {
    const table = parseCsv('Kwota;Kwota;Kwota (2)\n1;2;3');
    expect(new Set(table.columns).size).toBe(3);
    expect(Object.values(table.rows[0]!)).toEqual(['1', '2', '3']);
  });
  it('odrzuca nadmiar kolumn podczas odczytu, przed budowaniem wielkiej tabeli', () => {
    expect(() => parseCsv(Array(513).fill('Kolumna').join(';'))).toThrow('zbyt wiele');
  });
  it('zachowuje wielowierszowy opis jako jedną transakcję', () => {
    const table = parseCsv('Data;Opis;Kwota\r\n2026-10-11;"Pierwsza linia\r\n\r\nDruga ""cytowana"" linia";-12,50');
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.Opis).toBe('Pierwsza linia\n\nDruga "cytowana" linia');
    expect(table.rows[0]?.Kwota).toBe('-12,50');
  });
  it('respektuje separator podany przez eksport bankowy', () => {
    expect(parseCsv('sep=|\nData|Opis|Kwota\n2026-10-11|a;b;c;d|10').rows[0]?.Opis).toBe('a;b;c;d');
  });
  it('nie interpretuje nazwy kolumny jako prototypu obiektu', () => {
    const row = parseCsv('__proto__;constructor;Kwota\nx;y;10').rows[0]!;
    expect(Object.getPrototypeOf(row)).toBeNull();
    expect(row['__proto__']).toBe('x');
    expect(row['constructor']).toBe('y');
  });
  it('wyjaśnia błąd niedomkniętego pola zamiast tworzyć błędne transakcje', () => {
    expect(() => parseCsv('Data;Opis\n2026-10-11;"urwany opis')).toThrow('niedomknięty cudzysłów');
  });
  it('rozdziela wiersze zapisane jako jedna cytowana kolumna', () => {
    const table = parseRawTable({ format: 'CSV', text: '"Data;Opis;Kwota"\n"2026-01-01;Zwrot lokaty;100,50"' }, { headerRowIndex: 0 });
    expect(table.columns).toEqual(['Data', 'Opis', 'Kwota']);
    expect(table.rows).toEqual([{ Data: '2026-01-01', Opis: 'Zwrot lokaty', Kwota: '100,50' }]);
  });
  it('obsługuje dodatkową warstwę cudzysłowów w CSV z przecinkiem', () => {
    const table = parseCsv('"Data,Opis,Kwota"\n"2026-01-01,""Lokata, wypłata"",100.50"');
    expect(table.rows[0]).toMatchObject({ Opis: 'Lokata, wypłata', Kwota: '100.50' });
  });
  it('zachowuje separator wewnątrz prawidłowo cytowanego pola', () => {
    expect(parseCsv('Data;Opis;Kwota\n2026-01-01;"Opis; z separatorem";100').rows[0]?.Opis).toBe('Opis; z separatorem');
  });
  it('pozwala użyć pierwszego wiersza jako nazw kolumn w kreatorze mapowania', () => {
    const table = parseRawTable({ format: 'CSV', text: 'Data;Opis;Kwota\n2026-09-21;Test;10,00' }, { headerRowIndex: 0 });

    expect(table.columns).toEqual(['Data', 'Opis', 'Kwota']);
    expect(table.rows[0]).toMatchObject({ Data: '2026-09-21', Opis: 'Test', Kwota: '10,00' });
  });

  it('odrzuca pojedyncze pole o nadmiernej długości', () => {
    expect(() => parseCsv(`Opis\n${'x'.repeat(32_769)}`))
      .toThrow('Plik zawiera zbyt wiele wierszy, kolumn albo zbyt długie pola.');
  });
});

function createSingleEntryZip(name: string, data: Buffer, declaredUncompressedSize: number): Buffer {
  const fileName = Buffer.from(name, 'utf8');
  const local = Buffer.alloc(30 + fileName.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(0, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(fileName.length, 26);
  fileName.copy(local, 30);

  const central = Buffer.alloc(46 + fileName.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(0, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(declaredUncompressedSize, 24);
  central.writeUInt16LE(fileName.length, 28);
  central.writeUInt32LE(0, 42);
  fileName.copy(central, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length + data.length, 16);
  return Buffer.concat([local, data, central, eocd]);
}
