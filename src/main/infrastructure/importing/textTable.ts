import type { ImportFileFormatDto } from '@shared/types/dto';
import type { RawTable } from '@main/application/importing/types';
import * as XLSX from 'xlsx';
import { inflateRawSync } from 'zlib';

type ParseRawTableOptions = {
  headerRowIndex?: number;
};

const MAX_XLSX_ARCHIVE_ENTRIES = 4096;
const MAX_XLSX_ENTRY_BYTES = 64 * 1024 * 1024;
const MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
const MAX_XLSX_ENTRY_NAME_BYTES = 4096;
const MAX_WORKSHEETS = 128;
const MAX_TABLE_ROWS = 100_000;
const MAX_TABLE_MATRIX_ROWS = MAX_TABLE_ROWS + 1;
const MAX_TABLE_COLUMNS = 512;
const MAX_TABLE_CELLS = 1_000_000;
const MAX_CELL_CHARACTERS = 32_768;
const XLSX_LIMIT_ERROR = 'Plik XLSX jest zbyt duży lub ma nieprawidłową strukturę.';
const TABLE_LIMIT_ERROR = 'Plik zawiera zbyt wiele wierszy, kolumn albo zbyt długie pola.';

export function parseRawTable(input: { format: ImportFileFormatDto; text?: string; base64?: string }, options: ParseRawTableOptions = {}): RawTable {
  if (input.format === 'CSV') {
    if (!input.text && !input.base64) throw new Error('Brak danych CSV');
    const text = input.text ?? Buffer.from(input.base64 ?? '', 'base64').toString('utf8');
    return parseCsv(text, options);
  }

  if (!input.base64) throw new Error('Import XLSX wymaga base64');
  const buffer = Buffer.from(input.base64, 'base64');
  const parsed = readWorkbookSafely(buffer);
  if (parsed.loose) return parsed.loose[Object.keys(parsed.loose)[0] ?? ''] ?? { columns: [], rows: [] };
  const workbook = parsed.workbook!;
  assertWorkbookSheetCount(workbook.SheetNames.length);
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) throw new Error('Plik XLSX nie zawiera arkuszy');
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) throw new Error('Nie można odczytać pierwszego arkusza XLSX');
  assertSafeWorksheet(sheet);
  const matrix = XLSX.utils.sheet_to_json<Array<string | number | boolean | Date | null>>(sheet, {
    header: 1,
    raw: false,
    defval: ''
  });
  return matrixToTable(matrix.map((row) => row.map((cell) => repairMojibakePolish(String(cell ?? '').trim()))), options);
}

export function parseRawWorkbook(input: { format: ImportFileFormatDto; text?: string; base64?: string }): Record<string, RawTable> {
  if (input.format === 'CSV') {
    return { CSV: parseRawTable(input) };
  }

  if (!input.base64) throw new Error('Import XLSX wymaga base64');
  const buffer = Buffer.from(input.base64, 'base64');
  const parsed = readWorkbookSafely(buffer);
  if (parsed.loose) return parsed.loose;
  const workbook = parsed.workbook!;
  assertWorkbookSheetCount(workbook.SheetNames.length);
  const result: Record<string, RawTable> = Object.create(null);
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    assertSafeWorksheet(sheet);
    const matrix = XLSX.utils.sheet_to_json<Array<string | number | boolean | Date | null>>(sheet, {
      header: 1,
      raw: false,
      defval: ''
    });
    result[sheetName] = matrixToTable(matrix.map((row) => row.map((cell) => repairMojibakePolish(String(cell ?? '').trim()))));
  }
  return result;
}

export function parseCsv(text: string, options: ParseRawTableOptions = {}): RawTable {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let lines = splitCsvRecords(normalized);
  // Niektóre eksporty zapisują cały wiersz CSV jako jeden cytowany element.
  // Najpierw zdejmujemy tę dodatkową warstwę, potem rozpoznajemy separator.
  const decoded = lines.map(line => {
    const trimmed = line.trim();
    return trimmed.startsWith('"') && trimmed.endsWith('"') && [';', ',', '\t', '|'].every(d => parseDelimitedLine(trimmed, d, false).length === 1)
      ? trimmed.slice(1, -1).replace(/""/g, '"') : line;
  });
  if (decoded[0] !== lines[0] && [';', ',', '\t', '|'].some(d => parseDelimitedLine(decoded[0]!, d, false).length > 1 && decoded.slice(1).some(line => parseDelimitedLine(line, d, false).length === parseDelimitedLine(decoded[0]!, d, false).length))) lines = decoded;
  const declaredDelimiter = /^sep=([;,\t|])$/i.exec(lines[0]?.trim() ?? '')?.[1];
  if (declaredDelimiter) lines = lines.slice(1);
  if (lines.length === 0) return { columns: [], rows: [] };
  if (lines.length > MAX_TABLE_MATRIX_ROWS) throw new Error(TABLE_LIMIT_ERROR);
  const delimiter = declaredDelimiter ?? detectDelimiter(lines.slice(0, Math.min(lines.length, 10)));
  const matrix = lines.map((line) => parseDelimitedLine(unwrapWrappedCsvLine(line), delimiter).map((cell) => repairMojibakePolish(cell.trim())));
  return matrixToTable(matrix, options);
}

function splitCsvRecords(text: string): string[] {
  const records: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (text[i] === '\n' && !quoted) {
      const record = text.slice(start, i);
      if (record.trim()) records.push(record);
      if (records.length > MAX_TABLE_MATRIX_ROWS) throw new Error(TABLE_LIMIT_ERROR);
      start = i + 1;
    }
  }
  if (quoted) throw new Error('Plik CSV zawiera niedomknięty cudzysłów. Sprawdź plik lub wyeksportuj go ponownie.');
  const last = text.slice(start);
  if (last.trim()) records.push(last);
  return records;
}

export function repairMojibakePolish(value: string): string {
  if (!/[\u0102\u00c4\u0139\u00c2\u00e2]/.test(value)) return value;
  const replacements: Array<[string, string]> = [
    ['\u00c4\u2026', '\u0105'],
    ['\u00c4\u2021', '\u0107'],
    ['\u00c4\u2122', '\u0119'],
    ['\u0139\u201a', '\u0142'],
    ['\u0139\u201e', '\u0144'],
    ['\u0102\u0142', '\u00f3'],
    ['\u0139\u203a', '\u015b'],
    ['\u0139\u015f', '\u017a'],
    ['\u0139\u013d', '\u017c'],
    ['\u00c4\u201e', '\u0104'],
    ['\u00c4\u2020', '\u0106'],
    ['\u00c4\u02dc', '\u0118'],
    ['\u0139\u0081', '\u0141'],
    ['\u0139\u0192', '\u0143'],
    ['\u0102\u201c', '\u00d3'],
    ['\u0139\u0160', '\u015a'],
    ['\u0139\u1e90', '\u0179'],
    ['\u0139\u00bb', '\u017b'],
    ['\u00c2\u00b7', '\u00b7'],
    ['\u00e2\u20ac\u201d', '-'],
    ['\u00e2\u20ac\u2013', '-'],
    ['\u00e2\u20ac\u009e', '\u201e'],
    ['\u00e2\u20ac\u009d', '\u201d']
  ];
  return replacements.reduce((text, [broken, fixed]) => text.replaceAll(broken, fixed), value);
}

function unwrapWrappedCsvLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed.startsWith('"') || !trimmed.endsWith('"') || !trimmed.includes(',""')) return line;
  return trimmed.slice(1, -1).replace(/""/g, '"');
}

function matrixToTable(matrix: Array<Array<unknown>>, options: ParseRawTableOptions = {}): RawTable {
  assertMatrixLimits(matrix);
  const normalizedMatrix = matrix.map((row) => row.map(toCleanCell));
  const nonEmptyCounts = normalizedMatrix.map((row) => row.filter((cell) => cell.length > 0).length);
  const maxColumns = Math.max(0, ...nonEmptyCounts.slice(0, Math.min(matrix.length, 25)));
  const forcedHeaderIndex = options.headerRowIndex;
  const headerIndex = forcedHeaderIndex !== undefined
    ? Math.max(0, Math.min(normalizedMatrix.length - 1, forcedHeaderIndex))
    : maxColumns >= 2
      ? nonEmptyCounts.findIndex((count) => count === maxColumns)
      : -1;
  if (headerIndex < 0) return { columns: [], rows: [] };
  const header = normalizedMatrix[headerIndex] ?? [];
  const columns = dedupeColumns(header.map((h, i) => h || `Kolumna ${i + 1}`));
  const rows = normalizedMatrix.slice(headerIndex + 1).map((cells) => {
    const row: Record<string, string> = Object.create(null);
    for (let i = 0; i < columns.length; i++) {
      const column = columns[i];
      if (!column) continue;
      row[column] = cells[i] ?? '';
    }
    return row;
  }).filter((row) => Object.values(row).some((value) => value.length > 0));
  return { columns, rows };
}

function toCleanCell(value: unknown): string {
  const cleaned = repairMojibakePolish(String(value ?? '').trim());
  if (cleaned.length > MAX_CELL_CHARACTERS) throw new Error(TABLE_LIMIT_ERROR);
  return cleaned;
}

function assertMatrixLimits(matrix: Array<Array<unknown>>): void {
  if (matrix.length > MAX_TABLE_MATRIX_ROWS) throw new Error(TABLE_LIMIT_ERROR);
  let cells = 0;
  for (const row of matrix) {
    if (row.length > MAX_TABLE_COLUMNS) throw new Error(TABLE_LIMIT_ERROR);
    cells += row.length;
    if (cells > MAX_TABLE_CELLS) throw new Error(TABLE_LIMIT_ERROR);
  }
}

function assertWorkbookSheetCount(count: number): void {
  if (count > MAX_WORKSHEETS) throw new Error(TABLE_LIMIT_ERROR);
}

function assertSafeWorksheet(sheet: XLSX.WorkSheet): void {
  const reference = sheet['!ref'];
  if (!reference) return;
  let range: XLSX.Range;
  try {
    range = XLSX.utils.decode_range(reference);
  } catch {
    throw new Error(TABLE_LIMIT_ERROR);
  }
  const rows = range.e.r - range.s.r + 1;
  const columns = range.e.c - range.s.c + 1;
  if (rows > MAX_TABLE_MATRIX_ROWS || columns > MAX_TABLE_COLUMNS || rows * columns > MAX_TABLE_CELLS) {
    throw new Error(TABLE_LIMIT_ERROR);
  }
}

function detectDelimiter(lines: string[]): string {
  const candidates = [';', ',', '\t', '|'];
  let best = ';';
  let bestScore = -1;
  for (const candidate of candidates) {
    const counts = lines.map((line) => parseDelimitedLine(line, candidate, false).length);
    const meaningfulCounts = counts.filter((count) => count > 1);
    if (meaningfulCounts.length === 0) continue;
    const avg = meaningfulCounts.reduce((a, b) => a + b, 0) / meaningfulCounts.length;
    const variance = meaningfulCounts.reduce((sum, c) => sum + Math.abs(c - avg), 0);
    const max = Math.max(...meaningfulCounts);
    const score = max * 10 + meaningfulCounts.length * 5 - variance;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function parseDelimitedLine(line: string, delimiter: string, enforceLimits = true): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (ch === delimiter && !quoted) {
      out.push(current);
      if (out.length >= MAX_TABLE_COLUMNS) {
        if (enforceLimits) throw new Error(TABLE_LIMIT_ERROR);
        return out; // Bounded delimiter detection; full validation follows with the selected separator.
      }
      current = '';
    } else {
      current += ch;
    }
    if (current.length > MAX_CELL_CHARACTERS) {
      if (enforceLimits) throw new Error(TABLE_LIMIT_ERROR);
      return [line]; // A wrong candidate separator may join an otherwise valid wide record.
    }
  }
  out.push(current);
  return out;
}

function dedupeColumns(columns: string[]): string[] {
  const used = new Set<string>();
  return columns.map((column) => {
    let unique = column;
    let suffix = 2;
    while (used.has(unique)) unique = `${column} (${suffix++})`;
    used.add(unique);
    return unique;
  });
}

function readWorkbookSafely(buffer: Buffer): { workbook: XLSX.WorkBook | null; loose: Record<string, RawTable> | null } {
  assertSafeXlsxArchiveMetadata(buffer);
  try {
    return { workbook: XLSX.read(buffer, { type: 'buffer', cellDates: false }), loose: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('Bad uncompressed size') && !message.includes('Bad compressed size')) throw error;
    return { workbook: null, loose: parseLooseXlsx(buffer) };
  }
}

function parseLooseXlsx(buffer: Buffer): Record<string, RawTable> {
  const entries = unzipEntriesLoose(buffer);
  const sharedStrings = parseSharedStrings(entries.get('xl/sharedStrings.xml') ?? '');
  const workbookXml = entries.get('xl/workbook.xml') ?? '';
  const relsXml = entries.get('xl/_rels/workbook.xml.rels') ?? '';
  const sheets = parseWorkbookSheets(workbookXml, relsXml);
  assertWorkbookSheetCount(sheets.length);
  const result: Record<string, RawTable> = {};

  if (sheets.length === 0) {
    const worksheetEntries = Array.from(entries.keys()).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)).sort();
    assertWorkbookSheetCount(worksheetEntries.length);
    for (let i = 0; i < worksheetEntries.length; i++) {
      const entryName = worksheetEntries[i]!;
      result[`Arkusz ${i + 1}`] = matrixToTable(parseSheetMatrix(entries.get(entryName) ?? '', sharedStrings));
    }
    return result;
  }

  for (const sheet of sheets) {
    const xml = entries.get(sheet.path);
    if (!xml) continue;
    result[sheet.name] = matrixToTable(parseSheetMatrix(xml, sharedStrings));
  }
  return result;
}

function unzipEntriesLoose(buffer: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  const eocdOffset = findSignatureBackwards(buffer, 0x06054b50);
  if (eocdOffset < 0 || eocdOffset + 22 > buffer.length) throw xlsxLimitError();
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  if (totalEntries > MAX_XLSX_ARCHIVE_ENTRIES) throw xlsxLimitError();
  let centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  let totalOutputBytes = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (centralOffset < 0 || centralOffset + 46 > buffer.length || buffer.readUInt32LE(centralOffset) !== 0x02014b50) {
      throw xlsxLimitError();
    }
    const method = buffer.readUInt16LE(centralOffset + 10);
    const compressedSize = buffer.readUInt32LE(centralOffset + 20);
    const declaredUncompressedSize = buffer.readUInt32LE(centralOffset + 24);
    const nameLength = buffer.readUInt16LE(centralOffset + 28);
    const extraLength = buffer.readUInt16LE(centralOffset + 30);
    const commentLength = buffer.readUInt16LE(centralOffset + 32);
    const localOffset = buffer.readUInt32LE(centralOffset + 42);
    const centralEnd = centralOffset + 46 + nameLength + extraLength + commentLength;
    if (nameLength > MAX_XLSX_ENTRY_NAME_BYTES || centralEnd > buffer.length
      || declaredUncompressedSize > MAX_XLSX_ENTRY_BYTES
      || totalOutputBytes + declaredUncompressedSize > MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES) {
      throw xlsxLimitError();
    }
    const name = buffer.subarray(centralOffset + 46, centralOffset + 46 + nameLength).toString('utf8').replace(/\\/g, '/');

    if (localOffset >= 0 && localOffset + 30 <= buffer.length && buffer.readUInt32LE(localOffset) === 0x04034b50) {
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const dataEnd = dataStart + compressedSize;
      if (dataStart < 0 || dataEnd > buffer.length) throw xlsxLimitError();
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
      const remainingBytes = Math.min(MAX_XLSX_ENTRY_BYTES, MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES - totalOutputBytes);
      let data: Buffer | null = null;
      try {
        data = method === 0
          ? compressed
          : method === 8
            ? inflateRawSync(compressed, { maxOutputLength: remainingBytes })
            : null;
      } catch {
        throw xlsxLimitError();
      }
      if (data) {
        if (data.length > remainingBytes) throw xlsxLimitError();
        totalOutputBytes += data.length;
        entries.set(name, data.toString('utf8'));
      }
    } else {
      throw xlsxLimitError();
    }

    centralOffset = centralEnd;
  }
  return entries;
}

function assertSafeXlsxArchiveMetadata(buffer: Buffer): void {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) return;
  const eocdOffset = findSignatureBackwards(buffer, 0x06054b50);
  if (eocdOffset < 0 || eocdOffset + 22 > buffer.length) throw xlsxLimitError();
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  if (totalEntries > MAX_XLSX_ARCHIVE_ENTRIES) throw xlsxLimitError();
  let centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  let totalUncompressedBytes = 0;
  for (let i = 0; i < totalEntries; i++) {
    if (centralOffset < 0 || centralOffset + 46 > buffer.length || buffer.readUInt32LE(centralOffset) !== 0x02014b50) {
      throw xlsxLimitError();
    }
    const uncompressedSize = buffer.readUInt32LE(centralOffset + 24);
    const method = buffer.readUInt16LE(centralOffset + 10);
    const compressedSize = buffer.readUInt32LE(centralOffset + 20);
    const nameLength = buffer.readUInt16LE(centralOffset + 28);
    const extraLength = buffer.readUInt16LE(centralOffset + 30);
    const commentLength = buffer.readUInt16LE(centralOffset + 32);
    const localOffset = buffer.readUInt32LE(centralOffset + 42);
    const centralEnd = centralOffset + 46 + nameLength + extraLength + commentLength;
    if (nameLength > MAX_XLSX_ENTRY_NAME_BYTES || centralEnd > buffer.length
      || uncompressedSize > MAX_XLSX_ENTRY_BYTES
      || totalUncompressedBytes + uncompressedSize > MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES
      || (method !== 0 && method !== 8)
      || localOffset + 30 > buffer.length
      || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw xlsxLimitError();
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataStart < 0 || dataEnd > buffer.length) throw xlsxLimitError();
    const compressed = buffer.subarray(dataStart, dataEnd);
    const remainingBytes = Math.min(MAX_XLSX_ENTRY_BYTES, MAX_XLSX_TOTAL_UNCOMPRESSED_BYTES - totalUncompressedBytes);
    let actualSize = 0;
    try {
      actualSize = method === 0
        ? compressed.length
        : inflateRawSync(compressed, { maxOutputLength: Math.max(1, remainingBytes) }).length;
    } catch {
      throw xlsxLimitError();
    }
    if (actualSize > remainingBytes) throw xlsxLimitError();
    totalUncompressedBytes += actualSize;
    centralOffset = centralEnd;
  }
}

function xlsxLimitError(): Error {
  return new Error(XLSX_LIMIT_ERROR);
}

function findSignatureBackwards(buffer: Buffer, signature: number): number {
  for (let offset = buffer.length - 4; offset >= 0; offset--) {
    if (buffer.readUInt32LE(offset) === signature) return offset;
  }
  return -1;
}

function parseSharedStrings(xml: string): string[] {
  const values: string[] = [];
  for (const match of xml.matchAll(/<si\b[\s\S]*?<\/si>/g)) {
    if (values.length >= MAX_TABLE_CELLS) throw new Error(TABLE_LIMIT_ERROR);
    const item = match[0];
    const parts = Array.from(item.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((part) => decodeXml(part[1] ?? ''));
    values.push(toCleanCell(parts.join('')));
  }
  return values;
}

function parseWorkbookSheets(workbookXml: string, relsXml: string): Array<{ name: string; path: string }> {
  const rels = new Map<string, string>();
  for (const match of relsXml.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*>/g)) {
    const target = match[2] ?? '';
    rels.set(match[1] ?? '', target.startsWith('/') ? target.slice(1) : `xl/${target}`.replace(/\/[^/]+\/\.\.\//g, '/'));
  }
  const sheets: Array<{ name: string; path: string }> = [];
  for (const match of workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
    if (sheets.length >= MAX_WORKSHEETS) throw new Error(TABLE_LIMIT_ERROR);
    const tag = match[0];
    const name = decodeXml(tag.match(/\bname="([^"]*)"/)?.[1] ?? `Arkusz ${sheets.length + 1}`);
    const relId = tag.match(/\br:id="([^"]*)"/)?.[1] ?? '';
    const path = normalizeWorkbookPath(rels.get(relId) ?? `xl/worksheets/sheet${sheets.length + 1}.xml`);
    sheets.push({ name: toCleanCell(name), path });
  }
  return sheets;
}

function normalizeWorkbookPath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function parseSheetMatrix(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  let cellCount = 0;
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    if (rows.length >= MAX_TABLE_MATRIX_ROWS) throw new Error(TABLE_LIMIT_ERROR);
    const row: string[] = [];
    for (const cellMatch of rowMatch[1]!.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1];
      const index = ref ? columnNameToIndex(ref) : row.length;
      if (index >= MAX_TABLE_COLUMNS) throw new Error(TABLE_LIMIT_ERROR);
      row[index] = readCellValue(attrs, body, sharedStrings);
    }
    if (row.some((cell) => (cell ?? '').trim().length > 0)) {
      cellCount += row.length;
      if (cellCount > MAX_TABLE_CELLS) throw new Error(TABLE_LIMIT_ERROR);
      rows.push(row.map(toCleanCell));
    }
  }
  return rows;
}

function readCellValue(attrs: string, body: string, sharedStrings: string[]): string {
  const type = attrs.match(/\bt="([^"]*)"/)?.[1] ?? '';
  if (type === 'inlineStr') return decodeXml(body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '');
  const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
  if (type === 's') return sharedStrings[Number(raw)] ?? '';
  return decodeXml(raw);
}

function columnNameToIndex(name: string): number {
  let index = 0;
  for (const char of name) index = index * 26 + char.charCodeAt(0) - 64;
  return Math.max(0, index - 1);
}

function decodeXml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
