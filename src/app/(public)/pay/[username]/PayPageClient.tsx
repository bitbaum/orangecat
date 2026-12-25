'use client';

/**
 * The payer's view of a pay link.
 *
 * Prefills from the URL are treated as suggestions: the amount lands in the
 * input and the note is shown as context, but the payer can change either.
 * An amount we cannot parse is reported in place — a link that silently drops
 * its amount and renders a blank form is the failure mode that makes people
 * distrust payment links.
 *
 * Every way the recipient takes is offered as an equal: the payer picks Bitcoin
 * (the invoice is minted from the recipient's own wallet), Twint, PayPal or
 * another, and the amount follows them between ways. The page is only a dead
 * end when there is no way at all.
 */

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AddWalletNudge } from '@/components/money/AddWalletNudge';
import { AmountField } from '@/components/money/AmountField';
import { OtherWaysToPay } from '@/components/payment/OtherWaysToPay';
import { PayClaimedStep } from '@/components/payment/PaySteps';
import { BITCOIN_WAY, WayChooser } from '@/components/payment/WayChooser';
import { ClaimButton } from '@/components/requests/ClaimButton';
import { PaidInAnotherApp, waitingWay } from '@/components/payment/PaidInAnotherApp';
import { PayFlow } from '@/components/payment/PayFlow';
import { Button } from '@/components/ui/Button';
import { parsePayPrefill, PAY_COPY, PAY_MAX_BTC, PAY_MIN_BTC } from '@/config/pay';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/hooks/useAuth';
import { useTypedAmount } from '@/hooks/useTypedAmount';
import type { PayerRequest } from '@/domain/payments/requestAnswers';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

interface PayPageClientProps {
  username: string;
  recipientName: string;
  /** Where an Ask about an on-request rail lands. */
  recipientId: string;
  /** Resolved on the server so the amount field is there on the first paint. */
  canReceive: boolean;
  /** The recipient's other ways to be paid, resolved on the server. */
  methods: PublicPaymentMethod[];
  /** The link came from a request that already has its payment. */
  requestPaid?: boolean;
  /** An open request asked in a currency, worth this much Bitcoin today. Beats the link's number. */
  requestAmountBtc?: number | null;
  /** The open request this link answers, when the viewer is the person it was sent to. */
  payerRequest?: PayerRequest | null;
}

export function PayPageClient({
  username,
  recipientName,
  recipientId,
  canReceive,
  methods,
  requestPaid = false,
  requestAmountBtc = null,
  payerRequest = null,
}: PayPageClientProps) {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const prefill = useMemo(() => parsePayPrefill(searchParams), [searchParams]);
  const [amountBtc, setAmountBtc] = useState(requestAmountBtc ?? prefill.amountBtc ?? 0);
  // PayFlow starts over when its first amount changes, so it is given the figure
  // from the moment Bitcoin was picked, never the one being typed.
  const [bitcoinStartBtc, setBitcoinStartBtc] = useState(amountBtc);
  // One way needs no question. With several, the payer chooses; nothing is chosen for them.
  const wayCount = methods.length + (canReceive ? 1 : 0);
  const [way, setWay] = useState<string | null>(
    wayCount === 1 ? (canReceive ? BITCOIN_WAY : methods[0].id) : null
  );

  const typed = useTypedAmount(amountBtc);
  // A payment reported here earlier is still waiting: open on it, not on the question.
  useEffect(() => {
    const waiting = waitingWay({ recipientId }, methods);
    if (waiting && !payerRequest) {
      setWay(waiting);
    }
  }, [recipientId, methods, payerRequest]);

  const noteSlot = prefill.note ? (
    <p className="rounded-md border border-subtle bg-surface-raised/40 px-3 py-2 text-center text-sm text-fg-secondary">
      {PAY_COPY.requestedFor(prefill.note)}
    </p>
  ) : null;

  const amountErrorSlot = prefill.amountError ? (
    <p className="flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning-subtle px-3 py-2 text-sm text-fg-secondary">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
      <span>{prefill.amountError}</span>
    </p>
  ) : null;

  // Nothing to pay with, anywhere: say why, and let the payer ask them.
  if (!canReceive && methods.length === 0) {
    // Unless the visitor is the owner: the way forward is to add a wallet, not
    // to message themselves about it.
    if (user?.id === recipientId) {
      return (
        <div className="rounded-md border border-subtle bg-surface-raised/40 px-4 py-5 text-center text-sm text-fg-secondary">
          <p>{PAY_COPY.ownerNoWallet}</p>
          <div className="flex justify-center">
            <Button href={ROUTES.RECEIVE}>{PAY_COPY.ownerAddWallet}</Button>
          </div>
        </div>
      );
    }
    return (
      <div className="rounded-md border border-subtle bg-surface-raised/40 px-4 py-5 text-center text-sm text-fg-secondary">
        <p>{PAY_COPY.noWallet(recipientName)}</p>
        <div className="flex justify-center">
          <AddWalletNudge name={recipientName} recipientId={recipientId} />
        </div>
      </div>
    );
  }

  if (requestPaid) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <CheckCircle2 className="h-12 w-12 text-status-positive" aria-hidden="true" />
        <p className="font-heading text-xl font-semibold tracking-display text-fg-primary">
          {PAY_COPY.requestPaidTitle}
        </p>
        <p className="max-w-xs text-sm text-fg-secondary">
          {PAY_COPY.requestPaidBody(recipientName)}
        </p>
      </div>
    );
  }

  if (payerRequest?.claimedWith) {
    return (
      <PayClaimedStep body={PAY_COPY.requestClaimedBody(recipientName, payerRequest.claimedWith)} />
    );
  }

  const choose = (next: string) => {
    setBitcoinStartBtc(amountBtc);
    setWay(next);
  };
  const method = methods.find(row => row.id === way);
  const whereToPay = (row: PublicPaymentMethod) => (
    <>
      <AmountField
        value={amountBtc}
        onChange={setAmountBtc}
        minBtc={PAY_MIN_BTC}
        maxBtc={PAY_MAX_BTC}
      />
      {amountErrorSlot}
      <OtherWaysToPay
        recipientName={recipientName}
        recipientId={recipientId}
        methods={[row]}
        amountBtc={amountBtc}
        afterBitcoin={false}
      />
    </>
  );

  return (
    <div className="space-y-6">
      {noteSlot}
      {wayCount > 1 && (
        <WayChooser bitcoin={canReceive} methods={methods} chosen={way} onChoose={choose} />
      )}

      {way === BITCOIN_WAY && (
        <PayFlow
          username={username}
          recipientName={recipientName}
          initialCanReceive={canReceive}
          // What the page holds: an ask made in a currency is worth today's
          // Bitcoin, not the Bitcoin frozen into a link that may be days old,
          // and an amount typed for another way comes along.
          initialAmountBtc={bitcoinStartBtc}
          requestId={prefill.requestId}
          onAmountChange={setAmountBtc}
          words={PAY_COPY}
          receiptNote={prefill.note}
          beforeActionSlot={amountErrorSlot}
        />
      )}

      {method &&
        (payerRequest && method.handle ? (
          <ClaimButton
            key={method.id}
            requestId={payerRequest.id}
            method={method.method}
            askerName={recipientName}
          >
            {whereToPay(method)}
          </ClaimButton>
        ) : (
          <PaidInAnotherApp
            key={method.id}
            to={{ recipientId }}
            way={method}
            recipientName={recipientName}
            amount={typed}
          >
            {whereToPay(method)}
          </PaidInAnotherApp>
        ))}
    </div>
  );
}
