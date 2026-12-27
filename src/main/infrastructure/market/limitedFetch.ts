export const MARKET_FETCH_TIMEOUT_MS = 12_000;
export const MARKET_FETCH_MAX_BYTES = 8 * 1024 * 1024;

export class ResponseTimeoutError extends Error {}

type LimitedFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  fetchImpl?: typeof fetch;
};

export async function fetchMarketResponse(
  input: string | URL,
  init: RequestInit = {},
  options: LimitedFetchOptions = {}
): Promise<Response> {
  const timeoutMs = Math.max(1, options.timeoutMs ?? MARKET_FETCH_TIMEOUT_MS);
  const maxBytes = Math.max(1, options.maxBytes ?? MARKET_FETCH_MAX_BYTES);
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = (): void => controller.abort(init.signal?.reason);
  if (init.signal?.aborted) abortFromCaller();
  else init.signal?.addEventListener('abort', abortFromCaller, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  timer.unref?.();

  try {
    const response = await (options.fetchImpl ?? fetch)(input, { ...init, signal: controller.signal });
    const declaredLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      controller.abort();
      throw new Error(`Dostawca danych zwrócił zbyt dużą odpowiedź. Limit wynosi ${formatMegabytes(maxBytes)} MB.`);
    }
    if (!response.body) return new Response(null, responseInit(response));

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let receivedBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      receivedBytes += value.byteLength;
      if (receivedBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        controller.abort();
        throw new Error(`Dostawca danych zwrócił zbyt dużą odpowiedź. Limit wynosi ${formatMegabytes(maxBytes)} MB.`);
      }
      chunks.push(value);
    }
    const body = receivedBytes > 0 ? Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), receivedBytes) : null;
    return new Response(body, responseInit(response));
  } catch (error) {
    if (timedOut) throw new ResponseTimeoutError(`Dostawca danych nie odpowiedział w ciągu ${formatSeconds(timeoutMs)}.`);
    throw error;
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function mapWithConcurrency<T, R>(
  values: readonly T[],
  concurrency: number,
  task: (value: T, index: number) => Promise<R>
): Promise<R[]> {
  if (values.length === 0) return [];
  const results = new Array<R>(values.length);
  let nextIndex = 0;
  const worker = async (): Promise<void> => {
    while (true) {
      const index = nextIndex++;
      if (index >= values.length) return;
      results[index] = await task(values[index]!, index);
    }
  };
  const workerCount = Math.min(values.length, Math.max(1, Math.floor(concurrency)));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function responseInit(response: Response): ResponseInit {
  return { status: response.status, statusText: response.statusText, headers: response.headers };
}

function formatMegabytes(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / (1024 * 1024)));
}

function formatSeconds(milliseconds: number): string {
  const seconds = Math.max(1, Math.ceil(milliseconds / 1000));
  return seconds === 1 ? '1 sekundy' : `${seconds} sekund`;
}
