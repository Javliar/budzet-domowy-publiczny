import { describe, expect, it, vi } from 'vitest';
import { fetchMarketResponse, mapWithConcurrency } from './limitedFetch';

describe('pobieranie danych rynkowych z limitami', () => {
  it('zwraca prawidłową odpowiedź bez zmiany treści i nagłówków', async () => {
    const response = await fetchMarketResponse('https://example.test', {}, {
      fetchImpl: vi.fn(async () => new Response('{"ok":true}', { status: 200, headers: { 'x-test': 'tak' } })),
      timeoutMs: 100,
      maxBytes: 1024
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('x-test')).toBe('tak');
    expect(await response.json()).toEqual({ ok: true });
  });

  it('przerywa połączenie, które nie odpowiada w wyznaczonym czasie', async () => {
    const fetchImpl = vi.fn((_input: string | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    })) as unknown as typeof fetch;

    await expect(fetchMarketResponse('https://example.test', {}, { fetchImpl, timeoutMs: 10, maxBytes: 1024 }))
      .rejects.toThrow('Dostawca danych nie odpowiedział w ciągu 1 sekundy.');
  });

  it('odrzuca odpowiedź przekraczającą limit treści', async () => {
    await expect(fetchMarketResponse('https://example.test', {}, {
      fetchImpl: vi.fn(async () => new Response('12345')),
      timeoutMs: 100,
      maxBytes: 4
    })).rejects.toThrow('Dostawca danych zwrócił zbyt dużą odpowiedź. Limit wynosi 1 MB.');
  });
});

describe('ograniczona równoległość', () => {
  it('nie uruchamia więcej zadań niż wskazany limit i zachowuje kolejność wyników', async () => {
    let active = 0;
    let maxActive = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return value * 10;
    });

    expect(maxActive).toBe(2);
    expect(result).toEqual([10, 20, 30, 40, 50]);
  });
});
