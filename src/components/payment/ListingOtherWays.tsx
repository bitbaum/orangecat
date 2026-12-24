'use client';

/**
 * A listing's ways to be paid besides Bitcoin.
 *
 * The owner's Twint, PayPal, bank account and the rest are listed on every
 * listing as they are on the owner's pay page, so a link sent to someone who
 * owns no Bitcoin still ends in a payment. Which kinds take them is one rule
 * (takesOtherWays, src/config/payment-flow.ts).
 */

import { Button } from '@/components/ui/Button';
import { takesOtherWays } from '@/config/payment-flow';
import { inquiryHref } from '@/features/messaging/lib/draft';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';
import { NoWalletYetNotice } from './NoWalletYetNotice';
import { OtherWaysToPay } from './OtherWaysToPay';

/** What the two components below need to know about the listing. */
export interface ListingWays {
  entityType: string;
  entityTitle: string;
  priceAmount?: number;
  /** Currency the price is in; 'BTC' or omitted means BTC. */
  priceCurrency?: string;
  recipientName: string | null;
  /** The owner's auth user id: where an Ask lands. Null when no owner was found. */
  sellerUserId: string | null;
  methods: PublicPaymentMethod[];
  /** The listing's own path, for the message an Ask opens. */
  askPath: string;
}

export function listingTakesOtherWays(ways: ListingWays): boolean {
  return (
    !!ways.sellerUserId && takesOtherWays(ways.entityType, !!ways.priceAmount, ways.methods.length)
  );
}

/** The other ways, or nothing when this listing cannot be paid by them. */
export function ListingOtherWays({
  ways,
  afterBitcoin,
}: {
  ways: ListingWays;
  /** True under a Bitcoin way, so the heading says "other". */
  afterBitcoin: boolean;
}) {
  if (!listingTakesOtherWays(ways) || !ways.sellerUserId) {
    return null;
  }
  const { priceAmount, priceCurrency } = ways;
  // A price stated in a currency of its own, as opposed to one in BTC.
  const stated =
    priceAmount && priceCurrency && priceCurrency !== 'BTC'
      ? { value: priceAmount, currency: priceCurrency }
      : undefined;
  return (
    <OtherWaysToPay
      recipientName={ways.recipientName || 'the owner'}
      recipientId={ways.sellerUserId}
      methods={ways.methods}
      amountBtc={priceAmount && !stated ? priceAmount : 0}
      // A stated price in a currency goes into a pay link as it stands.
      price={stated}
      afterBitcoin={afterBitcoin}
    />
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
    return <ListingOtherWays ways={ways} afterBitcoin={false} />;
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
