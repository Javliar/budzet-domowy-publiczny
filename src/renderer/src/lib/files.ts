export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

function assertImportFileSize(file: File): void {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Wybrany plik jest zbyt duży. Maksymalny rozmiar importu to 10 MB.');
  }
}

export async function fileToBase64(file: File): Promise<string> {
  assertImportFileSize(file);
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

export async function fileToText(file: File): Promise<string> {
  assertImportFileSize(file);
  const buffer = await file.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buffer);
  if (!utf8.includes('\uFFFD')) return utf8;
  try {
    return new TextDecoder('windows-1250').decode(buffer);
  } catch {
    return utf8;
  }
}
