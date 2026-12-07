/**
 * "Pay into" cards (2026-10-07): two rows for one Coinos account read as two
 * wallets (2026-12-07: now one card per destination), and a Lightning-only wallet was warned about on-chain linkability.
 */
import { describe, expect, it } from 'vitest';
import {
  LINKED_WALLET_FIELD,
  linkedWalletOf,
  oneCardPerDestination,
  walletRail,
} from '@/components/create/wallet-selector/wallet-display';
import type { Wallet } from '@/types/wallet';

const w = (over: Partial<Wallet>): Wallet =>
  ({
    id: over.id ?? 'w',
    label: over.label ?? 'Main',
    address_or_xpub: null,
    lightning_address: null,
    category: 'general',
    ...over,
  }) as Wallet;

describe('wallet display', () => {
  it('names the rail and where money lands', () => {
    expect(walletRail(w({ lightning_address: 'orangecat@coinos.io' }))).toEqual({
      rail: 'lightning',
      destination: 'orangecat@coinos.io',
    });
    expect(
      walletRail(w({ address_or_xpub: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh' })).rail
    ).toBe('onchain');
  });

  it('two rows for one account are one card, standing for the primary row', () => {
    const a = w({
      id: 'a',
      label: 'Coinos platform (fallback)',
      lightning_address: 'orangecat@coinos.io',
      created_at: '2026-01-01T00:00:00Z',
    });
    const b = w({
      id: 'b',
      label: 'Coinos (NWC send + LN receive)',
      lightning_address: 'OrangeCat@coinos.io ',
      is_primary: true,
      created_at: '2026-02-01T00:00:00Z',
    });
    const c = w({ id: 'c', label: 'Other', lightning_address: 'me@getalby.com' });
    const cards = oneCardPerDestination([a, b, c]);
    expect(cards.map(d => d.wallet.id)).toEqual(['b', 'c']);
    expect(cards[0].memberIds).toEqual(['a', 'b']);
  });

  it('without a primary the oldest row stands for the destination', () => {
    const newer = w({ id: 'n', lightning_address: 'x@y.z', created_at: '2026-03-01T00:00:00Z' });
    const older = w({ id: 'o', lightning_address: 'x@y.z', created_at: '2026-01-01T00:00:00Z' });
    expect(oneCardPerDestination([newer, older]).map(d => d.wallet.id)).toEqual(['o']);
  });

  it('rows with no receive handle are never merged', () => {
    const cards = oneCardPerDestination([w({ id: 'p' }), w({ id: 'q' })]);
    expect(cards).toHaveLength(2);
  });

  it('reads the saved link, defaulting an unknown visibility to private', () => {
    expect(linkedWalletOf({})).toBeNull();
    expect(
      linkedWalletOf({ [LINKED_WALLET_FIELD]: { walletId: 'a', visibility: 'public' } })
    ).toEqual({ walletId: 'a', visibility: 'public' });
    expect(linkedWalletOf({ [LINKED_WALLET_FIELD]: { walletId: 'a', visibility: 'odd' } })).toEqual(
      { walletId: 'a', visibility: 'private' }
    );
  });

  it('a wallet with both rails is paid over Lightning, and says so', () => {
    const both = w({
      lightning_address: 'me@coinos.io',
      address_or_xpub: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    });
    expect(walletRail(both).rail).toBe('lightning');
  });

  it('only a plain on-chain address is the on-chain rail; a key and Lightning are not', () => {
    expect(walletRail(w({ lightning_address: 'orangecat@coinos.io' })).rail).toBe('lightning');
    expect(
      walletRail(w({ address_or_xpub: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh' })).rail
    ).toBe('onchain');
  });
});
