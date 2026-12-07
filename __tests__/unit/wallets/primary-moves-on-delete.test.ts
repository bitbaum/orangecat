/**
 * Deleting the primary wallet used to leave its owner with no primary at all,
 * so every surface that leads with "the primary wallet" had nothing to show.
 */
import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

let adminClient: SupabaseClient;
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => adminClient }));

import { deactivateWallet } from '@/domain/wallets/updateWallet';

type Call = { op: string; payload?: unknown; filters: Array<[string, unknown]> };

function makeClient(remaining: Array<{ id: string }>) {
  const calls: Call[] = [];
  const client = {
    from: () => {
      const call: Call = { op: 'select', filters: [] };
      calls.push(call);
      const b: Record<string, unknown> = {};
      b.update = (payload: unknown) => {
        call.op = 'update';
        call.payload = payload;
        return b;
      };
      b.select = () => b;
      b.match = (m: Record<string, unknown>) => {
        Object.entries(m).forEach(e => call.filters.push(e));
        return b;
      };
      b.eq = (k: string, v: unknown) => {
        call.filters.push([k, v]);
        return b;
      };
      b.order = () => b;
      b.limit = () => Promise.resolve({ data: remaining, error: null });
      b.then = (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null });
      return b;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const wallet = (isPrimary: boolean) =>
  ({ id: 'w-old', profile_id: 'owner', project_id: null, is_primary: isPrimary }) as never;

describe('deactivateWallet', () => {
  it('hands primary to the oldest remaining wallet when the primary is deleted', async () => {
    const { client, calls } = makeClient([{ id: 'w-next' }]);
    adminClient = client;
    expect(await deactivateWallet(client, wallet(true), 'w-old')).toEqual({
      error: null,
      promotedWalletId: 'w-next',
    });
    const promotion = calls.find(
      c => c.op === 'update' && (c.payload as { is_primary?: boolean }).is_primary === true
    );
    expect(promotion?.filters).toContainEqual(['id', 'w-next']);
  });

  it('only looks among the same owner’s live wallets', async () => {
    const { client, calls } = makeClient([{ id: 'w-next' }]);
    adminClient = client;
    await deactivateWallet(client, wallet(true), 'w-old');
    const lookup = calls.find(c => c.op === 'select');
    expect(lookup?.filters).toContainEqual(['profile_id', 'owner']);
    expect(lookup?.filters).toContainEqual(['is_active', true]);
  });

  it('promotes nobody when a non-primary wallet is deleted', async () => {
    const { client, calls } = makeClient([{ id: 'w-next' }]);
    adminClient = client;
    await deactivateWallet(client, wallet(false), 'w-old');
    expect(calls).toHaveLength(1);
  });

  it("hands over even when the caller's session can no longer read", async () => {
    // The delete is authorised up front; the lookup after it must not depend
    // on the caller's session still being alive.
    const caller = makeClient([]);
    const server = makeClient([{ id: 'w-next' }]);
    adminClient = server.client;
    await deactivateWallet(caller.client, wallet(true), 'w-old');
    const promotion = server.calls.find(
      c => c.op === 'update' && (c.payload as { is_primary?: boolean }).is_primary === true
    );
    expect(promotion?.filters).toContainEqual(['id', 'w-next']);
  });

  it('copes with deleting the last wallet', async () => {
    const { client, calls } = makeClient([]);
    adminClient = client;
    expect(await deactivateWallet(client, wallet(true), 'w-old')).toEqual({
      error: null,
      promotedWalletId: null,
    });
    expect(calls.filter(c => c.op === 'update')).toHaveLength(1);
  });
});
