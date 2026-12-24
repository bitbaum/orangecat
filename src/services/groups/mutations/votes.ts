import supabase from '@/lib/supabase/browser';
import { logger } from '@/utils/logger';
import { STATUS, type ProposalVoteValue } from '@/config/database-constants';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getCurrentUserId, isGroupMember } from '../utils/helpers';
import { getProposal, getProposalVotes } from '../queries/proposals';
import type { ProposalVote } from '../queries/proposals';
import { executeProposalAction } from '../execution';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '../db-helpers';

interface CastVoteInput {
  proposal_id: string;
  vote: ProposalVoteValue;
}

/**
 * @param client - The voter's client: the vote is theirs, under their own rules
 * @param server - The server's client: whether the proposal passed is counted by
 *   the server. A member may write their vote and not the result.
 */
export async function castVote(
  input: CastVoteInput,
  client?: AnySupabaseClient,
  server?: AnySupabaseClient
) {
  try {
    const sb = client || supabase;
    const userId = await getCurrentUserId(sb);
    if (!userId) {
      return { success: false, error: 'Authentication required' };
    }

    const proposalResult = await getProposal(input.proposal_id, sb);
    if (!proposalResult.success || !proposalResult.proposal) {
      return { success: false, error: 'Proposal not found' };
    }
    const proposal = proposalResult.proposal;

    const isMember = await isGroupMember(proposal.group_id, userId, sb);
    if (!isMember) {
      return { success: false, error: 'Only group members can vote' };
    }

    if (proposal.status !== STATUS.PROPOSALS.ACTIVE) {
      return { success: false, error: `Cannot vote on proposal with status: ${proposal.status}` };
    }

    const now = new Date();
    if (proposal.voting_starts_at && new Date(proposal.voting_starts_at) > now) {
      return { success: false, error: 'Voting has not started' };
    }
    if (proposal.voting_ends_at && new Date(proposal.voting_ends_at) < now) {
      return { success: false, error: 'Voting has ended' };
    }

    const { data, error } = await fromTable(sb, DATABASE_TABLES.GROUP_VOTES)
      .upsert(
        {
          proposal_id: input.proposal_id,
          voter_id: userId,
          vote: input.vote,
          voting_power: 1.0,
          voted_at: new Date().toISOString(),
        },
        { onConflict: 'proposal_id,voter_id' }
      )
      .select()
      .single();

    if (error) {
      logger.error('Failed to cast vote', error, 'Groups');
      return { success: false, error: error.message };
    }

    if (server) {
      await checkAndResolveProposal(input.proposal_id, sb, server);
    }

    return { success: true, vote: data };
  } catch (error) {
    logger.error('Exception casting vote', error, 'Groups');
    return { success: false, error: 'Failed to cast vote' };
  }
}

async function checkAndResolveProposal(
  proposalId: string,
  voter: AnySupabaseClient,
  server: AnySupabaseClient
): Promise<void> {
  try {
    const proposalResult = await getProposal(proposalId, server);
    if (!proposalResult.success || !proposalResult.proposal) {
      return;
    }
    const proposal = proposalResult.proposal;

    if (proposal.status !== STATUS.PROPOSALS.ACTIVE) {
      return;
    }

    const votesResult = await getProposalVotes(proposalId, server);
    if (!votesResult.success || !votesResult.votes) {
      return;
    }
    const votes = votesResult.votes;

    const yesVotes = votes
      .filter((v: ProposalVote) => v.vote === 'yes')
      .reduce((sum: number, v: ProposalVote) => sum + Number(v.voting_power || 1), 0);
    const noVotes = votes
      .filter((v: ProposalVote) => v.vote === 'no')
      .reduce((sum: number, v: ProposalVote) => sum + Number(v.voting_power || 1), 0);
    const totalVotedPower = yesVotes + noVotes;

    const yesPercentage = totalVotedPower > 0 ? (yesVotes / totalVotedPower) * 100 : 0;

    const threshold = proposal.voting_threshold || 50;
    const now = new Date();
    const votingEnded = proposal.voting_ends_at ? new Date(proposal.voting_ends_at) < now : false;

    if (votingEnded || yesPercentage >= threshold) {
      const newStatus: 'passed' | 'failed' = yesPercentage >= threshold ? 'passed' : 'failed';

      // Of two votes that decide it at once, one closes the vote and runs the
      // action. The other finds it closed.
      const { data: closed, error } = await fromTable(server, DATABASE_TABLES.GROUP_PROPOSALS)
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', proposalId)
        .eq('status', STATUS.PROPOSALS.ACTIVE)
        .select('id');
      if (error) {
        logger.error('Failed to close the vote', error, 'Groups');
        return;
      }

      if (closed?.length && newStatus === 'passed' && proposal.action_type) {
        await executeProposalAction(proposalId, proposal, voter, server);
      }
    }
  } catch (error) {
    logger.error('Exception checking proposal resolution', error, 'Groups');
  }
}
