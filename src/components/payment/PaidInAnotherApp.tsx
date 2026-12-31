'use client';

/**
 * "I've paid", for a payment OrangeCat cannot see: Twint, PayPal, a bank, Zcash.
 *
 * The payer's word writes the payment down (an order, a contribution, a ticket
 * to come) and the person paid confirms it. The answer is waited for here and
 * kept on this device, so a buyer without an account still gets their order's
 * reference or their ticket after closing the page.
 *
 * A way whose details are shared only when asked shows no "I've paid" at
 * first: the payer cannot have paid a number this page never showed them. The
 * way to report stays one tap away, for the payer who asked and paid since.
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import { MoneyReceipt } from '@/components/money/MoneyReceipt';
import { OpenPlan } from './PlanOrder';
import { API_ROUTES } from '@/config/api-routes';
import type { EntityType } from '@/config/entity-registry';
import { GUEST_ORDER_NOTE_MAX, ORDER_COPY } from '@/config/orders';
import { DIRECT_COPY, PAYMENT_FLOW_COPY } from '@/config/payment-flow';
import { PAYMENT_METHODS, paymentMethodUrl, type PayAmount } from '@/config/payment-methods';
import { GUEST_NAME_MAX } from '@/domain/events/tickets';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';
import { useAuth } from '@/hooks/useAuth';
import { recall, remember } from '@/lib/payments/payer-memory';
import { usePublicPayment } from '@/hooks/usePublicPayment';
import { PublicPaymentProgress } from './PublicPaymentProgress';

/** Who or what is paid. A price is the listing's; anything else is the payer's choice. */
export type DirectTarget =
  { recipientId: string } | { entityType: EntityType; entityId: string; hasPrice: boolean };

const idOf = (to: DirectTarget) => ('recipientId' in to ? to.recipientId : to.entityId);
const waitingKey = (to: DirectTarget, wayId: string) => `oc:direct:${idOf(to)}:${wayId}`;

/** The way a payment reported on this device is still waiting in, if there is one. */
export function waitingWay(to: DirectTarget, methods: PublicPaymentMethod[]): string | null {
  try {
    return methods.find(m => window.localStorage.getItem(waitingKey(to, m.id)))?.id ?? null;
  } catch {
    return null;
  }
}

interface PaidInAnotherAppProps {
  to: DirectTarget;
  way: PublicPaymentMethod;
  recipientName: string;
  /** What the payer says they paid; null until there is an amount, ignored on a price. */
  amount: PayAmount | null;
  /** Where to pay. Gone once it is paid: a code left standing gets paid twice. */
  children?: ReactNode;
}

export function PaidInAnotherApp({
  to,
  way,
  recipientName,
  amount,
  children,
}: PaidInAnotherAppProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [orderRef, setOrderRef] = useState<string | null>(null);
  // The details are not on this page: asking comes before reporting.
  const [afterAsking, setAfterAsking] = useState(false);
  const app = PAYMENT_METHODS[way.method].name;
  const inPerson = PAYMENT_METHODS[way.method].region === 'in_person';
  const linked =
    PAYMENT_METHODS[way.method].handleKind !== 'address' &&
    !!way.handle &&
    !!paymentMethodUrl(way.method, way.handle);
  useEffect(() => setName(recall('name') ?? ''), []);

  const listing = 'entityType' in to ? to : null;
  const buying = !!listing?.hasPrice;
  const onPaid = useCallback(
    ({
      order_ref: ref,
      guest_ticket_path: ticket,
    }: {
      order_ref?: string;
      guest_ticket_path?: string;
    }) => {
      setOrderRef(ref ?? null);
      if (ticket) {
        router.push(ticket);
      }
    },
    [router]
  );
  const payment = usePublicPayment({
    resumeKey: waitingKey(to, way.id),
    onPaid,
    failedMessage: inPerson
      ? DIRECT_COPY.notSeenInPerson(recipientName)
      : DIRECT_COPY.notSeen(recipientName, app),
  });

  if (payment.phase === 'paid') {
    return (
      <MoneyReceipt
        title={DIRECT_COPY.confirmed(recipientName)}
        footnote={orderRef ? ORDER_COPY.ref(orderRef) : null}
      >
        {listing && <OpenPlan productId={listing.entityId} />}
      </MoneyReceipt>
    );
  }
  if (payment.phase !== 'choose') {
    return (
      <PublicPaymentProgress
        payment={payment}
        confirmationNote={
          inPerson ? DIRECT_COPY.waitingInPerson(recipientName) : DIRECT_COPY.waiting(recipientName)
        }
      />
    );
  }

  if (!way.handle && !afterAsking) {
    return (
      <div className="space-y-3">
        {children}
        <button
          type="button"
          onClick={() => setAfterAsking(true)}
          className="mx-auto flex min-h-11 items-center text-sm text-fg-secondary underline underline-offset-2 hover:text-fg-primary"
        >
          {DIRECT_COPY.paidAfterAsking}
        </button>
      </div>
    );
  }

  const nameMissing = buying && !user && !name.trim();
  const amountMissing = !buying && !(amount && amount.value > 0);
  const report = () =>
    payment.start(() => {
      remember('way', way.method);
      if (name.trim()) {
        remember('name', name.trim());
      }
      return fetch(API_ROUTES.PAYMENTS.DIRECT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(listing
            ? { entity_type: listing.entityType, entity_id: listing.entityId }
            : { recipient_id: idOf(to) }),
          way_id: way.id,
          ...(buying || !amount ? {} : { amount: amount.value, currency: amount.currency }),
          name: name.trim() || undefined,
          note: note.trim() || undefined,
        }),
      });
    });

  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        void report();
      }}
    >
      {children}
      {!user && (
        <Input
          label={buying ? DIRECT_COPY.nameLabel : DIRECT_COPY.nameLabelOptional}
          name="name"
          autoComplete="name"
          maxLength={GUEST_NAME_MAX}
          value={name}
          onChange={e => setName(e.target.value)}
          description={DIRECT_COPY.nameHint(recipientName)}
        />
      )}
      {buying && listing?.entityType !== 'event' && (
        <Textarea
          label={DIRECT_COPY.noteLabel}
          name="note"
          rows={2}
          maxLength={GUEST_ORDER_NOTE_MAX}
          value={note}
          onChange={e => setNote(e.target.value)}
          description={DIRECT_COPY.noteHint}
        />
      )}
      <Button
        type="submit"
        // Where a tap opens the app, that is the first step and the loud button.
        variant={linked ? 'outline' : 'primary'}
        className="w-full"
        disabled={nameMissing || amountMissing}
      >
        {inPerson ? DIRECT_COPY.handedOver : PAYMENT_FLOW_COPY.iPaid}
      </Button>
      <p className="mb-0 text-center text-xs text-fg-tertiary">
        {amountMissing
          ? DIRECT_COPY.amountFirst
          : inPerson
            ? DIRECT_COPY.hintInPerson(recipientName)
            : DIRECT_COPY.hint(recipientName)}
      </p>
    </form>
  );
}
