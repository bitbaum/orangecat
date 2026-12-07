/**
 * Two wallet rows that receive at the same handle are one place to be paid.
 */
import { describe, it, expect } from 'vitest';
import { destinationKey, duplicatesOf, uniqueDestinations } from '@/lib/wallets/destinations';

const w = (id: string, over: Record<string, unknown> = {}) =>
  ({ id, lightning_address: null, address_or_xpub: null, is_primary: false, ...over }) as never;

describe('destinations', () => {
  it('treats the same Lightning address, any case, as one destination', () => {
    expect(destinationKey(w('a', { lightning_address: 'Me@Coinos.io ' }))).toBe(
      destinationKey(w('b', { lightning_address: 'me@coinos.io' }))
    );
  });

  it('never merges rows whose handle it cannot see', () => {
    expect(uniqueDestinations([w('a'), w('b')])).toHaveLength(2);
  });

  it('keeps the primary when collapsing duplicates', () => {
    const kept = uniqueDestinations([
      w('a', { lightning_address: 'x@y.io' }),
      w('b', { lightning_address: 'x@y.io', is_primary: true }),
    ]);
    expect(kept.map(k => (k as { id: string }).id)).toEqual(['b']);
  });

  it('names each row’s duplicates', () => {
    const dups = duplicatesOf([
      w('a', { lightning_address: 'x@y.io' }),
      w('b', { lightning_address: 'x@y.io' }),
      w('c', { address_or_xpub: 'bc1q' }),
    ]);
    expect((dups.get('a') ?? []).map(d => (d as { id: string }).id)).toEqual(['b']);
    expect(dups.get('c')).toEqual([]);
  });
});
