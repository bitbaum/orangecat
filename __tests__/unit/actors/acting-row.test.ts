/**
 * What an organization owns is opened, edited and published by its founders and
 * admins, though the database's policies only know the person who made the row.
 */
import { changeEntityStatus } from '@/domain/entities/status';
import { updateEntityFields } from '@/domain/entities/update';
import { actsForOwner, rowForActor } from '@/services/actors/actingRow';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { tableStore } from '../cat/helpers/table-store';

let everything: ReturnType<typeof tableStore>;
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
// Any member passes this check, so it alone must not open the way.
vi.mock('@/services/actors', () => ({ checkOwnership: async () => true }));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => everything,
  createAdminClient: () => everything,
}));

/** The person's own session: the policies hide the organization's row from it. */
let session: ReturnType<typeof tableStore>;
const asPerson = () => session as unknown as AnySupabaseClient;

function cause(role: string | null, actor: Record<string, unknown> = {}) {
  everything = tableStore({
    user_causes: [{ id: 'c', actor_id: 'org', status: 'draft', title: 'Well', currency: 'CHF' }],
    actors: [{ id: 'org', actor_type: 'group', group_id: 'g', user_id: null, ...actor }],
    // The stand-in ignores .in(), so only a role that counts is stored.
    group_members: role ? [{ group_id: 'g', user_id: 'me', role }] : [],
  });
  session = tableStore({ user_causes: [] });
}

const publish = () =>
  changeEntityStatus({
    supabase: asPerson(),
    userId: 'me',
    entityType: 'cause',
    id: 'c',
    status: 'active',
  });

it('an admin publishes what the organization owns', async () => {
  cause('admin');
  expect(await publish()).toMatchObject({ ok: true, row: { status: 'active' } });
  expect(everything.tables.user_causes[0].status).toBe('active');
});

it('an admin edits it', async () => {
  cause('admin');
  const result = await updateEntityFields({
    supabase: asPerson(),
    userId: 'me',
    entityType: 'cause',
    id: 'c',
    updates: { title: 'A deeper well' },
  } as Parameters<typeof updateEntityFields>[0]);
  expect(result).toMatchObject({ ok: true });
  expect(everything.tables.user_causes[0].title).toBe('A deeper well');
});

it('someone who may not act for the organization finds nothing and writes nothing', async () => {
  cause(null);
  expect(await publish()).toMatchObject({ ok: false, reason: 'not_found' });
  expect(everything.writes).toEqual([]);
});

it("never steps in for a person's own row: what the database refuses them stays refused", async () => {
  cause(null, { actor_type: 'user', user_id: 'me', group_id: null });
  expect(await actsForOwner('me', 'org')).toBe(false);
  expect(await rowForActor('user_causes', 'c', 'me')).toBeNull();
});
