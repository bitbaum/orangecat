/**
 * Money that waits for this person: a payer who says they paid, and a paid
 * order that was not sent yet. Both are read as the payments and orders
 * tables hold them; nothing here changes a payment.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getEntityMetadata, isValidEntityType } from '@/config/entity-registry';
import { NEEDS_YOU_COPY, NEEDS_YOU_GROUP, NEEDS_YOU_PER_KIND } from '@/config/needs-you';
import { ORDER_SENT_COPY } from '@/config/orders';
import { PAYMENT_METHODS, isPaymentMethodId } from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';
import { fromTable } from '@/lib/supabase/untyped';
import { formatBtcForUser } from '@/services/currency/format-for-user.server';
import { formatCurrency } from '@/services/currency/formatting';
import { rowsOf, type FeedContext, type NeedsYouItem } from '../types';

interface ClaimRow {
  id: string;
  amount_btc: number | string;
  description: string | null;
  created_at: string;
  guest_name: string | null;
  buyer_id: string | null;
  direct_method: string | null;
  payment_method: string | null;
  stated_amount: number | string | null;
  stated_currency: string | null;
  entity_type: string | null;
  entity_id: string | null;
  intent_kind: string | null;
}

interface NameRow {
  id: string;
  name: string | null;
  username: string | null;
}

/** The names of a few people, by their id. */
export async function namesOf(
  ctx: FeedContext,
  ids: readonly string[]
): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return new Map();
  }
  const rows = await rowsOf<NameRow>(
    fromTable(ctx.db, DATABASE_TABLES.PROFILES).select('id, name, username').in('id', unique)
  );
  const names = new Map<string, string>();
  for (const row of rows) {
    const name = row.name?.trim() || row.username?.trim();
    if (name) {
      names.set(row.id, name);
    }
  }
  return names;
}

function appOf(row: Pick<ClaimRow, 'direct_method'>): string | null {
  const method = row.direct_method;
  return method && isPaymentMethodId(method) ? PAYMENT_METHODS[method].name : null;
}

/**
 * The page with "It arrived" on it. The same split the pages themselves make
 * (api/payments/recipient-confirmations): Requests answers a payment made in
 * another app and one to the person; a listing's page answers its own.
 */
function whereAnswered(row: ClaimRow): string {
  const type = row.entity_type;
  const elsewhere = row.payment_method === 'direct' || Boolean(row.direct_method);
  if (elsewhere || !type || !row.entity_id || !isValidEntityType(type)) {
    return ROUTES.REQUESTS;
  }
  return `${getEntityMetadata(type).publicBasePath}/${row.entity_id}`;
}

function whoClaims(row: ClaimRow, names: Map<string, string>): string {
  // In another app the payer's name is how the payment is found there.
  const known = row.direct_method && row.buyer_id ? names.get(row.buyer_id) : undefined;
  if (known) {
    return known;
  }
  const guest = row.guest_name?.trim();
  if (guest) {
    return guest;
  }
  if (row.intent_kind === 'purchase') {
    return NEEDS_YOU_COPY.claimABuyer;
  }
  return row.intent_kind === 'tip' ? NEEDS_YOU_COPY.claimSomeone : NEEDS_YOU_COPY.claimASupporter;
}

/** Somebody pressed "I've paid" and this person has not said whether it arrived. */
export async function claims(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const rows = await rowsOf<ClaimRow>(
    fromTable(ctx.db, DATABASE_TABLES.PAYMENT_INTENTS)
      .select(
        'id, amount_btc, description, created_at, guest_name, buyer_id, direct_method, payment_method, stated_amount, stated_currency, entity_type, entity_id, intent_kind'
      )
      .eq('seller_id', ctx.userId)
      .eq('status', STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED)
      .order('created_at', { ascending: true })
      .limit(NEEDS_YOU_PER_KIND)
  );
  if (rows.length === 0) {
    return [];
  }
  const names = await namesOf(
    ctx,
    rows.flatMap(r => (r.direct_method && r.buyer_id ? [r.buyer_id] : []))
  );
  return Promise.all(
    rows.map(async row => {
      const amount =
        row.stated_amount && row.stated_currency
          ? formatCurrency(Number(row.stated_amount), row.stated_currency)
          : await formatBtcForUser(ctx.db, ctx.userId, Number(row.amount_btc));
      const forWhat = row.description?.split(': ')[1]?.trim() || null;
      return {
        key: `claim:${row.id}`,
        kind: 'claim' as const,
        group: NEEDS_YOU_GROUP.claim,
        text: NEEDS_YOU_COPY.claim(whoClaims(row, names), amount, forWhat, appOf(row)),
        since: row.created_at,
        action: { label: NEEDS_YOU_COPY.act.arrived, href: whereAnswered(row) },
        // "Not yet" is only for another app, where the payer can look too.
        act: { type: 'claim' as const, id: row.id, canDeny: Boolean(row.direct_method) },
      };
    })
  );
}

interface OrderRow {
  id: string;
  payment_intent_id: string | null;
  buyer_id: string | null;
  entity_type: string;
  entity_title: string;
  created_at: string | null;
}

/** An order older than this that nobody marked is no longer a thing to do. */
const ORDER_LOOKBACK_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * A paid order the seller has not marked as sent. A booking's order is settled
 * by the booking, and a ticket is the delivery of an event's order.
 *
 * Only orders paid since "Mark as sent" exists: before that no order could be
 * marked, so every old sale would stand here as not sent.
 */
export async function unsentOrders(ctx: FeedContext): Promise<NeedsYouItem[]> {
  if (!ctx.startedAt) {
    return [];
  }
  const from = Math.max(ctx.startedAt.getTime(), ctx.now.getTime() - ORDER_LOOKBACK_MS);
  const rows = await rowsOf<OrderRow>(
    fromTable(ctx.db, DATABASE_TABLES.ORDERS)
      .select('id, payment_intent_id, buyer_id, entity_type, entity_title, created_at')
      .eq('seller_id', ctx.userId)
      .eq('status', STATUS.ORDERS.PAID)
      .is('booking_id', null)
      .neq('entity_type', 'event')
      .gte('created_at', new Date(from).toISOString())
      .order('created_at', { ascending: true })
      .limit(NEEDS_YOU_PER_KIND)
  );
  if (rows.length === 0) {
    return [];
  }
  const names = await namesOf(
    ctx,
    rows.flatMap(r => (r.buyer_id ? [r.buyer_id] : []))
  );
  return rows.map(row => ({
    key: `order:${row.id}`,
    kind: 'order' as const,
    group: NEEDS_YOU_GROUP.order,
    text: NEEDS_YOU_COPY.order(
      row.entity_title,
      row.buyer_id ? (names.get(row.buyer_id) ?? null) : null
    ),
    detail: NEEDS_YOU_COPY.orderDetail,
    since: row.created_at ?? ctx.now.toISOString(),
    action: { label: ORDER_SENT_COPY.action, href: ROUTES.DASHBOARD.ORDERS },
    act: { type: 'order' as const, id: row.id },
    // "Payment received" in the bell is about the same sale while it is unread.
    countedBy: row.payment_intent_id ? [`intent:${row.payment_intent_id}`] : [],
  }));
}
