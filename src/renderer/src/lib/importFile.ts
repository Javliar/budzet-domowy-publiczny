// Odczyt pliku importu (CSV jako tekst, XLSX jako base64) z komunikatem dla użytkownika przy błędzie.
import type { ImportFileFormatDto } from '@shared/contracts';
import { fileToBase64, fileToText } from './files';

export type ImportFilePayload = { fileName: string; format: ImportFileFormatDto; text?: string; base64?: string };

export async function readImportFilePayload(file: File): Promise<ImportFilePayload | null> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension !== 'csv' && extension !== 'txt' && extension !== 'xlsx') {
    window.alert('Wybierz plik CSV, TXT albo XLSX.');
    return null;
  }
  const format: ImportFileFormatDto = extension === 'xlsx' ? 'XLSX' : 'CSV';
  try {
    return format === 'CSV'
      ? { fileName: file.name, format, text: await fileToText(file) }
      : { fileName: file.name, format, base64: await fileToBase64(file) };
  } catch (error) {
    window.alert(error instanceof Error ? error.message : 'Nie udało się odczytać wybranego pliku.');
    return null;
  }
}

