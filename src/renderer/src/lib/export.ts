export type ExportCellValue = string | number;
export type ExportFormat = 'csv' | 'xlsx';

function timestamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
}

export function guardSpreadsheetCell(value: ExportCellValue): ExportCellValue {
  if (typeof value !== 'string') return value;
  return /^[\s\u0000-\u0020]*[=+\-@]/u.test(value) ? `'${value}` : value;
}

function escapeCsvCell(value: ExportCellValue): string {
  const guarded = String(guardSpreadsheetCell(value) ?? '');
  if (/[";\n\r]/.test(guarded)) return `"${guarded.replace(/"/g, '""')}"`;
  return guarded;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function exportTable(
  baseName: string,
  headers: string[],
  rows: ExportCellValue[][],
  format: ExportFormat
): Promise<void> {
  const filename = `${baseName}-${timestamp()}.${format}`;
  if (format === 'csv') {
    const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(';'));
    const blob = new Blob([`${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, filename);
    return;
  }
  try {
    const XLSX = await import('xlsx');
    const worksheet = XLSX.utils.aoa_to_sheet(
      [headers, ...rows].map((row) => row.map(guardSpreadsheetCell))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Raport');
    XLSX.writeFile(workbook, filename);
  } catch (error) {
    console.error('Eksport do Excela nie powiódł się:', error);
    window.alert('Nie udało się wyeksportować do Excela. Spróbuj formatu CSV.');
  }
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
