/**
 * A passed proposal can put a thing in the group's name.
 *
 * The database lets only a group's founder or admin do that from a browser, so
 * the server writes it. The server passes every row rule, and a proposal can
 * name anybody's project: the write has to say whose thing it may touch.
 */
vi.mock('@/lib/supabase/browser', () => ({ default: {} }));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
const who = vi.hoisted(() => ({ id: 'voter' as string | null }));
vi.mock('@/services/groups/utils/helpers', () => ({ getCurrentUserId: async () => who.id }));
vi.mock('@/services/actors', () => ({ getActorByGroup: async () => ({ id: 'group-actor' }) }));

import { executeProposalAction } from '@/services/groups/execution';

/** Records each update with the filters it was sent with. */
function client() {
  const writes: { table: string; patch: unknown; where: Record<string, unknown> }[] = [];
  const from = (table: string) => {
    const where: Record<string, unknown> = {};
    const chain = {
      eq: (column: string, value: unknown) => ((where[column] = value), chain),
      select: () => chain,
      single: async () => ({ data: {}, error: null }),
      update: (patch: unknown) => (writes.push({ table, patch, where }), chain),
      then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }),
    };
    return chain;
  };
  return { writes, from };
}

const proposal = {
  id: 'p1',
  group_id: 'g1',
  proposer_id: 'someone',
  action_type: 'associate_entity',
  action_data: { entity_type: 'project', entity_id: 'x1' },
};
const moved = (c: ReturnType<typeof client>) => c.writes.filter(w => w.table === 'projects');

describe('a passed proposal that moves a thing to the group', () => {
  it('is written by the server, on what the voter owns and nothing else', async () => {
    who.id = 'voter';
    const voter = client();
    const server = client();
    await executeProposalAction('p1', proposal, voter as never, server as never);
    expect(voter.writes).toEqual([]);
    expect(moved(server)).toEqual([
      {
        table: 'projects',
        patch: { actor_id: 'group-actor', group_id: 'g1' },
        where: { id: 'x1', user_id: 'voter' },
      },
    ]);
  });

  it('moves nothing when nobody is signed in', async () => {
    who.id = null;
    const server = client();
    await executeProposalAction('p1', proposal, client() as never, server as never);
    expect(moved(server)).toEqual([]);
  });
});
