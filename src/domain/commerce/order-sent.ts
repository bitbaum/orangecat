/**
 * "Mark as sent": the seller says a paid order is on its way or handed over.
 *
 * The order moves from paid to sent, once, and the buyer is told in the bell.
 * No money moves and nothing about the payment changes; the order's row is
 * the only thing written. Orders are written by the server alone
 * (20261008170000), so this takes the server's client and checks the seller
 * itself: the update names the seller and the status it expects.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { ORDER_SENT_COPY } from '@/config/orders';
import { ROUTES } from '@/config/routes';
import { refuse, type ActResult } from '@/lib/act-result';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';

interface SentRow {
  id: string;
  buyer_id: string | null;
  entity_title: string;
}

export async function markOrderSent(
  admin: AnySupabaseClient,
  sellerId: string,
  orderId: string
): Promise<ActResult<{ status: string }>> {
  const { data, error } = (await fromTable(admin, DATABASE_TABLES.ORDERS)
    .update({ status: STATUS.ORDERS.SHIPPED })
    .eq('id', orderId)
    .eq('seller_id', sellerId)
    .eq('status', STATUS.ORDERS.PAID)
    .select('id, buyer_id, entity_title')) as { data: SentRow[] | null; error: unknown };
  if (error) {
    throw error;
  }
  const order = data?.[0];
  if (!order) {
    // Not theirs, not paid yet, or already marked: there is nothing to do twice.
    return refuse(409, ORDER_SENT_COPY.notNow);
  }
  if (order.buyer_id) {
    // A buyer without an account has no bell: the seller reaches them by their note.
    await NotificationDispatcher.dispatch({
      userId: order.buyer_id,
      type: 'payment',
      title: ORDER_SENT_COPY.buyerTitle(order.entity_title),
      message: ORDER_SENT_COPY.buyerMessage,
      data: { orderId: order.id, kind: 'order_sent' },
      actionUrl: ROUTES.DASHBOARD.ORDERS,
    });
  }
  return { ok: true, data: { status: STATUS.ORDERS.SHIPPED } };
}
