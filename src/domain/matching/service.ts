/** Matching money: promising it, and what happens when its day has passed. No money moves here. */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getTableName } from '@/config/entity-registry';
import { MATCHING, type MatchingView, type NewMatching } from '@/config/matching';
import { ROUTES } from '@/config/routes';
import { canManageProject } from '@/domain/projects/manage-access';
import { resolveActorUserId } from '@/domain/profileClaims/unclaimed';
import { refuse, type ActResult } from '@/lib/act-result';
import { callRpc, fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { formatCurrency } from '@/services/currency/formatting';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { canSettle, POT_COLUMNS, potsOf, potView, type PotRow } from './pots';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** The projects in what somebody pasted: links or ids, each once. */
export const projectIdsIn = (pasted: string[]): string[] =>
  [
    ...new Set(pasted.map(text => text.match(UUID)?.[0].toLowerCase()).filter(id => !!id)),
  ] as string[];

interface OwnedRow {
  id: string;
  title: string;
  status: string;
  user_id: string | null;
  actor_id: string | null;
}

export async function promiseMatching(
  admin: AnySupabaseClient,
  sponsorId: string,
  input: NewMatching,
  now: Date = new Date()
): Promise<ActResult<{ id: string }>> {
  const openFor = new Date(input.closes_at).getTime() - now.getTime();
  if (openFor <= 0 || openFor > MATCHING.MAX_OPEN_DAYS * 86_400_000) {
    return refuse(400, 'Choose a day between tomorrow and six months from now.');
  }
  const ids = projectIdsIn(input.projects);
  if (ids.length < MATCHING.MIN_PROJECTS || ids.length > MATCHING.MAX_PROJECTS) {
    return refuse(
      400,
      `Paste the links of ${MATCHING.MIN_PROJECTS} to ${MATCHING.MAX_PROJECTS} projects.`
    );
  }
  const { data } = (await fromTable(admin, getTableName('project'))
    .select('id, title, status, user_id, actor_id')
    .in('id', ids)
    .eq('status', STATUS.PROJECTS.ACTIVE)) as { data: OwnedRow[] | null };
  const projects = data ?? [];
  if (projects.length < ids.length) {
    return refuse(400, 'One of these links does not lead to a project people can see.');
  }
  for (const p of projects) {
    const ownerUserId = (await resolveActorUserId(admin, p.actor_id)) ?? p.user_id;
    const own = await canManageProject({
      projectId: p.id,
      actorId: p.actor_id,
      viewerId: sponsorId,
      ownerUserId,
      unclaimed: false,
      supabase: admin,
    });
    if (own) {
      return refuse(400, `"${p.title}" is your own project. Choose projects of other people.`);
    }
  }
  const running = (await potsOf(admin, sponsorId)).filter(p => !p.settled_at);
  if (running.length >= MATCHING.MAX_RUNNING) {
    return refuse(409, 'You already have several of these running. Let one end first.');
  }
  const { data: id, error } = await callRpc(admin, 'matching_start', {
    p_sponsor_id: sponsorId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_closes_at: input.closes_at,
    p_project_ids: ids,
  });
  if (error) {
    throw error;
  }
  return { ok: true, data: { id: id as string } };
}

/** Write each project's part down, so that a rate or a late payment cannot change it any more. */
async function settle(admin: AnySupabaseClient, pot: PotRow, now: Date): Promise<MatchingView> {
  const view = await potView(admin, pot, null, now);
  for (const p of view.projects) {
    const { error } = await fromTable(admin, DATABASE_TABLES.MATCHING_PROJECTS)
      .update({ share: p.share, people: p.people })
      .eq('pot_id', pot.id)
      .eq('project_id', p.projectId);
    if (error) {
      throw error;
    }
  }
  const { error } = await fromTable(admin, DATABASE_TABLES.MATCHING_POTS)
    .update({ settled_at: now.toISOString() })
    .eq('id', pot.id)
    .is('settled_at', null);
  if (error) {
    throw error;
  }
  return view;
}

async function tellSettled(admin: AnySupabaseClient, pot: PotRow, view: MatchingView) {
  const money = (n: number) => formatCurrency(n, pot.currency);
  const actionUrl = ROUTES.MATCHING_POT(pot.id);
  const send = (userId: string, title: string, message: string) =>
    NotificationDispatcher.dispatch({ userId, type: 'project_funded', title, message, actionUrl });
  const winners = view.projects.filter(p => p.share > 0);
  await send(
    pot.sponsor_id,
    winners.length ? 'Time to pay what you promised' : 'Nothing to pay this time',
    winners.length
      ? `${winners.length === 1 ? 'One project gets' : `${winners.length} projects get`} a part of your ${money(view.amount)}. The page shows how much each one gets.`
      : 'No project had two people giving to it, so your sum was not divided and you owe nothing.'
  );
  const { data } = (await fromTable(admin, getTableName('project'))
    .select('id, user_id, actor_id')
    .in(
      'id',
      winners.map(p => p.projectId)
    )) as { data: Array<Pick<OwnedRow, 'id' | 'user_id' | 'actor_id'>> | null };
  for (const row of data ?? []) {
    const ownerId = (await resolveActorUserId(admin, row.actor_id)) ?? row.user_id;
    const part = winners.find(p => p.projectId === row.id);
    if (ownerId && part) {
      await send(
        ownerId,
        `${money(part.share)} on top: ${part.title}`,
        `${view.sponsor.name} promised to add this because ${part.people} people gave. We have asked them to pay you.`
      );
    }
  }
}

/** By the hourly timer: fix what has ended, then tell people once. */
export async function runMatchingSweep(
  admin: AnySupabaseClient,
  now: Date = new Date()
): Promise<{ settled: number }> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.MATCHING_POTS)
    .select(POT_COLUMNS)
    .is('told_at', null)
    .lte('closes_at', now.toISOString())
    .order('closes_at', { ascending: true })
    .limit(20)) as { data: PotRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  let settled = 0;
  for (const pot of data ?? []) {
    if (!pot.settled_at && !canSettle(pot, now)) {
      continue;
    }
    const view = pot.settled_at
      ? await potView(admin, pot, null, now)
      : await settle(admin, pot, now);
    const { data: claimed, error: claimError } = (await fromTable(
      admin,
      DATABASE_TABLES.MATCHING_POTS
    )
      .update({ told_at: now.toISOString() })
      .eq('id', pot.id)
      .is('told_at', null)
      .select('id')) as { data: Array<{ id: string }> | null; error: unknown };
    if (claimError) {
      throw claimError;
    }
    if (claimed?.length) {
      await tellSettled(admin, pot, view);
      settled += 1;
    }
  }
  return { settled };
}
