/**
 * Whether a proposal passed is counted by the server.
 *
 * The result used to be written with the voter's own client. Only the proposer
 * may change a proposal, so a deciding vote by anybody else changed nothing,
 * and the action ran all the same, again with each later vote.
 */
const run = vi.hoisted(() => ({ executeProposalAction: vi.fn() }));
vi.mock('@/services/groups/execution', () => run);
vi.mock('@/lib/supabase/browser', () => ({ default: {} }));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/groups/utils/helpers', () => ({
  getCurrentUserId: async () => 'voter',
  isGroupMember: async () => true,
}));
const proposal = {
  id: 'p1',
  group_id: 'g1',
  proposer_id: 'someone-else',
  status: 'active',
  voting_threshold: 50,
  action_type: 'spend_funds',
};
vi.mock('@/services/groups/queries/proposals', () => ({
  getProposal: async () => ({ success: true, proposal }),
  getProposalVotes: async () => ({ success: true, votes: [{ vote: 'yes', voting_power: 1 }] }),
}));

import { castVote } from '@/services/groups/mutations/votes';

/** Records the writes; `rows` is what an update answers with. */
function client(rows: unknown[] = []) {
  const writes: { table: string; patch: Record<string, unknown> }[] = [];
  const from = (table: string) => {
    const chain = {
      eq: () => chain,
      select: () => chain,
      single: async () => ({ data: { id: 'v1' }, error: null }),
      upsert: (patch: Record<string, unknown>) => (writes.push({ table, patch }), chain),
      update: (patch: Record<string, unknown>) => (writes.push({ table, patch }), chain),
      then: (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null }),
    };
    return chain;
  };
  return { writes, from };
}

beforeEach(() => vi.clearAllMocks());

describe('a deciding vote', () => {
  it('is written by the voter, and its result by the server', async () => {
    const voter = client();
    const server = client([{ id: 'p1' }]);
    await castVote({ proposal_id: 'p1', vote: 'yes' }, voter as never, server as never);
    expect(voter.writes.map(w => w.table)).toEqual(['group_votes']);
    expect(server.writes).toEqual([
      { table: 'group_proposals', patch: expect.objectContaining({ status: 'passed' }) },
    ]);
    // The action keeps the voter's own rights.
    expect(run.executeProposalAction).toHaveBeenCalledWith('p1', proposal, voter, server);
  });

  it('runs the action once: a vote that finds it closed runs nothing', async () => {
    await castVote({ proposal_id: 'p1', vote: 'yes' }, client() as never, client([]) as never);
    expect(run.executeProposalAction).not.toHaveBeenCalled();
  });
});
