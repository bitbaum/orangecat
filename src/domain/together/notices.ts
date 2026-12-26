/**
 * Telling people how a round ended, and one reminder to pay.
 *
 * Called when a promise reaches the amount and when the owner stops, and by the
 * hourly timer for a day that passed, a message a crash swallowed, and the
 * reminder. Each round is marked before anybody is written to, so nobody is
 * told twice. No model is called.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { getTableName } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { TOGETHER } from '@/config/together';
import { fromTable } from '@/lib/supabase/untyped';
import { roundState } from '@/lib/together';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { resolveActorUserId } from '@/domain/profileClaims/unclaimed';
import { formatCurrency } from '@/services/currency/formatting';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import {
  promisesOf,
  receivedSince,
  ROUND_COLUMNS,
  stateOf,
  type PromiseRow,
  type RoundRow,
} from './rounds';

const BATCH = 50;

interface Place {
  title: string;
  ownerId: string | null;
}

async function placeOf(admin: AnySupabaseClient, projectId: string): Promise<Place> {
  const { data } = (await fromTable(admin, getTableName('project'))
    .select('title, actor_id, user_id')
    .eq('id', projectId)
    .maybeSingle()) as {
    data: { title: string; actor_id: string | null; user_id: string | null } | null;
  };
  return {
    title: data?.title ?? 'the project',
    ownerId: data ? ((await resolveActorUserId(admin, data.actor_id)) ?? data.user_id) : null,
  };
}

const send = (userId: string, round: RoundRow, title: string, message: string) =>
  NotificationDispatcher.dispatch({
    userId,
    type: 'project_funded',
    title,
    message,
    actionUrl: `${ROUTES.PROJECTS.VIEW(round.project_id)}#pay`,
    sourceEntityType: 'project',
    sourceEntityId: round.project_id,
  });

const standing = (promises: PromiseRow[]) => promises.filter(p => !p.withdrawn_at);

/** Mark one round, and say whether this caller is the one who marked it. */
async function claim(
  admin: AnySupabaseClient,
  roundId: string,
  column: 'told_at' | 'reminded_at',
  now: Date
): Promise<RoundRow | null> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.TOGETHER_ROUNDS)
    .update({ [column]: now.toISOString() })
    .eq('id', roundId)
    .is(column, null)
    .select(ROUND_COLUMNS)) as { data: RoundRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  return data?.[0] ?? null;
}

/** Tell everyone in a finished round how it ended. Safe to call more than once. */
export async function tellOutcome(
  admin: AnySupabaseClient,
  roundId: string,
  now: Date = new Date()
): Promise<boolean> {
  const round = await claim(admin, roundId, 'told_at', now);
  if (!round) {
    return false;
  }
  const [promises, place] = await Promise.all([
    promisesOf(admin, roundId).then(standing),
    placeOf(admin, round.project_id),
  ]);
  const state = roundState(round, now);
  const money = (amount: number) => formatCurrency(amount, round.currency);
  const people = `${promises.length} ${promises.length === 1 ? 'person' : 'people'}`;

  const toPromiser = (p: PromiseRow): [string, string] =>
    state === 'reached'
      ? [
          `It's happening: ${place.title}`,
          `${people} are in, so it goes ahead. Pay your ${money(Number(p.amount))} now. The amount is already filled in.`,
        ]
      : state === 'stopped'
        ? [
            `Called off: ${place.title}`,
            'The person collecting has stopped. Nobody pays, and you owe nothing.',
          ]
        : [
            `Not enough people this time: ${place.title}`,
            'The day has passed without enough people. Nobody pays, and you owe nothing.',
          ];
  await Promise.allSettled(promises.map(p => send(p.user_id, round, ...toPromiser(p))));

  const total = money(promises.reduce((sum, p) => sum + Number(p.amount), 0));
  if (place.ownerId && state !== 'stopped') {
    await send(
      place.ownerId,
      round,
      state === 'reached'
        ? `Enough people are in: ${place.title}`
        : `Not enough people: ${place.title}`,
      state === 'reached'
        ? `${people} promised ${total}. We have asked them to pay you. The page shows you who has.`
        : `${promises.length ? `${people} promised ${total} of ${money(Number(round.target_amount))}` : 'Nobody has joined'}. Nobody pays. You can try again with a smaller amount or more time.`
    );
  }
  return true;
}

/** One reminder to everybody who is in and has not paid. */
async function remind(admin: AnySupabaseClient, roundId: string, now: Date): Promise<number> {
  const round = await claim(admin, roundId, 'reminded_at', now);
  if (!round) {
    return 0;
  }
  const promises = standing(await promisesOf(admin, roundId));
  const received = await receivedSince(
    admin,
    round,
    promises.map(p => p.user_id)
  );
  const unpaid = promises.filter(p => stateOf(round, p, received.get(p.user_id), now) === 'unpaid');
  if (unpaid.length === 0) {
    return 0;
  }
  const { title } = await placeOf(admin, round.project_id);
  await Promise.allSettled(
    unpaid.map(p =>
      send(
        p.user_id,
        round,
        `Still open: your part of ${title}`,
        `You said you were in with ${formatCurrency(Number(p.amount), round.currency)}. If you cannot after all, say so on the page. This is the only reminder.`
      )
    )
  );
  return unpaid.length;
}

const ago = (now: Date, ms: number) => new Date(now.getTime() - ms).toISOString();

/** The timer's round: everything that is due and has not been said. */
export async function runTogetherSweep(
  admin: AnySupabaseClient,
  now: Date = new Date()
): Promise<{ told: number; reminded: number }> {
  const { data: ended, error } = (await fromTable(admin, DATABASE_TABLES.TOGETHER_ROUNDS)
    .select('id')
    .is('told_at', null)
    .or(`closes_at.lte.${now.toISOString()},reached_at.not.is.null,cancelled_at.not.is.null`)
    .limit(BATCH)) as { data: Array<{ id: string }> | null; error: unknown };
  if (error) {
    throw error;
  }
  let told = 0;
  for (const { id } of ended ?? []) {
    told += (await tellOutcome(admin, id, now)) ? 1 : 0;
  }

  const { data: waiting, error: waitingError } = (await fromTable(
    admin,
    DATABASE_TABLES.TOGETHER_ROUNDS
  )
    .select('id')
    .is('reminded_at', null)
    .lte('reached_at', ago(now, TOGETHER.REMIND_AFTER_MS))
    .limit(BATCH)) as { data: Array<{ id: string }> | null; error: unknown };
  if (waitingError) {
    throw waitingError;
  }
  let reminded = 0;
  for (const { id } of waiting ?? []) {
    reminded += await remind(admin, id, now);
  }
  return { told, reminded };
}
