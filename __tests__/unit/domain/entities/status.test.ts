/** The one road for publishing: what it writes, and what it refuses. */
import { changeEntityStatus } from '@/domain/entities/status';
import type { EntityType } from '@/config/entity-registry';
import type { AnySupabaseClient } from '@/lib/supabase/types';

let row: Record<string, unknown> | null;
let owns: boolean;
const updates: Record<string, unknown>[] = [];

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/actors', () => ({ checkOwnership: async () => owns }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({}) }));
vi.mock('@/lib/supabase/untyped', async () => ({
  ...((await vi.importActual('@/lib/supabase/untyped')) as object),
  fromTable: () => {
    let written: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.update = (p: Record<string, unknown>) => {
      written = p;
      const { updated_at, ...columns } = p;
      expect(updated_at).toEqual(expect.any(String));
      updates.push(columns);
      return q;
    };
    q.maybeSingle = async () => ({ data: row, error: null });
    q.single = async () => ({ data: { ...row, ...written }, error: null });
    return q;
  },
}));

const change = (entityType: EntityType, extra: { status?: 'active' | 'draft'; open?: boolean }) =>
  changeEntityStatus({
    supabase: {} as AnySupabaseClient,
    userId: 'me',
    entityType,
    id: 'id-1',
    status: 'active',
    ...extra,
  });

beforeEach(() => {
  updates.length = 0;
  owns = true;
  row = { id: 'id-1', actor_id: 'a', status: 'draft' };
});

it('a published loan is public, and taking it back makes it private again', async () => {
  row = { ...row, is_public: false };
  expect(await change('loan', {})).toMatchObject({
    ok: true,
    row: { status: 'active', is_public: true },
  });
  row = { ...row, status: 'active', is_public: true };
  await change('loan', { status: 'draft' });
  expect(updates).toEqual([
    { status: 'active', is_public: true },
    { status: 'draft', is_public: false },
  ]);
});

it('opens a private bot without a status move', async () => {
  row = { ...row, status: 'active', is_public: false };
  expect(await change('ai_assistant', { open: true })).toMatchObject({ ok: true });
  expect(updates).toEqual([{ is_public: true }]);
});

it('opens a private wishlist to whoever has the link', async () => {
  row = { id: 'id-1', actor_id: 'a', is_active: true, visibility: 'private' };
  await change('wishlist', { open: true });
  expect(updates).toEqual([{ visibility: 'unlisted' }]);
});

it('opening a private draft publishes it too', async () => {
  row = { id: 'id-1', actor_id: 'a', is_active: false, visibility: 'private' };
  await change('wishlist', { open: true });
  expect(updates).toEqual([{ is_active: true, visibility: 'unlisted' }]);
});

it('opening what is open already writes nothing', async () => {
  row = { ...row, status: 'active', is_public: true };
  expect(await change('ai_assistant', { open: true })).toMatchObject({ ok: true });
  expect(updates).toEqual([]);
});

it('says a paused bot cannot be opened instead of claiming it', async () => {
  row = { ...row, status: 'paused', is_public: false };
  expect(await change('ai_assistant', { open: true })).toMatchObject({
    ok: false,
    reason: 'refused',
  });
  expect(updates).toEqual([]);
});

it('a document has nothing to publish, and says so', async () => {
  expect(await change('document', {})).toEqual({
    ok: false,
    reason: 'refused',
    message: 'A document has nothing to publish. It is saved as it is.',
  });
});

it('someone else’s thing is not found, open or not', async () => {
  owns = false;
  expect(await change('loan', {})).toMatchObject({ ok: false, reason: 'not_found' });
  expect(await change('loan', { open: true })).toMatchObject({ ok: false, reason: 'not_found' });
  expect(updates).toEqual([]);
});

it('a move the status does not allow is refused', async () => {
  row = { ...row, status: 'active' };
  expect(await change('product', {})).toMatchObject({ ok: false, reason: 'refused' });
});

it('refuses a move in words a person would use, with the way there', async () => {
  row = { ...row, status: 'cancelled' };
  expect(await change('event', {})).toMatchObject({
    reason: 'refused',
    message: 'This event is cancelled. Make it a draft again first.',
  });
});
