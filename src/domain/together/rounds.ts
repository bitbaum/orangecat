/**
 * Reading a round: its promises, and what was paid since it was reached.
 *
 * Server only, with the service role: the tables have no policies, because who
 * promised what is between that person and the owner (togetherView shapes what
 * each viewer sees).
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { TOGETHER, type TogetherView } from '@/config/together';
import { createAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { promiseState, roundState } from '@/lib/together';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { convertBtcToOrNull } from '@/services/currency/rates.server';
import { logger } from '@/utils/logger';

export interface RoundRow {
  id: string;
  project_id: string;
  target_amount: number | string;
  currency: string;
  closes_at: string;
  reached_at: string | null;
  cancelled_at: string | null;
}

export interface PromiseRow {
  id: string;
  user_id: string;
  amount: number | string;
  withdrawn_at: string | null;
  removed_at: string | null;
}

export const ROUND_COLUMNS =
  'id, project_id, target_amount, currency, closes_at, reached_at, cancelled_at';

export async function promisesOf(admin: AnySupabaseClient, roundId: string): Promise<PromiseRow[]> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.TOGETHER_PROMISES)
    .select('id, user_id, amount, withdrawn_at, removed_at')
    .eq('round_id', roundId)
    .order('created_at', { ascending: true })) as { data: PromiseRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  return (data ?? []).filter(p => !p.removed_at);
}

export interface Received {
  paid: number;
  reported: number;
}

interface IntentRow {
  buyer_id: string;
  amount_btc: number | string;
  stated_amount: number | string | null;
  stated_currency: string | null;
  status: string;
}

/** What each person has paid this project since the round was reached, in the round's currency. */
export async function receivedSince(
  admin: AnySupabaseClient,
  round: RoundRow,
  userIds: string[]
): Promise<Map<string, Received>> {
  const totals = new Map<string, Received>();
  if (!round.reached_at || userIds.length === 0) {
    return totals;
  }
  const { PAID, BUYER_CONFIRMED } = STATUS.PAYMENT_INTENTS;
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.PAYMENT_INTENTS)
    .select('buyer_id, amount_btc, stated_amount, stated_currency, status')
    .eq('entity_type', 'project')
    .eq('entity_id', round.project_id)
    .in('buyer_id', userIds)
    .in('status', [PAID, BUYER_CONFIRMED])
    .gte('created_at', round.reached_at)) as { data: IntentRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  for (const row of data ?? []) {
    const stated = row.stated_currency === round.currency ? Number(row.stated_amount) : null;
    const value = stated ?? (await convertBtcToOrNull(Number(row.amount_btc), round.currency)) ?? 0;
    const total = totals.get(row.buyer_id) ?? { paid: 0, reported: 0 };
    total[row.status === PAID ? 'paid' : 'reported'] += value;
    totals.set(row.buyer_id, total);
  }
  return totals;
}

const NOTHING: Received = { paid: 0, reported: 0 };

export function stateOf(
  round: RoundRow,
  promise: PromiseRow,
  got: Received | undefined,
  now: Date
) {
  return promiseState({
    round: roundState(round, now),
    withdrawn: !!promise.withdrawn_at,
    amount: Number(promise.amount),
    ...(got ?? NOTHING),
  });
}

/** The round a project's page shows: the newest one, until it is over and done. */
export async function currentRound(
  admin: AnySupabaseClient,
  projectId: string
): Promise<RoundRow | null> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.TOGETHER_ROUNDS)
    .select(ROUND_COLUMNS)
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()) as { data: RoundRow | null; error: unknown };
  if (error) {
    throw error;
  }
  return data;
}

function isOver(round: RoundRow, now: Date): boolean {
  const ended = round.reached_at ?? round.cancelled_at ?? round.closes_at;
  return now.getTime() - new Date(ended).getTime() > TOGETHER.PAY_DAYS * 24 * 60 * 60 * 1000;
}

/** A project's round as this viewer may see it. Null when there is nothing to show. */
export async function togetherView(
  admin: AnySupabaseClient,
  input: { projectId: string; viewerId: string | null; isOwner: boolean },
  now: Date = new Date()
): Promise<TogetherView | null> {
  const round = await currentRound(admin, input.projectId);
  if (!round || isOver(round, now)) {
    return null;
  }
  const state = roundState(round, now);
  const promises = await promisesOf(admin, round.id);
  const standing = promises.filter(p => !p.withdrawn_at);
  const mine = promises.find(p => p.user_id === input.viewerId);
  // Only what this viewer may see is looked up.
  const seen = input.isOwner ? promises : mine ? [mine] : [];
  const received = await receivedSince(
    admin,
    round,
    seen.map(p => p.user_id)
  );
  return {
    id: round.id,
    state,
    target: Number(round.target_amount),
    currency: round.currency,
    closesAt: round.closes_at,
    promised: standing.reduce((sum, p) => sum + Number(p.amount), 0),
    people: standing.length,
    mine: mine
      ? {
          amount: Number(mine.amount),
          state: stateOf(round, mine, received.get(mine.user_id), now),
        }
      : null,
    promises: input.isOwner ? await withNames(admin, round, promises, received, now) : null,
  };
}

async function withNames(
  admin: AnySupabaseClient,
  round: RoundRow,
  promises: PromiseRow[],
  received: Map<string, Received>,
  now: Date
): Promise<TogetherView['promises']> {
  // Somebody who stepped back before it was reached owes nobody an explanation.
  const listed = promises.filter(
    p => !p.withdrawn_at || (round.reached_at && p.withdrawn_at > round.reached_at)
  );
  if (listed.length === 0) {
    return [];
  }
  const { data } = (await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('id, username, name')
    .in(
      'id',
      listed.map(p => p.user_id)
    )) as { data: Array<{ id: string; username: string | null; name: string | null }> | null };
  const people = new Map((data ?? []).map(p => [p.id, p]));
  return listed.map(p => {
    const person = people.get(p.user_id);
    return {
      id: p.id,
      name: person?.name || person?.username || 'Someone',
      username: person?.username ?? null,
      amount: Number(p.amount),
      state: stateOf(round, p, received.get(p.user_id), now),
    };
  });
}

/** The same for a page: a round that cannot be read must not cost the project its page. */
export async function readTogether(
  projectId: string,
  viewerId: string | null,
  isOwner: boolean
): Promise<TogetherView | null> {
  try {
    return await togetherView(createAdminClient(), { projectId, viewerId, isOwner });
  } catch (error) {
    logger.error('Could not read a round', { projectId, error }, 'Together');
    return null;
  }
}
