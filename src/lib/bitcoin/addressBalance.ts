/**
 * An on-chain address's balance — the one fetcher.
 *
 * There were three: services/blockchain (no timeout, its errors matched none
 * of the codes its caller checked, and Next cached it for five minutes, so
 * "refresh" could return the old number), the treasury's own (no timeout,
 * sats where every caller wanted BTC, confirmed funds only), and a private
 * copy in domain/wallets/refreshBalance (the only one that got it right).
 * None followed NEXT_PUBLIC_BITCOIN_NETWORK.
 *
 * Errors are thrown as stable codes: 'TIMEOUT', 'RATE_LIMITED',
 * 'API_ERROR_<status>', 'NETWORK_ERROR'.
 */

import { BITCOIN_FETCH_TIMEOUT_MS } from '@/lib/wallets/constants';
import { satsToBitcoin } from '@/services/currency';

const MEMPOOL_API =
  process.env.NEXT_PUBLIC_BITCOIN_NETWORK === 'testnet'
    ? 'https://mempool.space/testnet/api'
    : 'https://mempool.space/api';

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // A balance someone asked to refresh must not come from a cache.
    return await fetch(url, {
      // Its own connection every time: see MIN_GAP_MS for what a shared one costs.
      headers: { Accept: 'application/json', Connection: 'close' },
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('TIMEOUT');
    }
    throw new Error('NETWORK_ERROR');
  } finally {
    clearTimeout(id);
  }
}

/** How often a rate-limited read is tried again before the caller is told. */
const RATE_LIMIT_RETRIES = 3;
/** The longest a single wait may be, whatever the explorer asks for. */
const MAX_RETRY_WAIT_MS = 6_000;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * The shortest gap between two explorer reads from this server.
 *
 * Measured 2026-12-07, from the box. mempool.space serves about 23 requests on
 * one kept-open connection, then answers 429, and a caller that keeps asking
 * through the 429s is left hanging and finally blocked by address for a while.
 * Node keeps connections open by default, and an extended-key scan is forty-odd
 * lookups: so a wallet's first read worked and the next one hung. Ninety
 * lookups in a row pass when each uses its own connection (`Connection: close`
 * below), at five a second. The gap keeps this server at about that rate.
 */
const MIN_GAP_MS = Number(process.env.EXPLORER_MIN_GAP_MS ?? 150);

let nextSlot = 0;

/** Wait for this caller's turn. One queue for the process: the limit is per IP. */
async function takeTurn(): Promise<void> {
  if (MIN_GAP_MS <= 0) {
    return;
  }
  const now = Date.now();
  const slot = Math.max(now, nextSlot);
  nextSlot = slot + MIN_GAP_MS;
  if (slot > now) {
    await wait(slot - now);
  }
}

/**
 * One JSON read from the block explorer — the only place that talks to it for
 * a wallet's balance or history.
 *
 * A 429 is waited out and tried again rather than passed straight up: one
 * refused lookup in the middle of an extended-key scan used to fail the whole
 * wallet with "rate limited, wait a few minutes", so the wallets with the most
 * history were the ones that could not be read. The waits are long on purpose.
 * Asking again at once is what turns a refusal into a block.
 */
export async function mempoolJson<T>(path: string): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    await takeTurn();
    let res: Response;
    try {
      res = await fetchWithTimeout(`${MEMPOOL_API}${path}`, BITCOIN_FETCH_TIMEOUT_MS);
    } catch (error) {
      // A connection that could not be opened (ETIMEDOUT, a reset) is worth
      // another try. With a fresh connection per lookup, one such blip among
      // forty used to fail the whole wallet. A read that timed out is not
      // retried: it already took the full timeout once.
      if (
        error instanceof Error &&
        error.message === 'NETWORK_ERROR' &&
        attempt < RATE_LIMIT_RETRIES
      ) {
        await wait(1_000 * (attempt + 1));
        continue;
      }
      throw error;
    }
    if (res.status === 429) {
      if (attempt >= RATE_LIMIT_RETRIES) {
        throw new Error('RATE_LIMITED');
      }
      const asked = Number(res.headers?.get('retry-after') ?? 0) * 1000;
      await wait(Math.min(asked > 0 ? asked : 2_000 * (attempt + 1), MAX_RETRY_WAIT_MS));
      continue;
    }
    if (!res.ok) {
      throw new Error(`API_ERROR_${res.status}`);
    }
    return (await res.json()) as T;
  }
}

interface AddressStats {
  chain_stats?: { funded_txo_sum?: number; spent_txo_sum?: number; tx_count?: number };
  mempool_stats?: { funded_txo_sum?: number; spent_txo_sum?: number; tx_count?: number };
}

/** Confirmed plus unconfirmed, in sats — what the address holds right now. */
export async function fetchAddressStats(
  address: string
): Promise<{ balanceSats: number; txCount: number }> {
  const d = await mempoolJson<AddressStats>(`/address/${encodeURIComponent(address)}`);
  const c = d?.chain_stats ?? {};
  const m = d?.mempool_stats ?? {};
  const balanceSats =
    (c.funded_txo_sum ?? 0) -
    (c.spent_txo_sum ?? 0) +
    (m.funded_txo_sum ?? 0) -
    (m.spent_txo_sum ?? 0);
  return { balanceSats, txCount: (c.tx_count ?? 0) + (m.tx_count ?? 0) };
}

/** The same, in BTC — the canonical unit — with when it was read. */
export async function fetchAddressBalance(
  address: string
): Promise<{ balance_btc: number; tx_count: number; updated_at: string }> {
  const { balanceSats, txCount } = await fetchAddressStats(address);
  return {
    balance_btc: satsToBitcoin(Math.max(0, balanceSats)),
    tx_count: txCount,
    updated_at: new Date().toISOString(),
  };
}
