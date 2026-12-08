/**
 * Barter contracts — two people trade what they have, and OrangeCat keeps the
 * tally of what was delivered.
 *
 * Who may do what:
 *   - party A (the proposer) writes the proposal through their OWN client, so
 *     the insert policy (created_by = auth.uid(), status draft|proposed) is
 *     what enforces authorship;
 *   - party B accepts or declines; party A may withdraw while it is proposed;
 *   - on a delivery, the giver marks it delivered and only the receiver
 *     confirms it.
 * Every status change after the proposal is a SYSTEM write (service role),
 * made only after this file has checked the caller holds the right party's
 * actor. Both sides have an interest in each answer, so neither may write it
 * directly (the same rule as payment requests and payment intents).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ROUTES } from '@/config/routes';
import {
  BARTER_CONTRACT_TYPE,
  BARTER_COPY,
  barterTermsSchema,
  type BarterResponse,
  type BarterTerms,
  type CreateBarterInput,
  type DeliveryAction,
  type DeliveryStatus,
} from '@/config/barter';
import { findActorByHandle, getUserActorId, getUserActorIds } from '@/domain/actors';
import { actorNames, nameOf, type ActorName } from '@/domain/actors/names';
import { planDeliveries } from '@/domain/barter/schedule';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { logger } from '@/utils/logger';

type Side = 'a' | 'b';

interface ContractRow {
  id: string;
  party_a_actor_id: string | null;
  party_b_actor_id: string | null;
  terms: unknown;
  status: string;
  created_at: string;
  activated_at: string | null;
  completed_at: string | null;
}

interface DeliveryRow {
  id: string;
  contract_id: string;
  from_actor_id: string | null;
  to_actor_id: string | null;
  seq: number;
  what: string;
  due_on: string;
  status: DeliveryStatus;
  delivered_at: string | null;
  confirmed_at: string | null;
}

export interface BarterDeliveryView extends DeliveryRow {
  /** Whose turn: the caller gives this one, or receives it. */
  mine: 'give' | 'receive';
  /** The one action the caller can take on it now, if any. */
  canAct: DeliveryAction | null;
}

export interface BarterView {
  id: string;
  status: string;
  created_at: string;
  terms: BarterTerms;
  /** Which side of the terms is the caller's. */
  me: Side;
  other: ActorName;
  /** The answers the caller may give now (accept/decline for B, cancel for A). */
  canRespond: BarterResponse[];
  deliveries: BarterDeliveryView[];
  confirmed: number;
}

export type BarterFailureReason =
  | 'not_found'
  | 'no_actor'
  | 'partner_not_found'
  | 'partner_has_no_account'
  | 'self_barter'
  | 'invalid_terms'
  | 'not_allowed'
  | 'stale';

export interface BarterFailure {
  ok: false;
  reason: BarterFailureReason;
  message: string;
}

const fail = (reason: BarterFailureReason, message: string): BarterFailure => ({
  ok: false,
  reason,
  message,
});

const CONTRACT_COLUMNS =
  'id, party_a_actor_id, party_b_actor_id, terms, status, created_at, activated_at, completed_at';
const DELIVERY_COLUMNS =
  'id, contract_id, from_actor_id, to_actor_id, seq, what, due_on, status, delivered_at, confirmed_at';

const admin = () => getAdminClient() as unknown as SupabaseClient;

/** Propose a barter to another person. The caller is party A. */
export async function createBarter(
  supabase: SupabaseClient,
  userId: string,
  input: CreateBarterInput
): Promise<{ ok: true; id: string } | BarterFailure> {
  const { with_username, ...terms } = input;
  const parsedTerms = barterTermsSchema.safeParse(terms);
  if (!parsedTerms.success) {
    return fail('invalid_terms', 'Check the terms: each side needs what it gives and when.');
  }

  const mine = await getUserActorId(supabase, userId);
  if (!mine) {
    return fail('no_actor', 'Your account is not ready yet. Reload the page and try again.');
  }
  const partner = await findActorByHandle(admin(), with_username);
  if (!partner) {
    return fail('partner_not_found', `We couldn't find @${with_username.replace(/^@/, '')}.`);
  }
  if (!partner.userId) {
    return fail(
      'partner_has_no_account',
      'They need an account of their own to agree to a barter. Send them an invite first.'
    );
  }
  if (partner.userId === userId) {
    return fail('self_barter', 'A barter needs two people.');
  }

  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CONTRACTS)
    .insert({
      party_a_actor_id: mine,
      party_b_actor_id: partner.actorId,
      contract_type: BARTER_CONTRACT_TYPE,
      terms: parsedTerms.data,
      status: STATUS.CONTRACTS.PROPOSED,
      created_by: userId,
    })
    .select('id')
    .single();
  if (error || !data) {
    logger.error('barter insert failed', { error }, 'Barter');
    return fail('stale', 'Could not save that proposal. Try again.');
  }

  const id = (data as { id: string }).id;
  const names = await actorNames(admin(), [mine]);
  await notify(
    partner.userId,
    BARTER_COPY.notify.proposed(displayName(nameOf(names, mine)), parsedTerms.data.title),
    id
  );
  return { ok: true, id };
}

/** Every barter the caller is a party to, newest first. */
export async function listBarters(supabase: SupabaseClient, userId: string): Promise<BarterView[]> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CONTRACTS)
    .select(CONTRACT_COLUMNS)
    .eq('contract_type', BARTER_CONTRACT_TYPE)
    .order('created_at', { ascending: false })
    .limit(100);
  return views(supabase, userId, (data ?? []) as ContractRow[]);
}

/** One barter, or null when it does not exist or the caller is not a party. */
export async function getBarter(
  supabase: SupabaseClient,
  userId: string,
  id: string
): Promise<BarterView | null> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CONTRACTS)
    .select(CONTRACT_COLUMNS)
    .eq('id', id)
    .eq('contract_type', BARTER_CONTRACT_TYPE)
    .maybeSingle();
  if (!data) {
    return null;
  }
  const [view] = await views(supabase, userId, [data as ContractRow]);
  return view ?? null;
}

/** Accept or decline (party B), or withdraw (party A), while it is proposed. */
export async function respondToBarter(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  action: BarterResponse
): Promise<{ ok: true; status: string } | BarterFailure> {
  const barter = await getBarter(supabase, userId, id);
  if (!barter) {
    return fail('not_found', 'That barter was not found.');
  }
  if (!barter.canRespond.includes(action)) {
    return fail('not_allowed', 'That answer is not yours to give now.');
  }

  const next = action === 'accept' ? STATUS.CONTRACTS.ACTIVE : STATUS.CONTRACTS.CANCELLED;
  const now = new Date().toISOString();
  const { data: updated } = await fromTable(admin(), DATABASE_TABLES.CONTRACTS)
    .update({
      status: next,
      updated_at: now,
      ...(action === 'accept' ? { activated_at: now } : { terminated_at: now }),
    })
    .eq('id', id)
    .eq('status', STATUS.CONTRACTS.PROPOSED)
    .select('id, party_a_actor_id, party_b_actor_id');
  const row = (updated as ContractRow[] | null)?.[0];
  if (!row) {
    return fail('stale', 'Someone answered first. Reload to see where it stands.');
  }

  if (action === 'accept') {
    const plan = (side: Side, from: string | null, to: string | null) =>
      planDeliveries(barter.terms[side]).map(d => ({
        ...d,
        contract_id: id,
        from_actor_id: from,
        to_actor_id: to,
      }));
    const rows = [
      ...plan('a', row.party_a_actor_id, row.party_b_actor_id),
      ...plan('b', row.party_b_actor_id, row.party_a_actor_id),
    ];
    const { error } = await fromTable(admin(), DATABASE_TABLES.CONTRACT_DELIVERIES).insert(rows);
    if (error) {
      // Put it back to proposed so the person can try again, rather than
      // leaving an agreed barter with nothing on its schedule.
      logger.error('barter schedule insert failed', { error }, 'Barter');
      await fromTable(admin(), DATABASE_TABLES.CONTRACTS)
        .update({ status: STATUS.CONTRACTS.PROPOSED, activated_at: null })
        .eq('id', id);
      return fail('stale', 'Could not set up the schedule. Try again.');
    }
    const proposer = await userOf(row.party_a_actor_id);
    if (proposer) {
      await notify(
        proposer,
        BARTER_COPY.notify.accepted(displayName(barter.other), barter.terms.title),
        id
      );
    }
  }
  return { ok: true, status: next };
}

/** The giver marks a delivery delivered; the receiver confirms it. */
export async function actOnDelivery(
  supabase: SupabaseClient,
  userId: string,
  contractId: string,
  deliveryId: string,
  action: DeliveryAction
): Promise<{ ok: true; status: DeliveryStatus } | BarterFailure> {
  const barter = await getBarter(supabase, userId, contractId);
  const delivery = barter?.deliveries.find(d => d.id === deliveryId);
  if (!barter || !delivery) {
    return fail('not_found', 'That delivery was not found.');
  }
  if (delivery.canAct !== action) {
    return fail('not_allowed', 'That step is the other person’s to take.');
  }

  const now = new Date().toISOString();
  const [from, next, stamp] =
    action === 'deliver'
      ? (['due', 'delivered', { delivered_at: now, delivered_by: userId }] as const)
      : (['delivered', 'confirmed', { confirmed_at: now, confirmed_by: userId }] as const);
  const { data: updated } = await fromTable(admin(), DATABASE_TABLES.CONTRACT_DELIVERIES)
    .update({ status: next, ...stamp })
    .eq('id', deliveryId)
    .eq('contract_id', contractId)
    .eq('status', from)
    .select('id');
  if (!(updated as unknown[] | null)?.length) {
    return fail('stale', 'It changed in the meantime. Reload to see where it stands.');
  }

  if (action === 'deliver') {
    const receiver = await userOf(delivery.to_actor_id);
    const names = await actorNames(admin(), delivery.from_actor_id ? [delivery.from_actor_id] : []);
    if (receiver && delivery.from_actor_id) {
      await notify(
        receiver,
        BARTER_COPY.notify.delivered(
          displayName(nameOf(names, delivery.from_actor_id)),
          delivery.what
        ),
        contractId
      );
    }
  } else if (barter.deliveries.every(d => d.id === deliveryId || d.status === 'confirmed')) {
    await fromTable(admin(), DATABASE_TABLES.CONTRACTS)
      .update({ status: STATUS.CONTRACTS.COMPLETED, completed_at: now, updated_at: now })
      .eq('id', contractId)
      .eq('status', STATUS.CONTRACTS.ACTIVE);
  }
  return { ok: true, status: next };
}

async function views(
  supabase: SupabaseClient,
  userId: string,
  rows: ContractRow[]
): Promise<BarterView[]> {
  if (rows.length === 0) {
    return [];
  }
  const myActors = new Set(await getUserActorIds(supabase, userId));
  const { data: deliveryData } = await fromTable(supabase, DATABASE_TABLES.CONTRACT_DELIVERIES)
    .select(DELIVERY_COLUMNS)
    .in(
      'contract_id',
      rows.map(r => r.id)
    )
    .order('due_on', { ascending: true })
    .order('seq', { ascending: true });
  const deliveries = (deliveryData ?? []) as DeliveryRow[];
  const otherIds = rows
    .map(r => (myActors.has(r.party_a_actor_id ?? '') ? r.party_b_actor_id : r.party_a_actor_id))
    .filter((x): x is string => Boolean(x));
  const names = await actorNames(admin(), [...new Set(otherIds)]);

  return rows.flatMap(row => {
    const terms = barterTermsSchema.safeParse(row.terms);
    if (!terms.success) {
      return [];
    }
    const me: Side = myActors.has(row.party_a_actor_id ?? '') ? 'a' : 'b';
    const otherId = me === 'a' ? row.party_b_actor_id : row.party_a_actor_id;
    const own = deliveries
      .filter(d => d.contract_id === row.id)
      .map(d => {
        const mine: 'give' | 'receive' = myActors.has(d.from_actor_id ?? '') ? 'give' : 'receive';
        const canAct: DeliveryAction | null =
          row.status !== STATUS.CONTRACTS.ACTIVE
            ? null
            : mine === 'give' && d.status === 'due'
              ? 'deliver'
              : mine === 'receive' && d.status === 'delivered'
                ? 'confirm'
                : null;
        return { ...d, mine, canAct };
      });
    const proposed = row.status === STATUS.CONTRACTS.PROPOSED;
    const canRespond: BarterResponse[] = !proposed
      ? []
      : me === 'b'
        ? ['accept', 'decline']
        : ['cancel'];
    return [
      {
        id: row.id,
        status: row.status,
        created_at: row.created_at,
        terms: terms.data,
        me,
        other: otherId ? nameOf(names, otherId) : { actor_id: '', name: null, username: null },
        canRespond,
        deliveries: own,
        confirmed: own.filter(d => d.status === 'confirmed').length,
      },
    ];
  });
}

function displayName(name: ActorName): string {
  return name.name || (name.username ? `@${name.username}` : 'Someone');
}

async function userOf(actorId: string | null): Promise<string | null> {
  if (!actorId) {
    return null;
  }
  const { data } = await fromTable(admin(), DATABASE_TABLES.ACTORS)
    .select('user_id')
    .eq('id', actorId)
    .maybeSingle();
  return (data as { user_id: string | null } | null)?.user_id ?? null;
}

async function notify(userId: string, title: string, contractId: string): Promise<void> {
  try {
    await NotificationDispatcher.dispatch({
      userId,
      type: 'system',
      title,
      message: title,
      actionUrl: ROUTES.BARTER_DETAIL(contractId),
      data: { kind: 'barter', contractId },
    });
  } catch (error) {
    // The barter is real whether or not the bell rang; never fail it over this.
    logger.warn('barter notification failed', { error: String(error) }, 'Barter');
  }
}
