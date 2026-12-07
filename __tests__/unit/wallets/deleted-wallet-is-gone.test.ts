/**
 * A deleted wallet is only switched off in the table. Measured against the
 * running app: after deleting one, its owner could still rename it, read its
 * history and "delete" it again, each with a success.
 */
import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { fetchWalletAndVerifyOwner } from '@/domain/wallets/updateWallet';

const OWNER = 'owner-1';

function clientReturning(row: Record<string, unknown>) {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.eq = () => b;
  b.single = () => Promise.resolve({ data: row, error: null });
  return { from: () => b } as unknown as SupabaseClient;
}

const wallet = (over: Record<string, unknown> = {}) => ({
  id: 'w1',
  profile_id: OWNER,
  project_id: null,
  is_active: true,
  profiles: { id: OWNER },
  projects: null,
  ...over,
});

describe('fetchWalletAndVerifyOwner', () => {
  it('finds a live wallet for its owner', async () => {
    const result = await fetchWalletAndVerifyOwner(
      clientReturning(wallet()),
      'w1',
      OWNER,
      'update'
    );
    expect(result.error).toBeNull();
    expect(result.wallet?.id).toBe('w1');
  });

  it('does not find a deleted wallet, even for its owner', async () => {
    const result = await fetchWalletAndVerifyOwner(
      clientReturning(wallet({ is_active: false })),
      'w1',
      OWNER,
      'update'
    );
    expect(result.wallet).toBeNull();
    expect(result.error).not.toBeNull();
  });
});
