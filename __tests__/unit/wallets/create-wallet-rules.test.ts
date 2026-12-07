/**
 * What a new wallet is allowed to be, and what it starts as.
 *
 * Two things measured against the running app before these existed:
 *
 *   - a Lightning address of "nope" was stored as typed, became the account's
 *     receiving rail, and every invoice for that person then failed;
 *   - a wallet's balance and transactions stayed off its own page until the
 *     owner found a switch, so a visitor copied the address into a block
 *     explorer instead.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SupabaseClient, User } from '@supabase/supabase-js';

vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/auditLog', () => ({
  auditSuccess: vi.fn(async () => undefined),
  AUDIT_ACTIONS: { WALLET_CREATED: 'wallet_created' },
}));

import { createWallet } from '@/domain/wallets/createWallet';

const USER = '11111111-1111-4111-8111-111111111111';
const ADDRESS = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh';
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';

let inserted: Array<Record<string, unknown>> = [];

/** A client with no wallets yet that records what createWallet inserts. */
function makeClient() {
  const client = {
    from: () => {
      const b: Record<string, unknown> = {};
      let insertedRow: Record<string, unknown> | null = null;
      b.select = () => b;
      b.eq = () => b;
      b.insert = (row: Record<string, unknown>) => {
        insertedRow = row;
        inserted.push(row);
        return b;
      };
      b.single = () =>
        Promise.resolve({
          data: insertedRow ? { id: 'w-new', ...insertedRow } : null,
          error: null,
        });
      b.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
      return b;
    },
  } as unknown as SupabaseClient;
  return client;
}

const user = { id: USER } as User;
const create = (body: Record<string, unknown>) =>
  createWallet(makeClient(), user, {
    profile_id: USER,
    label: 'Test',
    category: 'general',
    ...body,
  });

beforeEach(() => {
  inserted = [];
});

describe('createWallet', () => {
  it('refuses a Lightning address that is not one, before anything is stored', async () => {
    await create({ lightning_address: 'nope' });
    expect(inserted).toHaveLength(0);
  });

  it('stores a real Lightning address', async () => {
    await create({ lightning_address: ' Alice@Wallet.com ' });
    expect(inserted[0].lightning_address).toBe('Alice@Wallet.com');
  });

  it("shows a plain address wallet's balance and transactions unless told otherwise", async () => {
    await create({ address_or_xpub: ADDRESS });
    expect(inserted[0].open_accounting).toBe(true);
  });

  it("keeps an extended key's ledger off until the owner asks for it", async () => {
    await create({ address_or_xpub: ZPUB });
    expect(inserted[0].wallet_type).toBe('xpub');
    expect(inserted[0].open_accounting).toBe(false);
  });

  it('never shows a ledger for a Lightning wallet by default', async () => {
    await create({ lightning_address: 'alice@wallet.com' });
    expect(inserted[0].open_accounting).toBe(false);
  });

  it("takes the owner's choice over the starting value, both ways", async () => {
    await create({ address_or_xpub: ADDRESS, open_accounting: false });
    await create({ address_or_xpub: ZPUB, open_accounting: true });
    expect(inserted[0].open_accounting).toBe(false);
    expect(inserted[1].open_accounting).toBe(true);
  });
});
