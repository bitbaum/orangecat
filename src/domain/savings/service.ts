/**
 * Savings circles: making one, joining, starting, and who has paid whom.
 * Drawing the turns and the last seat are decided in the database, under a lock.
 * Nothing here moves money.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { SAVINGS, type SavingsCreate, type SavingsStep, type SavingsView } from '@/config/savings';
import { checkGroupMember } from '@/domain/groups/helpers.server';
import { DONE, refuse, type ActResult } from '@/lib/act-result';
import { callRpc, fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { circleById, circlesOfGroup, viewsOf, type CircleRow } from './circles';

const NOT_FOUND = refuse(404, 'Savings circle not found');
const CLOSED = refuse(409, 'This is no longer open. Reload the page to see how it stands.');
const REFUSALS: Record<string, ActResult<never>> = {
  'savings: closed': CLOSED,
  'savings: full': refuse(409, `There are already ${SAVINGS.MAX_PEOPLE} people in it.`),
  'savings: too few': refuse(409, `It takes at least ${SAVINGS.MIN_PEOPLE} people.`),
};

function answer(error: { message?: string } | null): ActResult {
  if (!error) {
    return DONE;
  }
  const known = REFUSALS[error.message ?? ''];
  if (!known) {
    throw error;
  }
  return known;
}

export async function groupPath(admin: AnySupabaseClient, groupId: string): Promise<string> {
  const { data } = (await fromTable(admin, DATABASE_TABLES.GROUPS)
    .select('slug')
    .eq('id', groupId)
    .maybeSingle()) as { data: { slug: string } | null };
  return data ? `${ROUTES.GROUPS.VIEW(data.slug)}?tab=savings` : ROUTES.DASHBOARD.HOME;
}

export async function createSavings(
  admin: AnySupabaseClient,
  input: { groupId: string; userId: string } & SavingsCreate
): Promise<ActResult<{ id: string }>> {
  const views = await circlesOfGroup(admin, input.groupId, input.userId);
  const active = views.filter(v => v.state === 'gathering' || v.state === 'running');
  if (active.length >= SAVINGS.MAX_ACTIVE) {
    return refuse(409, 'This group already has enough savings circles running.');
  }
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.SAVINGS_CIRCLES)
    .insert({
      group_id: input.groupId,
      created_by: input.userId,
      amount: input.amount,
      currency: input.currency,
      every: input.every,
    })
    .select('id')
    .single()) as { data: { id: string } | null; error: unknown };
  if (error || !data) {
    throw error ?? new Error('savings circle was not saved');
  }
  // Whoever makes it is in it: nobody sets up a circle for others to pay into.
  const joined = answer(
    (await callRpc(admin, 'savings_join', { p_circle_id: data.id, p_user_id: input.userId })).error
  );
  return joined.ok ? { ok: true, data } : joined;
}

interface Asked {
  circle: CircleRow;
  view: SavingsView;
}

/** Members of the group, and whoever has a seat even if they left the group since. */
async function ask(admin: AnySupabaseClient, id: string, userId: string): Promise<Asked | null> {
  const circle = await circleById(admin, id);
  if (!circle) {
    return null;
  }
  const [view] = await viewsOf(admin, [circle], userId);
  return view.joined || (await checkGroupMember(admin, circle.group_id, userId))
    ? { circle, view }
    : null;
}

const tellAll = async (
  admin: AnySupabaseClient,
  { circle, view }: Asked,
  exceptId: string,
  title: string,
  message: string
) => {
  const actionUrl = await groupPath(admin, circle.group_id);
  await Promise.allSettled(
    view.people
      .filter(p => p.userId !== exceptId)
      .map(p =>
        NotificationDispatcher.dispatch({
          userId: p.userId,
          type: 'savings_turn',
          title,
          message,
          actionUrl,
        })
      )
  );
};

async function start(
  admin: AnySupabaseClient,
  asked: Asked,
  userId: string,
  firstOn: string,
  now: Date
): Promise<ActResult> {
  const today = now.toISOString().slice(0, 10);
  const last = new Date(now.getTime() + SAVINGS.MAX_DAYS_AHEAD * 86_400_000);
  if (
    Number.isNaN(Date.parse(firstOn)) ||
    firstOn < today ||
    firstOn > last.toISOString().slice(0, 10)
  ) {
    return refuse(400, 'Choose a day from today, at most three months away.');
  }
  const started = answer(
    (
      await callRpc(admin, 'savings_start', {
        p_circle_id: asked.circle.id,
        p_user_id: userId,
        p_first_on: firstOn,
      })
    ).error
  );
  if (started.ok) {
    await tellAll(
      admin,
      asked,
      userId,
      'Your savings circle starts',
      'The turns have been drawn. See when it is yours, and who gets the first one.'
    );
  }
  return started;
}

export async function stepSavings(
  admin: AnySupabaseClient,
  input: { id: string; userId: string; step: SavingsStep },
  now: Date = new Date()
): Promise<ActResult> {
  const { id, userId, step } = input;
  const asked = await ask(admin, id, userId);
  if (!asked) {
    return NOT_FOUND;
  }
  const { view } = asked;
  switch (step.do) {
    case 'join':
      return answer(
        (await callRpc(admin, 'savings_join', { p_circle_id: id, p_user_id: userId })).error
      );
    case 'leave': {
      if (view.state !== 'gathering') {
        return CLOSED;
      }
      // turn IS NULL: a seat whose turn was drawn a moment ago stays.
      const { error } = await fromTable(admin, DATABASE_TABLES.SAVINGS_SEATS)
        .delete()
        .eq('circle_id', id)
        .eq('user_id', userId)
        .is('turn', null);
      if (error) {
        throw error;
      }
      return DONE;
    }
    case 'start':
      return view.mine ? start(admin, asked, userId, step.first_on, now) : NOT_FOUND;
    case 'stop': {
      if (!view.mine) {
        return NOT_FOUND;
      }
      if (view.state !== 'gathering' && view.state !== 'running') {
        return CLOSED;
      }
      const { data, error } = (await fromTable(admin, DATABASE_TABLES.SAVINGS_CIRCLES)
        .update({ stopped_at: now.toISOString() })
        .eq('id', id)
        .is('stopped_at', null)
        .select('id')) as { data: Array<{ id: string }> | null; error: unknown };
      if (error) {
        throw error;
      }
      if (!data?.length) {
        return CLOSED;
      }
      await tellAll(
        admin,
        asked,
        userId,
        'Your savings circle has stopped',
        view.state === 'running'
          ? 'There are no more turns. The page shows who paid whom, so you can settle up between you.'
          : 'It was called off before it started. Nobody owes anything.'
      );
      return DONE;
    }
    case 'paid': {
      const turn = view.turns.find(t => t.turn === step.turn);
      if (!turn?.payments.some(p => p.person.userId === userId)) {
        return NOT_FOUND;
      }
      const { error } = await fromTable(admin, DATABASE_TABLES.SAVINGS_PAYMENTS).upsert(
        { circle_id: id, turn: step.turn, user_id: userId },
        { onConflict: 'circle_id,turn,user_id', ignoreDuplicates: true }
      );
      if (error) {
        throw error;
      }
      return DONE;
    }
    case 'received': {
      const turn = view.turns.find(t => t.turn === step.turn);
      // Only the one whose turn it is knows whether the money came.
      if (turn?.to.userId !== userId) {
        return NOT_FOUND;
      }
      if (!turn.payments.some(p => p.person.userId === step.user_id)) {
        return NOT_FOUND;
      }
      const { error } = await fromTable(admin, DATABASE_TABLES.SAVINGS_PAYMENTS).upsert(
        {
          circle_id: id,
          turn: step.turn,
          user_id: step.user_id,
          received_at: now.toISOString(),
        },
        { onConflict: 'circle_id,turn,user_id' }
      );
      if (error) {
        throw error;
      }
      return DONE;
    }
  }
}
