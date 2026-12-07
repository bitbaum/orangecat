/**
 * A wallet row is not a place to be paid. Two rows that receive at the same
 * Lightning address or Bitcoin address/key are ONE destination: showing them as
 * two cards is how a profile ended up offering the same Lightning address twice
 * and four cards for two places (review 2026-12-07, finding V1).
 */

import type { Wallet } from '@/types/wallet';

type DestinationFields = Pick<Wallet, 'id' | 'lightning_address' | 'address_or_xpub'> & {
  is_primary?: boolean | null;
};

/**
 * What a payment actually lands in. A visitor's payload has an extended key
 * redacted (null), so such a row is its own destination: we cannot tell, and
 * must not guess, that it equals another.
 */
export function destinationKey(wallet: DestinationFields): string {
  const handle = wallet.lightning_address || wallet.address_or_xpub;
  return handle ? handle.trim().toLowerCase() : `wallet:${wallet.id}`;
}

/** One row per destination, the primary (else the first) standing for the rest. */
export function uniqueDestinations<T extends DestinationFields>(wallets: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const wallet of wallets) {
    const key = destinationKey(wallet);
    const kept = byKey.get(key);
    if (!kept || (!kept.is_primary && wallet.is_primary)) {
      byKey.set(key, wallet);
    }
  }
  return [...byKey.values()];
}

/** For each wallet, the other rows that land in the same place (empty when none). */
export function duplicatesOf<T extends DestinationFields>(wallets: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const wallet of wallets) {
    const key = destinationKey(wallet);
    groups.set(key, [...(groups.get(key) ?? []), wallet]);
  }
  const out = new Map<string, T[]>();
  for (const group of groups.values()) {
    for (const wallet of group) {
      out.set(
        wallet.id,
        group.filter(other => other.id !== wallet.id)
      );
    }
  }
  return out;
}
