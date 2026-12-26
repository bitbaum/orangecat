'use client';

/**
 * How a listing is paid: Bitcoin and every other way its owner takes.
 *
 * The owner's Twint, PayPal, bank account and the rest are listed on every
 * listing as they are on the owner's pay page, so a link sent to someone who
 * owns no Bitcoin still ends in a payment. Which kinds take them is one rule
 * (takesOtherWays, src/config/payment-flow.ts).
 */

import { useMemo, useState, type ReactNode } from 'react';
import { AmountField } from '@/components/money/AmountField';
import { Button } from '@/components/ui/Button';
import type { ContributionBoundsBtc } from '@/config/contribution-terms';
import type { EntityType } from '@/config/entity-registry';
import { PAY_MAX_BTC, PAY_MIN_BTC } from '@/config/pay';
import { takesOtherWays } from '@/config/payment-flow';
import { useTypedAmount } from '@/hooks/useTypedAmount';
import { useWayToPay } from '@/hooks/useWayToPay';
import { BITCOIN_WAY } from '@/lib/payments/best-way';
import { inquiryHref } from '@/features/messaging/lib/draft';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';
import { NoWalletYetNotice } from './NoWalletYetNotice';
import { OtherWaysToPay } from './OtherWaysToPay';
import { PaidInAnotherApp, waitingWay, type DirectTarget } from './PaidInAnotherApp';
import { WayChooser } from './WayChooser';

/** What the two components below need to know about the listing. */
export interface ListingWays {
  entityType: EntityType;
  entityId: string;
  entityTitle: string;
  priceAmount?: number;
  /** Currency the price is in; 'BTC' or omitted means BTC. */
  priceCurrency?: string;
  recipientName: string | null;
  /** The owner's auth user id: where an Ask lands. Null when no owner was found. */
  sellerUserId: string | null;
  methods: PublicPaymentMethod[];
  /** What an investment states as its smallest and largest amount. */
  bounds?: ContributionBoundsBtc | null;
  /** The sum the amount field opens at, in BTC; the payer can change it. */
  openingBtc?: number;
  /** The listing's own path, for the message an Ask opens. */
  askPath: string;
}

export function listingTakesOtherWays(ways: ListingWays): boolean {
  return !!ways.sellerUserId && takesOtherWays(ways.entityType, ways.methods.length);
}

/**
 * Every way to pay this listing: the likeliest one open, the rest a tap away.
 * Bitcoin is the form passed in; any other is paid in its own app and reported. With
 * nothing but Bitcoin the form stands alone and no question is asked.
 */
export function ListingWaysToPay({
  ways,
  bitcoin = null,
}: {
  ways: ListingWays;
  bitcoin?: ReactNode;
}) {
  const { priceAmount, priceCurrency, sellerUserId, bounds } = ways;
  // Null until the payer types, so the opening sum follows the rate as it lands.
  const [chosenBtc, setAmountBtc] = useState<number | null>(null);
  const amountBtc = chosenBtc ?? ways.openingBtc ?? 0;
  const typed = useTypedAmount(amountBtc);
  const target: DirectTarget = useMemo(
    () => ({
      entityType: ways.entityType,
      entityId: ways.entityId,
      hasPrice: !!priceAmount,
    }),
    [ways.entityType, ways.entityId, priceAmount]
  );
  const only = !bitcoin && ways.methods.length === 1 ? ways.methods[0].id : null;
  const [way, choose] = useWayToPay({
    bitcoin: !!bitcoin,
    methods: ways.methods,
    findWaiting: () => waitingWay(target, ways.methods),
  });

  if (!listingTakesOtherWays(ways) || !sellerUserId) {
    return <>{bitcoin}</>;
  }
  const payee = ways.recipientName || 'the owner';
  // A price stated in a currency of its own, as opposed to one in BTC.
  const stated =
    priceAmount && priceCurrency && priceCurrency !== 'BTC'
      ? { value: priceAmount, currency: priceCurrency }
      : undefined;
  const method = ways.methods.find(row => row.id === way);

  return (
    <div className="space-y-4">
      {!only && (
        <WayChooser bitcoin={!!bitcoin} methods={ways.methods} chosen={way} onChoose={choose} />
      )}
      {way === BITCOIN_WAY && bitcoin}
      {method && (
        <PaidInAnotherApp
          key={method.id}
          to={target}
          way={method}
          recipientName={payee}
          amount={typed}
        >
          {!priceAmount && (
            <AmountField
              value={amountBtc}
              onChange={setAmountBtc}
              minBtc={bounds?.minBtc ?? PAY_MIN_BTC}
              maxBtc={bounds?.maxBtc ?? PAY_MAX_BTC}
            />
          )}
          <OtherWaysToPay
            recipientName={payee}
            recipientId={sellerUserId}
            methods={[method]}
            amountBtc={priceAmount && !stated ? priceAmount : amountBtc}
            // A stated price in a currency goes into a pay link as it stands.
            price={stated}
            purpose={ways.entityTitle}
            named={!only}
            afterBitcoin={false}
          />
        </PaidInAnotherApp>
      )}
    </div>
  );
}

/**
 * Where a Bitcoin pay form would be, when no Bitcoin payment can reach the
 * owner. With another way listed, that way is the answer. With none, say so
 * and give the visitor the one thing that still moves them forward: a message
 * to the owner about this listing, through sign-in when needed. A bare
 * sentence here was a dead end under a price and a stock count.
 */
export function ListingWithoutBitcoin({ ways }: { ways: ListingWays }) {
  if (listingTakesOtherWays(ways)) {
    return <ListingWaysToPay ways={ways} />;
  }
  return (
    <NoWalletYetNotice payee={ways.recipientName || undefined}>
      {ways.sellerUserId && (
        <Button
          variant="primary"
          className="mt-4 w-full min-h-11"
          // Signed out, the middleware sends this through sign-in and back.
          href={inquiryHref(ways.sellerUserId, { title: ways.entityTitle, path: ways.askPath })}
        >
          Ask how to pay
        </Button>
      )}
    </NoWalletYetNotice>
  );
}
