/**
 * A deal that went wrong: opening it, and each step after.
 *
 * Every write names the state it expects, so two people acting at once cannot
 * both win: the second is told to look again. Nothing here moves money.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { DEAL_PROBLEM, type DealProblemStep, type DealProblemView } from '@/config/deal-problems';
import { ROUTES } from '@/config/routes';
import type { ReviewerRole } from '@/config/reputation';
import { findActorByHandle, getUserActorIds, userOfActor } from '@/domain/actors';
import { DONE, refuse, type ActResult } from '@/lib/act-result';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { stepsFor, storiesFor, type ProblemReader, type ProblemRow } from './view';

const COLUMNS =
  'id, deal_id, opened_by, customer_story, provider_story, helper_user_id, helper_named_by, helper_agreed_at, helper_accepted_at, decision, decided_at, sorted_at';
const NOT_FOUND = refuse(404, 'Not found');
const MOVED_ON = refuse(409, 'Something changed in the meantime. Look again.');

interface DealRow {
  id: string;
  title: string;
  status: string;
  settled_at: string;
  provider_actor_id: string;
  customer_actor_id: string;
}

type Sides = Record<ReviewerRole, string | null>;
interface Seen {
  problem: ProblemRow;
  deal: DealRow;
  users: Sides;
  me: ProblemReader;
}

const other = (side: ReviewerRole): ReviewerRole => (side === 'customer' ? 'provider' : 'customer');

async function dealOf(admin: AnySupabaseClient, id: string): Promise<DealRow | null> {
  const { data } = (await fromTable(admin, DATABASE_TABLES.DEALS)
    .select('id, title, status, settled_at, provider_actor_id, customer_actor_id')
    .eq('id', id)
    .maybeSingle()) as { data: DealRow | null };
  return data;
}

async function sidesOf(admin: AnySupabaseClient, deal: DealRow): Promise<Sides> {
  const [customer, provider] = await Promise.all([
    userOfActor(admin, deal.customer_actor_id),
    userOfActor(admin, deal.provider_actor_id),
  ]);
  return { customer, provider };
}

/** Which side of the deal this person is on, through any of their actors. */
async function sideOf(
  admin: AnySupabaseClient,
  deal: DealRow,
  userId: string
): Promise<ReviewerRole | null> {
  const mine = await getUserActorIds(admin, userId);
  return mine.includes(deal.customer_actor_id)
    ? 'customer'
    : mine.includes(deal.provider_actor_id)
      ? 'provider'
      : null;
}

async function see(admin: AnySupabaseClient, id: string, userId: string): Promise<Seen | null> {
  const { data: problem } = (await fromTable(admin, DATABASE_TABLES.DEAL_PROBLEMS)
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle()) as { data: ProblemRow | null };
  const deal = problem && (await dealOf(admin, problem.deal_id));
  if (!problem || !deal) {
    return null;
  }
  const side = await sideOf(admin, deal, userId);
  // A person who was only named knows nothing of it until both sides want them.
  const helps = problem.helper_user_id === userId && !!problem.helper_agreed_at;
  const me = side ?? (helps ? 'helper' : null);
  return me ? { problem, deal, me, users: await sidesOf(admin, deal) } : null;
}

const tell = (userId: string | null, id: string, title: string, message: string) =>
  userId
    ? NotificationDispatcher.dispatch({
        userId,
        type: 'deal_problem',
        title,
        message,
        actionUrl: ROUTES.DASHBOARD.DEAL_PROBLEM(id),
      })
    : Promise.resolve();

export async function openDealProblem(
  admin: AnySupabaseClient,
  input: { dealId: string; userId: string; story: string },
  now: Date = new Date()
): Promise<ActResult<{ id: string }>> {
  const deal = await dealOf(admin, input.dealId);
  const side = deal && (await sideOf(admin, deal, input.userId));
  if (!deal || !side) {
    return NOT_FOUND;
  }
  const age = now.getTime() - new Date(deal.settled_at).getTime();
  if (age > DEAL_PROBLEM.OPEN_DAYS * 24 * 60 * 60 * 1000) {
    return refuse(409, 'This deal is too long ago to look into here.');
  }
  const { data: before } = (await fromTable(admin, DATABASE_TABLES.DEAL_PROBLEMS)
    .select('id, sorted_at')
    .eq('deal_id', deal.id)
    .is('sorted_at', null)
    .maybeSingle()) as { data: { id: string } | null };
  if (before) {
    return { ok: true, data: { id: before.id } };
  }
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.DEAL_PROBLEMS)
    .insert({ deal_id: deal.id, opened_by: side, [`${side}_story`]: input.story })
    .select('id')
    .single()) as { data: { id: string } | null; error: { code?: string } | null };
  if (error?.code === '23505') {
    return MOVED_ON;
  }
  if (error || !data) {
    throw error ?? new Error('deal problem was not saved');
  }
  const users = await sidesOf(admin, deal);
  await tell(
    users[other(side)],
    data.id,
    `Something went wrong: ${deal.title}`,
    'The other side says this deal went wrong. Read what they wrote and say how you see it.'
  );
  return { ok: true, data };
}

export async function stepDealProblem(
  admin: AnySupabaseClient,
  input: { id: string; userId: string; step: DealProblemStep },
  now: Date = new Date()
): Promise<ActResult> {
  const seen = await see(admin, input.id, input.userId);
  if (!seen) {
    return NOT_FOUND;
  }
  const { step } = input;
  const { problem, deal, users, me } = seen;
  if (!stepsFor(problem, me).includes(step.do)) {
    return MOVED_ON;
  }
  const at = now.toISOString();
  /** Write, but only if every named column is still empty. */
  const write = async (patch: Record<string, unknown>, stillEmpty: string[]) => {
    let query = fromTable(admin, DATABASE_TABLES.DEAL_PROBLEMS)
      .update(patch)
      .eq('id', problem.id)
      .is('sorted_at', null)
      .is('decided_at', null);
    for (const column of stillEmpty) {
      query = query.is(column, null);
    }
    const { data, error } = (await query.select('id')) as {
      data: Array<{ id: string }> | null;
      error: unknown;
    };
    if (error) {
      throw error;
    }
    return !!data?.length;
  };
  /** The same for a step about the person who was named: it must still be that person. */
  const writeHelper = async (patch: Record<string, unknown>, stillEmpty: string) => {
    const { data, error } = (await fromTable(admin, DATABASE_TABLES.DEAL_PROBLEMS)
      .update(patch)
      .eq('id', problem.id)
      .eq('helper_user_id', problem.helper_user_id)
      .is(stillEmpty, null)
      .is('sorted_at', null)
      .select('id')) as { data: Array<{ id: string }> | null; error: unknown };
    if (error) {
      throw error;
    }
    return !!data?.length;
  };
  const NOBODY = {
    helper_user_id: null,
    helper_named_by: null,
    helper_agreed_at: null,
    helper_accepted_at: null,
  };
  const both = (title: string, message: string) =>
    Promise.all([
      tell(users.customer, problem.id, title, message),
      tell(users.provider, problem.id, title, message),
    ]);
  const them = me === 'helper' ? null : users[other(me)];

  switch (step.do) {
    case 'answer': {
      const column = `${me}_story`;
      if (!(await write({ [column]: step.story }, [column]))) {
        return MOVED_ON;
      }
      await tell(
        them,
        problem.id,
        `They answered: ${deal.title}`,
        'Read how the other side sees it.'
      );
      return DONE;
    }
    case 'name': {
      const person = await findActorByHandle(admin, step.username);
      if (!person?.userId) {
        return refuse(400, 'We found nobody with that name who has an account.');
      }
      if (person.userId === users.customer || person.userId === users.provider) {
        return refuse(400, 'It has to be somebody else than the two of you.');
      }
      if (
        !(await write({ helper_user_id: person.userId, helper_named_by: me }, ['helper_user_id']))
      ) {
        return MOVED_ON;
      }
      await tell(
        them,
        problem.id,
        `Who should decide? ${deal.title}`,
        'The other side suggests somebody to decide. Say whether that person is fine with you.'
      );
      return DONE;
    }
    case 'agree': {
      if (!(await writeHelper(step.yes ? { helper_agreed_at: at } : NOBODY, 'helper_agreed_at'))) {
        return MOVED_ON;
      }
      if (step.yes) {
        await tell(
          problem.helper_user_id,
          problem.id,
          'Two people ask you to decide',
          `They disagree about "${deal.title}" and both want you to decide. You can say no.`
        );
      } else {
        await tell(
          them,
          problem.id,
          `Somebody else, please: ${deal.title}`,
          'The other side does not want this person to decide. Suggest somebody else.'
        );
      }
      return DONE;
    }
    case 'accept': {
      if (
        !(await writeHelper(step.yes ? { helper_accepted_at: at } : NOBODY, 'helper_accepted_at'))
      ) {
        return MOVED_ON;
      }
      await both(
        step.yes ? `They will decide: ${deal.title}` : `They said no: ${deal.title}`,
        step.yes
          ? 'The person you both chose has said yes and is reading what you wrote.'
          : 'The person you both chose cannot do it. Suggest somebody else.'
      );
      return DONE;
    }
    case 'decide': {
      if (!(await write({ decision: step.decision, decided_at: at }, []))) {
        return MOVED_ON;
      }
      await both(
        `Decided: ${deal.title}`,
        'The person you both chose has decided. Read what they say.'
      );
      return DONE;
    }
    case 'sorted': {
      if (!(await write({ sorted_at: at }, []))) {
        return MOVED_ON;
      }
      await tell(them, problem.id, `Sorted: ${deal.title}`, 'The other side says it is sorted.');
      if (problem.helper_accepted_at) {
        await tell(
          problem.helper_user_id,
          problem.id,
          'You no longer need to decide',
          `The two of them have sorted out "${deal.title}".`
        );
      }
      return DONE;
    }
  }
}

export async function dealProblemView(
  admin: AnySupabaseClient,
  id: string,
  userId: string
): Promise<DealProblemView | null> {
  const seen = await see(admin, id, userId);
  if (!seen) {
    return null;
  }
  const { problem, deal, users, me } = seen;
  const ids = [users.customer, users.provider, problem.helper_user_id].filter(
    (u): u is string => !!u
  );
  const { data } = (await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('id, name, username')
    .in('id', ids)) as {
    data: Array<{ id: string; name: string | null; username: string | null }> | null;
  };
  const person = (userIdOf: string | null) => {
    const found = data?.find(p => p.id === userIdOf);
    return { name: found?.name || found?.username || 'Someone', username: found?.username ?? null };
  };
  return {
    id: problem.id,
    dealTitle: deal.title,
    me,
    openedBy: problem.opened_by,
    people: { customer: person(users.customer), provider: person(users.provider) },
    stories: storiesFor(problem, me),
    helper:
      problem.helper_user_id && problem.helper_named_by
        ? {
            ...person(problem.helper_user_id),
            namedBy: problem.helper_named_by,
            agreed: !!problem.helper_agreed_at,
            accepted: !!problem.helper_accepted_at,
          }
        : null,
    decision:
      problem.decision && problem.decided_at
        ? { text: problem.decision, at: problem.decided_at }
        : null,
    sortedAt: problem.sorted_at,
    can: stepsFor(problem, me),
  };
}

/** The problem on each of these deals that is not sorted, for the list of deals. */
export async function openProblemsOn(
  admin: AnySupabaseClient,
  dealIds: string[]
): Promise<Record<string, string>> {
  if (dealIds.length === 0) {
    return {};
  }
  const { data } = (await fromTable(admin, DATABASE_TABLES.DEAL_PROBLEMS)
    .select('id, deal_id')
    .in('deal_id', dealIds)
    .is('sorted_at', null)) as { data: Array<{ id: string; deal_id: string }> | null };
  return Object.fromEntries((data ?? []).map(p => [p.deal_id, p.id]));
}
