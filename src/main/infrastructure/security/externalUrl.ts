const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:']);
const MAX_EXTERNAL_URL_LENGTH = 2_048;

export function normalizeExternalUrl(value: string): string | null {
  const candidate = value.trim();
  if (!candidate || candidate.length > MAX_EXTERNAL_URL_LENGTH) return null;
  try {
    const url = new URL(candidate);
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(url.protocol) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
