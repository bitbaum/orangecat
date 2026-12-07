/**
 * Walking an extended public key the way a wallet does.
 *
 * mempool.space has no xpub endpoint, so reading an xpub wallet means deriving
 * its addresses locally and asking about each one. Two things decide whether
 * the answer is true:
 *
 *   - BOTH chains. A wallet receives on the external chain (0/i) and sends its
 *     own change to the internal chain (1/i). The balance scan and the history
 *     scan each walked chain 0 only — two copies of the same loop, carrying the
 *     same omission — so any wallet that had ever spent reported less than it
 *     held, and every outgoing payment read as its whole input sent, because the
 *     change output was on an address the scan never derived.
 *   - A gap limit PER CHAIN. Wallets stop looking after 20 consecutive unused
 *     addresses on a chain; a receive-chain gap says nothing about the change
 *     chain, so each gets its own count.
 *
 * One scanner, so the balance and the history cannot disagree about which
 * addresses belong to a wallet.
 */

import {
  deriveChainAddress,
  SCANNED_CHAINS,
  type DerivationChain,
} from '@/domain/payments/addressDerivation';

/**
 * Stop scanning a chain after this many consecutive unused addresses (BIP44
 * gap limit). 20 is the wallet-industry default; going lower risks missing
 * funds that a normal wallet would find.
 */
export const GAP_LIMIT = 20;

/** Hard ceiling per chain, so a pathological key cannot issue unbounded requests. */
export const MAX_SCAN_PER_CHAIN = 60;

export interface ScannedAddress<T> {
  address: string;
  chain: DerivationChain;
  index: number;
  /** Whatever the probe measured for this address (a balance, a tx count…). */
  value: T;
}

/**
 * How many addresses are probed at once. The explorer's limit is per
 * connection, not per second (see lib/bitcoin/addressBalance.ts), and every
 * probe opens its own: so a few at a time is safe, and it is the difference
 * between a key that reads in about ten seconds and one that takes a minute.
 */
export const SCAN_BATCH = 4;

/**
 * Derive and probe addresses on both chains, returning the used ones.
 *
 * Both chains are walked together, a few addresses each at a time. The gap
 * rule is applied to the results in index order, exactly as a one-by-one walk
 * would: a batch can probe up to SCAN_BATCH - 1 addresses past the gap, never
 * fewer than the walk would have. A probe that throws propagates — "we could
 * not look" must never become "unused".
 */
export async function scanUsedAddresses<T>(
  extendedKey: string,
  probe: (address: string) => Promise<{ used: boolean; value: T }>
): Promise<ScannedAddress<T>[]> {
  const perChain = await Promise.all(
    SCANNED_CHAINS.map(async chain => {
      const found: ScannedAddress<T>[] = [];
      let consecutiveEmpty = 0;
      let index = 0;
      while (index < MAX_SCAN_PER_CHAIN && consecutiveEmpty < GAP_LIMIT) {
        const batch = Array.from(
          { length: Math.min(SCAN_BATCH, MAX_SCAN_PER_CHAIN - index) },
          (_, offset) => index + offset
        );
        const results = await Promise.all(
          batch.map(async i => {
            const address = deriveChainAddress(extendedKey, chain, i);
            return { address, i, result: await probe(address) };
          })
        );
        for (const { address, i, result } of results) {
          if (consecutiveEmpty >= GAP_LIMIT) {
            break;
          }
          if (result.used) {
            consecutiveEmpty = 0;
            found.push({ address, chain, index: i, value: result.value });
          } else {
            consecutiveEmpty += 1;
          }
        }
        index += batch.length;
      }
      return found;
    })
  );
  return perChain.flat();
}
