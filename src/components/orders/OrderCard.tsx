'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { API_ROUTES } from '@/config/api-routes';
import { STATUS } from '@/config/database-constants';
import { ORDER_COPY, ORDER_SENT_COPY, ORDER_STATUS_LABEL } from '@/config/orders';
import { unwrapApiResponse } from '@/lib/api/client-response';
import { PAYMENT_METHODS, isPaymentMethodId } from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { displayBTC, formatCurrency } from '@/services/currency';
import type { MyOrder } from '@/domain/commerce/orders';

/** One paid order, from the reader's side: what, who, how much, their note. */
export function OrderCard({ order }: { order: MyOrder }) {
  const { formatAmountBtc, displayCurrency } = useDisplayCurrency();
  const { formatDate } = useDisplayDate();
  const selling = order.role === 'seller';
  const who = order.counterpartyName || ORDER_COPY.someone;
  const when = order.paidAt ?? order.createdAt;
  const [status, setStatus] = useState(order.status);
  const [marking, setMarking] = useState(false);
  // The seller's one step on a paid order. A booking's order is settled by the
  // booking, and a ticket is the delivery of an event's order.
  const canMarkSent =
    selling && status === STATUS.ORDERS.PAID && !order.bookingId && order.entityType !== 'event';

  const markSent = async () => {
    setMarking(true);
    try {
      const res = await fetch(API_ROUTES.ORDER_SENT(order.id), { method: 'POST' });
      await unwrapApiResponse<unknown>(res, ORDER_SENT_COPY.failed);
      setStatus(STATUS.ORDERS.SHIPPED);
      toast.success(ORDER_SENT_COPY.done);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : ORDER_SENT_COPY.failed);
    } finally {
      setMarking(false);
    }
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <div className="min-w-0">
            <p className="mb-0 truncate font-medium text-fg-primary">{order.title}</p>
            <p className="mb-0 text-sm text-fg-secondary">
              {selling ? ORDER_COPY.soldTo : ORDER_COPY.boughtFrom}{' '}
              {order.counterpartyUsername ? (
                <Link
                  href={ROUTES.PROFILES.VIEW(order.counterpartyUsername)}
                  className="underline underline-offset-2"
                >
                  {who}
                </Link>
              ) : (
                who
              )}
              {order.guest && ` (${ORDER_COPY.noAccount})`}
              {when && <> · {formatDate(when)}</>}
            </p>
          </div>
          <p className="mb-0 shrink-0 text-sm text-fg-secondary">
            <span className="font-medium text-fg-primary">
              {order.paidIn
                ? formatCurrency(order.paidIn.amount, order.paidIn.currency)
                : formatAmountBtc(order.amountBtc)}
            </span>
            {order.paidIn && isPaymentMethodId(order.paidIn.method) ? (
              <> · {PAYMENT_METHODS[order.paidIn.method].name}</>
            ) : (
              displayCurrency !== 'BTC' && (
                <span className="tabular-nums"> · {displayBTC(order.amountBtc)}</span>
              )
            )}{' '}
            · {ORDER_STATUS_LABEL[status]}
          </p>
        </div>

        {(order.buyerNote || (selling && order.guest)) && (
          <div className="rounded-md border border-subtle bg-surface-raised/40 px-3 py-2">
            {order.buyerNote ? (
              <>
                <p className="mb-0 text-xs font-medium uppercase tracking-label text-fg-tertiary">
                  {selling ? ORDER_COPY.noteFromBuyer : ORDER_COPY.yourNote}
                </p>
                <p className="mb-0 mt-1 whitespace-pre-wrap text-sm text-fg-primary break-words">
                  {order.buyerNote}
                </p>
              </>
            ) : (
              <p className="mb-0 text-sm text-fg-secondary">{ORDER_COPY.guestNoNote}</p>
            )}
          </div>
        )}

        {canMarkSent && (
          <Button variant="primary" size="sm" isLoading={marking} onClick={() => void markSent()}>
            {marking ? ORDER_SENT_COPY.working : ORDER_SENT_COPY.action}
          </Button>
        )}

        <p className="mb-0 flex flex-wrap items-center gap-x-3 text-xs text-fg-tertiary">
          <span className="tabular-nums">{ORDER_COPY.ref(order.ref)}</span>
          {order.bookingId && (
            <Link
              href={ROUTES.DASHBOARD.BOOKINGS_VIEW(order.bookingId)}
              className="-my-3 inline-flex min-h-11 items-center underline underline-offset-2 hover:text-fg-secondary"
            >
              {ORDER_COPY.booking}
            </Link>
          )}
        </p>
      </CardContent>
    </Card>
  );
}
