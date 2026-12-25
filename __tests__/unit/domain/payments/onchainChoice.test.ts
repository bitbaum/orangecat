/** Lightning always won when a person had both, so nobody could pay the address. */
const routed = vi.fn(async (): Promise<string | null> => null);
vi.mock('@/domain/money-routes/service', () => ({ routedWalletId: () => routed() }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));

import { DATABASE_TABLES } from '@/config/database-tables';
import { resolveOnchainInstead } from '@/domain/payments/onchainChoice';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const wallet = (id: string, address: string | null, active = true) => ({
  id,
  profile_id: 'ben',
  is_active: active,
  is_primary: false,
  wallet_type: 'both',
  address_or_xpub: address,
});
const db = (...rows: ReturnType<typeof wallet>[]) =>
  createFakeSupabase({ [DATABASE_TABLES.WALLETS]: rows }).client;

describe('paying on-chain instead', () => {
  it('finds the address beside a Lightning wallet', async () => {
    expect(await resolveOnchainInstead(db(wallet('w', ADDRESS)), 'ben', 0.01)).toMatchObject({
      method: 'onchain',
      wallet_id: 'w',
      onchain_address: ADDRESS,
    });
  });

  it.each([
    ['no address', wallet('w', null), 0.01],
    ['a wallet that is switched off', wallet('w', ADDRESS, false), 0.01],
    ['an amount the fee would eat', wallet('w', ADDRESS), 0.00001],
  ])('offers nothing for %s', async (_, row, amount) => {
    expect(await resolveOnchainInstead(db(row), 'ben', amount)).toBeNull();
  });

  it('never goes around the owner’s own rule for where money lands', async () => {
    routed.mockResolvedValueOnce('taxes');
    const rows = db(wallet('w', ADDRESS), wallet('taxes', null));
    expect(await resolveOnchainInstead(rows, 'ben', 0.01)).toBeNull();
  });
});
