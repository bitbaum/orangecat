'use client';

/**
 * The payment section for someone who is not signed in — permissionless by
 * default: anyone can pay without an account, through a code minted on the
 * seller's own wallet (support, a purchase that is a real order, or a ticket
 * bought by name). The owner's other ways to be paid are offered beside it, and
 * stand in when the seller has no wallet; an honest notice when there is no way at all.
 */

import type { ContributionBoundsBtc } from '@/config/contribution-terms';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { isBookedBeforePaid } from '@/config/payment-flow';
import { ROUTES } from '@/config/routes';
import GuestTicketPurchase from '@/components/events/GuestTicketPurchase';
import { AccountPurchaseCard } from './AccountPurchaseCard';
import { GuestPurchasePanel } from './GuestPurchasePanel';
import { ListingWaysToPay, ListingWithoutBitcoin, type ListingWays } from './ListingOtherWays';
import { OptionalSupportPanel } from './OptionalSupportPanel';
import { PublicSupportPanel } from './PublicSupportPanel';

interface SignedOutPaymentProps {
  entityType: EntityType;
  entityId: string;
  entityTitle: string;
  recipientName: string | null;
  priceAmount?: number;
  priceCurrency?: string;
  /** Whether a Bitcoin payment can reach the seller at all (resolved server-side). */
  sellerReceive: object | null;
  contributionBounds: ContributionBoundsBtc | null;
  signInRedirect: string;
  /** Paying grants something to an account, so it cannot be bought without one. */
  purchaseNeedsAccount: boolean;
  supportTitle?: string;
  ways: ListingWays;
}

export function SignedOutPayment({
  entityType,
  entityId,
  entityTitle,
  recipientName,
  priceAmount,
  priceCurrency,
  sellerReceive,
  contributionBounds,
  signInRedirect,
  purchaseNeedsAccount,
  supportTitle,
  ways,
}: SignedOutPaymentProps) {
  const meta = getEntityMetadata(entityType);
  // A ticket needs a holder the door can scan: the guest buys by name (the
  // invoice carries it and settlement issues the ticket).
  const isTicket = entityType === 'event' && !!priceAmount;
  const bookedFirst = isBookedBeforePaid(entityType);
  const noWalletNotice = <ListingWithoutBitcoin ways={ways} />;

  if (meta.canReceiveSupport && meta.paymentPattern !== 'fixed_price') {
    return sellerReceive ? (
      <ListingWaysToPay
        ways={ways}
        bitcoin={
          <PublicSupportPanel
            entityType={entityType}
            entityId={entityId}
            entityTitle={entityTitle}
            recipientName={recipientName}
            bounds={contributionBounds}
            title={supportTitle}
          />
        }
      />
    ) : (
      noWalletNotice
    );
  }

  const optionalSupport = sellerReceive && meta.canReceiveSupport && (
    <OptionalSupportPanel
      entityType={entityType}
      entityId={entityId}
      entityTitle={entityTitle}
      recipientName={recipientName}
    />
  );

  // Booked first, paid once the provider accepts: the page's one action is
  // Book (in the lead), so there is no purchase here, with or without a wallet.
  if (bookedFirst) {
    return optionalSupport || null;
  }

  // A purchase without an account is a real order: a code for exactly the
  // price, minted on the seller's wallet (any kind of wallet, since the
  // server mints it), and the order the seller sees.
  if (!isTicket && sellerReceive && priceAmount) {
    return (
      <div className="space-y-4">
        {purchaseNeedsAccount ? (
          <AccountPurchaseCard signInHref={`${ROUTES.AUTH}?mode=login&from=${signInRedirect}`} />
        ) : (
          <ListingWaysToPay
            ways={ways}
            bitcoin={
              <GuestPurchasePanel
                entityType={entityType}
                entityId={entityId}
                entityTitle={entityTitle}
                recipientName={recipientName}
                priceAmount={priceAmount}
                priceCurrency={priceCurrency}
                signInHref={`${ROUTES.AUTH}?mode=login&from=${signInRedirect}`}
              />
            }
          />
        )}
        {optionalSupport}
      </div>
    );
  }

  if (isTicket && sellerReceive) {
    return (
      <div className="space-y-4">
        <ListingWaysToPay
          ways={ways}
          bitcoin={
            <GuestTicketPurchase eventId={entityId} eventPath={ROUTES.EVENTS.VIEW(entityId)} />
          }
        />
        {meta.canReceiveSupport && (
          <OptionalSupportPanel
            entityType={entityType}
            entityId={entityId}
            entityTitle={entityTitle}
            recipientName={recipientName}
          />
        )}
      </div>
    );
  }

  // No wallet: say so, with the message to the owner. A wallet but no price
  // (or a ticket with no wallet resolved above): nothing to buy here.
  return !sellerReceive ? noWalletNotice : optionalSupport || null;
}
