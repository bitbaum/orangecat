/**
 * POST /api/delete-user answered 500 for a user who had claimed a profile
 * (QA, 2026-12-04). profile_claims.claimed_by is ON DELETE SET NULL, and the
 * table's check requires a claimed row to name its claimer, so delete_account
 * failed whole. The claimed rows go first, and come back if the account
 * cannot be deleted after all.
 */
import { vi } from 'vitest';

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
let rpcError: { message: string } | null = null;
const calls: string[] = [];

function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  let op: 'read' | 'delete' = 'read';
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.delete = () => {
    op = 'delete';
    return q;
  };
  q.eq = (col: string, val: unknown) => {
    rows = rows.filter(r => r[col] === val);
    return q;
  };
  q.in = (col: string, vals: unknown[]) => {
    rows = rows.filter(r => vals.includes(r[col]));
    return q;
  };
  q.insert = (add: Row[]) => {
    calls.push(`insert:${table}`);
    tables[table] = [...(tables[table] ?? []), ...add];
    return Promise.resolve({ error: null });
  };
  q.then = (resolve: (v: unknown) => void) => {
    if (op === 'delete') {
      calls.push(`delete:${table}`);
      tables[table] = (tables[table] ?? []).filter(r => !rows.includes(r));
      return resolve({ error: null });
    }
    return resolve({ data: rows, error: null });
  };
  return q;
}

vi.mock('@/lib/supabase/untyped', () => ({
  fromTable: (_c: unknown, table: string) => query(table),
  callRpc: async (_c: unknown, name: string, args: { p_user: string }) => {
    calls.push(`rpc:${name}`);
    if (rpcError) {
      return { error: rpcError };
    }
    // What the database would do: refuse while a claimed row names the account.
    const accounts = [
      args.p_user,
      ...(tables.identity_links ?? [])
        .filter(l => l.holder_user_id === args.p_user)
        .map(l => l.identity_user_id),
    ];
    const blocked = (tables.profile_claims ?? []).some(
      c => c.status === 'claimed' && accounts.includes(c.claimed_by)
    );
    return blocked
      ? { error: { message: 'violates check constraint "profile_claims_claimed_fields_check"' } }
      : { error: null };
  },
}));

import { deleteAccount } from '@/domain/actors/deleteAccount';

beforeEach(() => {
  rpcError = null;
  calls.length = 0;
  tables.identity_links = [{ holder_user_id: 'kelly', identity_user_id: 'kelly-alt' }];
  tables.actors = [
    { id: 'stale', actor_type: 'unclaimed', claim_id: 'c1' },
    { id: 'live', actor_type: 'unclaimed', claim_id: 'c3' },
  ];
  tables.profile_claims = [
    { id: 'c1', status: 'claimed', claimed_by: 'kelly', created_by: 'george' },
    { id: 'c2', status: 'claimed', claimed_by: 'kelly-alt', created_by: 'george' },
    { id: 'c3', status: 'pending', claimed_by: null, created_by: 'kelly' },
    { id: 'c4', status: 'claimed', claimed_by: 'someone-else', created_by: 'kelly' },
  ];
});

it('deletes an account that claimed a profile, its identities included', async () => {
  expect(await deleteAccount({} as never, 'kelly')).toEqual({ ok: true });
  expect(calls).toEqual(['delete:profile_claims', 'rpc:delete_account', 'delete:actors']);
  // A placeholder left on the claim that landed goes too; a pending one is not touched.
  expect(tables.actors.map(a => a.id)).toEqual(['live']);
  // Only the claims this account (or an identity it holds) claimed are removed.
  expect(tables.profile_claims.map(c => c.id).sort()).toEqual(['c3', 'c4']);
});

it('puts the claims back when the account cannot be deleted: never half done', async () => {
  rpcError = { message: 'account_has_unshipped_orders' };
  expect(await deleteAccount({} as never, 'kelly')).toMatchObject({
    ok: false,
    reason: 'unshipped_orders',
  });
  expect(calls).toEqual(['delete:profile_claims', 'rpc:delete_account', 'insert:profile_claims']);
  expect(tables.profile_claims.map(c => c.id).sort()).toEqual(['c1', 'c2', 'c3', 'c4']);
  expect(tables.actors.map(a => a.id)).toEqual(['stale', 'live']);
});

it('touches no claim for an account that never claimed one', async () => {
  tables.identity_links = [];
  expect(await deleteAccount({} as never, 'nobody')).toEqual({ ok: true });
  expect(calls).toEqual(['rpc:delete_account']);
});
