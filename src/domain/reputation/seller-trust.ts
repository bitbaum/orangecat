/**
 * What a buyer sees about a seller at the moment of paying: the seller's record
 * in one line, and whether people the buyer knows have dealt with them.
 *
 * A stranger's stars can be bought; a friend's word cannot. But what somebody
 * bought is never public (ADR-0010), so a person is named only when they chose
 * to be named on a public review, and the count of people the viewer knows
 * comes from the database, which answers zero below three.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { HEADLINE_QUESTION, type SellerTrust } from '@/config/reputation';
import { lookupUserActor } from '@/domain/actors';
import { actorNames, nameOf } from '@/domain/actors/names';
import { callRpc, fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getTrackRecord } from './track-record';

/** The most the database returns at once (public_deal_reviews). */
const REVIEWS_READ = 20;

interface NamedReview {
  reviewer_actor_id: string | null;
  answers: Record<string, boolean>;
}

/** People the viewer follows who signed a public review of this seller. */
async function vouchers(
  viewerClient: AnySupabaseClient,
  sellerActorId: string,
  viewerId: string
): Promise<SellerTrust['named']> {
  const { data } = (await callRpc(viewerClient, 'public_deal_reviews', {
    p_actor_id: sellerActorId,
    p_limit: REVIEWS_READ,
  })) as { data: NamedReview[] | null };
  // Newest first, so the first review of a person is what they say now.
  const saidBy = new Map<string, boolean>();
  for (const review of data ?? []) {
    const again = review.answers?.[HEADLINE_QUESTION];
    if (
      review.reviewer_actor_id &&
      typeof again === 'boolean' &&
      !saidBy.has(review.reviewer_actor_id)
    ) {
      saidBy.set(review.reviewer_actor_id, again);
    }
  }
  if (saidBy.size === 0) {
    return [];
  }
  const { data: actors } = (await fromTable(viewerClient, DATABASE_TABLES.ACTORS)
    .select('id, user_id')
    .in('id', [...saidBy.keys()])) as {
    data: Array<{ id: string; user_id: string | null }> | null;
  };
  const userIds = (actors ?? []).map(a => a.user_id).filter((id): id is string => !!id);
  if (userIds.length === 0) {
    return [];
  }
  const { data: follows } = (await fromTable(viewerClient, DATABASE_TABLES.FOLLOWS)
    .select('following_id')
    .eq('follower_id', viewerId)
    .in('following_id', userIds)) as { data: Array<{ following_id: string }> | null };
  const followed = new Set((follows ?? []).map(f => f.following_id));
  const known = (actors ?? []).filter(a => a.user_id && followed.has(a.user_id)).map(a => a.id);
  const names = await actorNames(viewerClient, known);
  return known.flatMap(id => {
    const { name, username } = nameOf(names, id);
    const shown = name ?? username;
    return shown ? [{ name: shown, again: saidBy.get(id) === true }] : [];
  });
}

/** Null when the seller has sold nothing yet: no record is not a bad record. */
export async function getSellerTrust(
  viewerClient: AnySupabaseClient,
  sellerUserId: string,
  viewerId: string | null
): Promise<SellerTrust | null> {
  const { actorId } = await lookupUserActor(viewerClient, sellerUserId);
  const record = actorId ? await getTrackRecord(viewerClient, actorId) : null;
  if (!actorId || !record) {
    return null;
  }
  const names = await actorNames(viewerClient, [actorId]);
  const asks = viewerId && viewerId !== sellerUserId;
  const [known, named] = asks
    ? await Promise.all([
        callRpc(viewerClient, 'people_i_know_dealt_with', { p_actor_id: actorId }) as Promise<{
          data: number | null;
        }>,
        vouchers(viewerClient, actorId, viewerId),
      ])
    : [{ data: 0 }, []];
  return {
    username: nameOf(names, actorId).username,
    deals: record.dealsProvided,
    customers: record.distinctCustomers,
    again: record.wouldDealAgain,
    known: known.data ?? 0,
    named,
  };
}
