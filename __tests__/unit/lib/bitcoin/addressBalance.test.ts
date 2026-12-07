/**
 * One balance fetcher; its errors are the codes callers check for. The old
 * one threw "Mempool API error: 429", which matched none of them, so a rate
 * limit read as a network failure.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAddressBalance } from '@/lib/bitcoin/addressBalance';

const reply = (status: number, body: unknown = {}) =>
  vi.fn(async () => ({ status, ok: status < 400, json: async () => body }));

afterEach(() => vi.restoreAllMocks());

describe('fetchAddressBalance', () => {
  it('counts unconfirmed funds and returns BTC, never from a cache', async () => {
    const fetchMock = reply(200, {
      chain_stats: { funded_txo_sum: 150_000, spent_txo_sum: 50_000, tx_count: 2 },
      mempool_stats: { funded_txo_sum: 20_000, spent_txo_sum: 0, tx_count: 1 },
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    const result = await fetchAddressBalance('bc1qexample');
    expect(result.balance_btc).toBeCloseTo(0.0012);
    expect(result.tx_count).toBe(3);
    expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({ cache: 'no-store' });
    // Its own connection per lookup. On a shared one the explorer refuses after
    // about 23 requests, which is shorter than one extended-key scan.
    expect((fetchMock.mock.calls[0] as unknown[])[1]).toMatchObject({
      headers: { Connection: 'close' },
    });
  });

  it('reports a rate limit as RATE_LIMITED once waiting has not helped', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = reply(429);
      global.fetch = fetchMock as unknown as typeof fetch;
      const outcome = expect(fetchAddressBalance('bc1q')).rejects.toThrow('RATE_LIMITED');
      await vi.runAllTimersAsync();
      await outcome;
      // The first try and three more, not one refusal and out.
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits out a rate limit and answers once the explorer does', async () => {
    // One refused lookup in the middle of an extended-key scan used to fail the
    // whole wallet, so the wallets with the most history could not be read.
    vi.useFakeTimers();
    try {
      let calls = 0;
      global.fetch = vi.fn(async () => {
        calls += 1;
        return calls === 1
          ? { status: 429, ok: false, json: async () => ({}) }
          : {
              status: 200,
              ok: true,
              json: async () => ({ chain_stats: { funded_txo_sum: 5_000, tx_count: 1 } }),
            };
      }) as unknown as typeof fetch;
      const pending = fetchAddressBalance('bc1q');
      await vi.runAllTimersAsync();
      expect((await pending).balance_btc).toBeCloseTo(0.00005);
      expect(calls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tries again when a connection could not be opened', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      global.fetch = vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          throw new TypeError('fetch failed');
        }
        return { status: 200, ok: true, json: async () => ({ chain_stats: { tx_count: 0 } }) };
      }) as unknown as typeof fetch;
      const pending = fetchAddressBalance('bc1q');
      await vi.runAllTimersAsync();
      expect((await pending).tx_count).toBe(0);
      expect(calls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports other failures as API_ERROR_<status>', async () => {
    global.fetch = reply(503) as unknown as typeof fetch;
    await expect(fetchAddressBalance('bc1q')).rejects.toThrow('API_ERROR_503');
  });
});
