/** Reading matching money: who gave to which project, and what that makes of the sum. */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getTableName } from '@/config/entity-registry';
import { MATCHING, type MatchingView } from '@/config/matching';
import { valueIn, type PaidRow } from '@/domain/payments/valueIn';
import { shownPeople } from '@/domain/profile/shownPeople';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { divide } from './shares';

export interface PotRow {
  id: string;
  sponsor_id: string;
  amount: string | number;
  currency: string;
  closes_at: string;
  settled_at: string | null;
  created_at: string;
}
interface PotProjectRow {
  pot_id: string;
  project_id: string;
  share: string | number | null;
  people: number | null;
}
interface ProjectRow {
  id: string;
  title: string;
  user_id: string | null;
}
type IntentRow = PaidRow & { buyer_id: string; entity_id: string; status: string };

export const POT_COLUMNS = 'id, sponsor_id, amount, currency, closes_at, settled_at, created_at';

const { PAID, BUYER_CONFIRMED } = STATUS.PAYMENT_INTENTS;

/** Payments to these projects in a span of time. */
async function paymentsTo(
  admin: AnySupabaseClient,
  projectIds: string[],
  from: string,
  until: string | null,
  buyerId?: string
): Promise<IntentRow[]> {
  let query = fromTable(admin, DATABASE_TABLES.PAYMENT_INTENTS)
    .select('buyer_id, entity_id, amount_btc, stated_amount, stated_currency, status')
    .eq('entity_type', 'project')
    .in('entity_id', projectIds)
    .in('status', buyerId ? [PAID, BUYER_CONFIRMED] : [PAID])
    .gte('created_at', from);
  if (until) {
    query = query.lte('created_at', until);
  }
  if (buyerId) {
    query = query.eq('buyer_id', buyerId);
  }
  const { data, error } = (await query) as { data: IntentRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  return data ?? [];
}

/**
 * What each person gave to each project while it was open. Only payments the
 * project confirmed; never from whoever promised the sum, nor from the project's
 * own owner; and only accounts that existed before it began, so that nobody can
 * make ten accounts to be ten people.
 */
async function givenByPeople(
  admin: AnySupabaseClient,
  pot: PotRow,
  projects: ProjectRow[]
): Promise<number[][]> {
  const payments = (
    await paymentsTo(
      admin,
      projects.map(p => p.id),
      pot.created_at,
      pot.closes_at
    )
  ).filter(p => p.buyer_id && p.buyer_id !== pot.sponsor_id);
  const buyers = [...new Set(payments.map(p => p.buyer_id))];
  const { data: known } = buyers.length
    ? ((await fromTable(admin, DATABASE_TABLES.PROFILES)
        .select('id')
        .in('id', buyers)
        .lte('created_at', pot.created_at)) as { data: Array<{ id: string }> | null })
    : { data: [] };
  const counts = new Set((known ?? []).map(p => p.id));
  return Promise.all(
    projects.map(async project => {
      const perPerson = new Map<string, number>();
      for (const p of payments) {
        if (
          p.entity_id === project.id &&
          counts.has(p.buyer_id) &&
          p.buyer_id !== project.user_id
        ) {
          const value = await valueIn(p, pot.currency);
          perPerson.set(p.buyer_id, (perPerson.get(p.buyer_id) ?? 0) + value);
        }
      }
      return [...perPerson.values()].filter(v => v > 0);
    })
  );
}

const stateOf = (pot: PotRow, now: Date): MatchingView['state'] =>
  pot.settled_at ? 'settled' : new Date(pot.closes_at) > now ? 'open' : 'counting';

export const canSettle = (pot: PotRow, now: Date) =>
  !pot.settled_at && now.getTime() - new Date(pot.closes_at).getTime() >= MATCHING.SETTLE_MS;

export async function potView(
  admin: AnySupabaseClient,
  pot: PotRow,
  viewerId: string | null,
  now: Date = new Date()
): Promise<MatchingView> {
  const { data: rows, error } = (await fromTable(admin, DATABASE_TABLES.MATCHING_PROJECTS)
    .select('pot_id, project_id, share, people')
    .eq('pot_id', pot.id)) as { data: PotProjectRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  const inPot = rows ?? [];
  const { data: found } = (await fromTable(admin, getTableName('project'))
    .select('id, title, user_id')
    .in(
      'id',
      inPot.map(r => r.project_id)
    )) as { data: ProjectRow[] | null };
  const projects = found ?? [];
  const amount = Number(pot.amount);
  const state = stateOf(pot, now);

  let shares: Array<{ share: number; people: number }>;
  if (state === 'settled') {
    const fixed = new Map(inPot.map(r => [r.project_id, r]));
    shares = projects.map(p => ({
      share: Number(fixed.get(p.id)?.share ?? 0),
      people: fixed.get(p.id)?.people ?? 0,
    }));
  } else {
    const given = await givenByPeople(admin, pot, projects);
    const parts = divide(amount, pot.currency, given);
    shares = given.map((g, i) => ({ share: parts[i], people: g.length }));
  }
  const kept =
    state === 'settled' && projects.length
      ? await paymentsTo(
          admin,
          projects.map(p => p.id),
          pot.closes_at,
          null,
          pot.sponsor_id
        )
      : [];
  const paidFor = (projectId: string) => {
    const mine = kept.filter(p => p.entity_id === projectId);
    return mine.some(p => p.status === PAID) ? 'yes' : mine.length ? 'reported' : 'no';
  };
  return {
    id: pot.id,
    sponsor: (await shownPeople(admin, [pot.sponsor_id]))(pot.sponsor_id),
    mine: pot.sponsor_id === viewerId,
    amount,
    currency: pot.currency,
    closesAt: pot.closes_at,
    state,
    projects: projects
      .map((p, i) => ({
        projectId: p.id,
        title: p.title,
        ...shares[i],
        paid: paidFor(p.id) as MatchingView['projects'][number]['paid'],
      }))
      .sort((a, b) => b.share - a.share || a.title.localeCompare(b.title)),
  };
}

export async function potById(admin: AnySupabaseClient, id: string): Promise<PotRow | null> {
  const { data } = (await fromTable(admin, DATABASE_TABLES.MATCHING_POTS)
    .select(POT_COLUMNS)
    .eq('id', id)
    .maybeSingle()) as { data: PotRow | null };
  return data;
}

export async function potsOf(admin: AnySupabaseClient, sponsorId: string): Promise<PotRow[]> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.MATCHING_POTS)
    .select(POT_COLUMNS)
    .eq('sponsor_id', sponsorId)
    .order('created_at', { ascending: false })
    .limit(20)) as { data: PotRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  return data ?? [];
}

/** What is being added on top for one project right now. The sum that ends first. */
export async function potForProject(
  admin: AnySupabaseClient,
  projectId: string,
  now: Date = new Date()
): Promise<PotRow | null> {
  const { data: rows } = (await fromTable(admin, DATABASE_TABLES.MATCHING_PROJECTS)
    .select('pot_id')
    .eq('project_id', projectId)) as { data: Array<{ pot_id: string }> | null };
  if (!rows?.length) {
    return null;
  }
  const { data } = (await fromTable(admin, DATABASE_TABLES.MATCHING_POTS)
    .select(POT_COLUMNS)
    .in(
      'id',
      rows.map(r => r.pot_id)
    )
    .gte('closes_at', now.toISOString())
    .order('closes_at', { ascending: true })
    .limit(1)) as { data: PotRow[] | null };
  return data?.[0] ?? null;
}
