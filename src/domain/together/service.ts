/**
 * Fund together or not at all: starting, joining, stepping back, stopping.
 *
 * Who may do what is decided here; whether the amount is reached is decided in
 * the database under a lock. Nothing here moves money.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getTableName } from '@/config/entity-registry';
import { PLATFORM_DEFAULT_CURRENCY } from '@/config/currencies';
import { TOGETHER, type TogetherView } from '@/config/together';
import { resolveListingPay } from '@/domain/payments/listingPay';
import { resolveActorUserId } from '@/domain/profileClaims/unclaimed';
import { canManageProject } from '@/domain/projects/manage-access';
import { DONE, refuse, type ActResult } from '@/lib/act-result';
import { callRpc, fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { tellOutcome } from './notices';
import { currentRound, togetherView, type RoundRow } from './rounds';

export type TogetherResult<T = Record<string, never>> = ActResult<T>;

const NOT_FOUND = refuse(404, 'Project not found');
const CLOSED = refuse(409, 'This is no longer open. Reload the page to see how it ended.');

/** What the database's refusals mean, in words a person can act on. */
const REFUSALS: Record<string, TogetherResult<never>> = {
  'together: closed': CLOSED,
  'together: already running': refuse(409, 'You are already collecting for this project.'),
  'together: more than half': refuse(
    400,
    'One person can promise at most half, so that it always takes more than one.'
  ),
  'together: removed': refuse(403, 'The person collecting has taken your promise out.'),
};

function refusal(error: { message?: string }): TogetherResult<never> {
  const known = REFUSALS[error.message ?? ''];
  if (!known) {
    throw error;
  }
  return known;
}

interface ProjectRow {
  id: string;
  user_id: string | null;
  actor_id: string | null;
  status: string;
  currency: string | null;
}

interface Asked {
  project: ProjectRow;
  ownerId: string | null;
  isOwner: boolean;
}

async function ask(
  admin: AnySupabaseClient,
  projectId: string,
  userId: string
): Promise<Asked | null> {
  const { data: project } = (await fromTable(admin, getTableName('project'))
    .select('id, user_id, actor_id, status, currency')
    .eq('id', projectId)
    .maybeSingle()) as { data: ProjectRow | null };
  if (!project) {
    return null;
  }
  const ownerId = (await resolveActorUserId(admin, project.actor_id)) ?? project.user_id;
  const isOwner = await canManageProject({
    projectId,
    actorId: project.actor_id,
    viewerId: userId,
    ownerUserId: ownerId,
    unclaimed: false,
    supabase: admin,
  });
  // A draft is nobody's business but its owner's.
  return isOwner || project.status === STATUS.PROJECTS.ACTIVE
    ? { project, ownerId, isOwner }
    : null;
}

/** What this person may see of a project's round, and the currency it counts in. */
export async function lookTogether(
  admin: AnySupabaseClient,
  input: { projectId: string; userId: string }
): Promise<TogetherResult<{ view: TogetherView | null; currency: string }>> {
  const asked = await ask(admin, input.projectId, input.userId);
  if (!asked) {
    return NOT_FOUND;
  }
  const { isOwner, project } = asked;
  const view = await togetherView(admin, {
    projectId: input.projectId,
    viewerId: input.userId,
    isOwner,
  });
  return {
    ok: true,
    data: { view, currency: project.currency ?? PLATFORM_DEFAULT_CURRENCY },
  };
}

const isOpen = (round: RoundRow | null, now: Date): round is RoundRow =>
  !!round && !round.reached_at && !round.cancelled_at && new Date(round.closes_at) > now;

export async function startTogether(
  admin: AnySupabaseClient,
  input: { projectId: string; userId: string; target: number; closesAt: string },
  now: Date = new Date()
): Promise<TogetherResult<{ id: string }>> {
  const asked = await ask(admin, input.projectId, input.userId);
  if (!asked?.isOwner) {
    return NOT_FOUND;
  }
  if (asked.project.status !== STATUS.PROJECTS.ACTIVE) {
    return refuse(409, 'Publish the project first, so that people can see it.');
  }
  const openFor = new Date(input.closesAt).getTime() - now.getTime();
  if (openFor < TOGETHER.MIN_OPEN_MS || openFor > TOGETHER.MAX_OPEN_MS) {
    return refuse(400, 'Choose a day between tomorrow and six months from now.');
  }
  const pay = await resolveListingPay('project', input.projectId, asked.ownerId);
  if (!pay.sellerReceive && pay.otherMethods.length === 0) {
    return refuse(
      409,
      'Add a way to be paid first, so that people can pay you once enough are in.'
    );
  }
  const { data, error } = await callRpc(admin, 'together_start', {
    p_project_id: input.projectId,
    p_target: input.target,
    p_currency: asked.project.currency ?? PLATFORM_DEFAULT_CURRENCY,
    p_closes_at: input.closesAt,
    p_by: input.userId,
  });
  return error ? refusal(error) : { ok: true, data: { id: data as string } };
}

export async function joinTogether(
  admin: AnySupabaseClient,
  input: { projectId: string; userId: string; amount: number }
): Promise<TogetherResult<{ reached: boolean }>> {
  const asked = await ask(admin, input.projectId, input.userId);
  if (!asked) {
    return NOT_FOUND;
  }
  if (asked.isOwner) {
    return refuse(403, 'This is your own project. Other people have to join.');
  }
  const round = await currentRound(admin, input.projectId);
  if (!round) {
    return CLOSED;
  }
  const { data, error } = await callRpc(admin, 'together_join', {
    p_round_id: round.id,
    p_user_id: input.userId,
    p_amount: input.amount,
  });
  if (error) {
    return refusal(error);
  }
  if (data) {
    await tellOutcome(admin, round.id);
  }
  return { ok: true, data: { reached: !!data } };
}

/** The person steps back, or (with a promise id) the owner takes somebody out. */
export async function leaveTogether(
  admin: AnySupabaseClient,
  input: { projectId: string; userId: string; promiseId: string | null }
): Promise<TogetherResult> {
  const asked = await ask(admin, input.projectId, input.userId);
  const round = asked && (await currentRound(admin, input.projectId));
  if (!asked || !round) {
    return NOT_FOUND;
  }
  let whose = input.userId;
  if (input.promiseId) {
    if (!asked.isOwner) {
      return NOT_FOUND;
    }
    const { data: promise } = (await fromTable(admin, DATABASE_TABLES.TOGETHER_PROMISES)
      .select('user_id')
      .eq('id', input.promiseId)
      .eq('round_id', round.id)
      .maybeSingle()) as { data: { user_id: string } | null };
    if (!promise) {
      return NOT_FOUND;
    }
    whose = promise.user_id;
  }
  const { data, error } = await callRpc(admin, 'together_leave', {
    p_round_id: round.id,
    p_user_id: whose,
    p_by_owner: !!input.promiseId,
  });
  if (error) {
    return refusal(error);
  }
  return data ? DONE : CLOSED;
}

/** The owner calls it off. Everybody in it is told that they owe nothing. */
export async function stopTogether(
  admin: AnySupabaseClient,
  input: { projectId: string; userId: string },
  now: Date = new Date()
): Promise<TogetherResult> {
  const asked = await ask(admin, input.projectId, input.userId);
  if (!asked?.isOwner) {
    return NOT_FOUND;
  }
  const round = await currentRound(admin, input.projectId);
  if (!isOpen(round, now)) {
    return CLOSED;
  }
  // Only a round nobody has just reached: the same row, checked again as it is written.
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.TOGETHER_ROUNDS)
    .update({ cancelled_at: now.toISOString() })
    .eq('id', round.id)
    .is('reached_at', null)
    .is('cancelled_at', null)
    .select('id')) as { data: Array<{ id: string }> | null; error: unknown };
  if (error) {
    throw error;
  }
  if (!data?.length) {
    return CLOSED;
  }
  await tellOutcome(admin, round.id, now);
  return DONE;
}
