'use client';

/**
 * One side of the request ledger — what you owe, or what you are owed.
 *
 * Every row leads with the amount and names the other person. An earlier
 * version listed bare amounts and statuses, which is unreadable: "0.0005 BTC ·
 * Pending" gives you nothing to decide with.
 *
 * An incoming request carries its own Pay button, so answering "someone asked
 * me for money" never depends on still having their notification.
 */

import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { MoneyFigure } from '@/components/money/MoneyFigure';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import type { PaymentRequestRow } from '@/services/payment-requests/request-client';
import { requestAmountLabel } from '@/components/requests/request-amount';
import { PAYMENT_METHODS, isPaymentMethodId } from '@/config/payment-methods';
import { REQUEST_COPY } from '@/config/payment-requests';
import { buildPayUrl, payLinkOrigin } from '@/config/pay';

const STATUS_STYLES: Record<PaymentRequestRow['status'], string> = {
  pending: 'text-fg-secondary',
  paid: 'text-status-positive',
  declined: 'text-fg-tertiary',
  cancelled: 'text-fg-tertiary',
};

export function RequestList({
  title,
  emptyText,
  emptyIcon: EmptyIcon,
  rows,
  direction,
  onClose,
  onAnswer,
}: {
  title: string;
  emptyText: string;
  emptyIcon: LucideIcon;
  rows: PaymentRequestRow[];
  direction: 'incoming' | 'outgoing';
  onClose: (id: string) => void;
  /** The asker's answer to "I've paid": it arrived, or not yet. */
  onAnswer?: (id: string, arrived: boolean) => void;
}) {
  const { formatAmountBtc } = useDisplayCurrency();

  return (
    <section className="mt-8">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-caps text-fg-tertiary">
        {title}
      </h2>

      {rows.length === 0 ? (
        <p className="mb-0 flex items-center gap-2 rounded-lg border border-subtle px-3 py-4 text-sm text-fg-tertiary">
          <EmptyIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {emptyText}
        </p>
      ) : (
        <ul className="divide-y divide-subtle rounded-lg border border-subtle">
          {rows.map(row => {
            const name = row.counterparty_name ?? REQUEST_COPY.unknownParty;
            const pending = row.status === 'pending';
            const claimed = pending && !!row.claimed_at;
            const claimedWith =
              row.claimed_method && isPaymentMethodId(row.claimed_method)
                ? PAYMENT_METHODS[row.claimed_method].name
                : REQUEST_COPY.unknownMethod;
            // The ask is a suggestion: the pay page opens prefilled and stays
            // editable, exactly like a shared pay link.
            const payHref =
              pending && !claimed && direction === 'incoming' && row.counterparty_username
                ? buildPayUrl(payLinkOrigin(), row.counterparty_username, {
                    amountBtc: row.amount_btc,
                    note: row.note ?? undefined,
                    requestId: row.id,
                  })
                : null;
            const close = (
              <Button
                variant="outline"
                size="sm"
                className={payHref ? 'w-full' : undefined}
                onClick={() => onClose(row.id)}
              >
                {direction === 'incoming' ? REQUEST_COPY.decline : REQUEST_COPY.cancel}
              </Button>
            );
            return (
              <li key={row.id} className="px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <MoneyFigure
                      label={requestAmountLabel(row, formatAmountBtc)}
                      size="md"
                      className="justify-start"
                    />
                    <p className="mb-0 truncate text-sm text-fg-secondary">
                      {direction === 'incoming' ? REQUEST_COPY.from(name) : REQUEST_COPY.to(name)}
                      {row.note ? ` · ${row.note}` : ''}
                    </p>
                    <p className={`mb-0 text-xs ${STATUS_STYLES[row.status]}`}>
                      {!claimed
                        ? REQUEST_COPY.statusLabels[row.status]
                        : direction === 'incoming'
                          ? REQUEST_COPY.claimedIncoming
                          : REQUEST_COPY.claimedOutgoing(name, claimedWith)}
                    </p>
                  </div>
                  {/* One action sits beside the row. */}
                  {pending && !claimed && !payHref && <div className="shrink-0">{close}</div>}
                </div>

                {claimed && direction === 'outgoing' && onAnswer && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button size="sm" className="w-full" onClick={() => onAnswer(row.id, true)}>
                      {REQUEST_COPY.arrived}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => onAnswer(row.id, false)}
                    >
                      {REQUEST_COPY.notArrived}
                    </Button>
                  </div>
                )}

                {/* Two actions are two equal cells under the text, so the note
                    keeps the row's full width instead of reading "Dinn…". */}
                {payHref && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button variant="primary" size="sm" className="w-full" href={payHref}>
                      {REQUEST_COPY.pay}
                    </Button>
                    {close}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
