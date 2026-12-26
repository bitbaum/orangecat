/**
 * PublicEntityPaymentSection — Replaces static PublicEntityCTA on entity pages
 *
 * Shows contextual UI based on auth/ownership state:
 * - Not logged in: pay without an account (support, a purchase that is a real
 *   order, or a ticket bought by name)
 * - A listing that is booked first (a service): no purchase here at all — the
 *   page leads with Book and the payment is asked for on the accepted booking
 * - Logged in, IS the seller: SellerWalletBanner (prompt to connect wallet)
 * - Logged in, NOT the seller: PaymentButton (opens PaymentDialog)
 *
 * The owner's other ways to be paid (Twint, PayPal, a bank account…) are
 * offered beside Bitcoin as equals, as on their pay page. A listing whose
 * owner has one of those and no Bitcoin wallet is payable, and shows them in
 * place of "hasn't connected a wallet yet": most people a link is sent to do
 * not own Bitcoin.
 */

'use client';

import { Card, CardContent } from '@/components/ui/Card';
import { useAuth } from '@/hooks/useAuth';
import { useCurrencyConversion } from '@/hooks/useCurrencyConversion';
import { SellerRecord } from '@/components/reputation/SellerRecord';
import { useSellerPaymentMethods } from '@/hooks/useSellerPaymentMethods';
import { PaymentButton } from './PaymentButton';
import { PaymentExpectationNote } from './PaymentExpectationNote';
import { SellerWalletBanner } from './SellerWalletBanner';
import { OwnerCollectPanel } from './OwnerCollectPanel';
import { PublicSupportPanel } from './PublicSupportPanel';
import {
  ListingWaysToPay,
  ListingWithoutBitcoin,
  listingTakesOtherWays,
  type ListingWays,
} from './ListingOtherWays';
import { SignedOutPayment } from './SignedOutPayment';
import { OptionalSupportPanel } from './OptionalSupportPanel';
import { PlanStartCard, usePlanOrder } from './PlanOrder';
import type { ContributionBoundsBtc } from '@/config/contribution-terms';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { isBookedBeforePaid } from '@/config/payment-flow';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

interface PublicEntityPaymentSectionProps {
  entityType: EntityType;
  entityId: string;
  entityTitle: string;
  /** Who receives the money (the owner's name), for the support card's words. */
  recipientName?: string | null;
  /** Price amount in the entity's own currency (for fixed_price entities) */
  priceAmount?: number;
  /** Currency the price is denominated in (e.g. 'CHF'); 'BTC'/omitted → BTC */
  priceCurrency?: string;
  /** Seller's profile/actor ID for wallet lookup (null if no seller found) */
  sellerProfileId: string | null;
  /** Seller's auth.users ID for self-purchase detection (null if no seller found) */
  sellerUserId: string | null;
  /**
   * Seller's public receiving info, resolved server-side (no secrets): whether
   * a payment can reach them at all. `address` is null for NWC-only sellers.
   */
  sellerReceive: { method: 'nwc' | 'lightning_address' | 'onchain'; address: string | null } | null;
  /** An investment's stated minimum/maximum, in BTC (src/config/contribution-terms.ts). */
  contributionBounds?: ContributionBoundsBtc | null;
  /** Redirect path after sign-in */
  signInRedirect: string;
  /**
   * Paying for this grants something to the buyer's account (a pass), so it
   * cannot be bought without one: signed out, the way forward is signing in.
   */
  purchaseNeedsAccount?: boolean;
  /**
   * Set when this is a plan of another of our apps (src/config/plan-products.ts).
   * `start` is where such a purchase begins, when it needs an order made there.
   */
  plan?: { start: string | null } | null;
  /** The support card's title when the entity itself is supported ("Support Mira"). */
  supportTitle?: string;
  /** The sum this person is asked for (they promised it); they can change it. */
  openingAmount?: { value: number; currency: string };
  /** The owner's other ways to be paid, resolved server-side like their pay page's. */
  otherMethods?: PublicPaymentMethod[];
}

/** The way to pay, and above it what is known about the person who gets the money. */
export function PublicEntityPaymentSection(props: PublicEntityPaymentSectionProps) {
  const { user, isLoading } = useAuth();
  const { sellerUserId } = props;
  return (
    <div className="space-y-4">
      {sellerUserId && !isLoading && user?.id !== sellerUserId && (
        <SellerRecord key={user?.id} sellerUserId={sellerUserId} />
      )}
      <PaymentSection {...props} />
    </div>
  );
}

function PaymentSection({
  entityType,
  entityId,
  entityTitle,
  recipientName = null,
  priceAmount,
  priceCurrency,
  sellerProfileId,
  sellerUserId,
  sellerReceive,
  contributionBounds = null,
  signInRedirect,
  purchaseNeedsAccount = false,
  plan = null,
  supportTitle,
  openingAmount,
  otherMethods = [],
}: PublicEntityPaymentSectionProps) {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const meta = getEntityMetadata(entityType);
  // Use sellerUserId (auth.users ID) for wallet lookup — wallets are keyed by profile_id = auth user ID
  // sellerProfileId may be an actor ID for actor-owned entities, which won't match wallet.profile_id
  const { hasWallet, loading: walletLoading } = useSellerPaymentMethods(sellerUserId);
  const { convertToBTC } = useCurrencyConversion();
  const planOrder = usePlanOrder(entityId);
  // Without a rate there is no figure to open at (0), and the field opens as it always does.
  const openingBtc =
    (openingAmount &&
      Number(convertToBTC(openingAmount.value, openingAmount.currency).toFixed(8))) ||
    undefined;
  // A ticket needs a holder the door can scan. Paying the organizer's bare
  // address would take the money and leave no ticket, so a priced event never
  // shows it: signed out, the guest buys by name (the invoice carries it and
  // settlement issues the ticket); signed in, the ticket lands in the account.
  const bookedFirst = isBookedBeforePaid(entityType);

  // What the listing's other ways to be paid need to know (ListingOtherWays).
  const ways: ListingWays = {
    entityType,
    entityId,
    entityTitle,
    bounds: contributionBounds,
    priceAmount,
    priceCurrency,
    recipientName,
    sellerUserId,
    methods: otherMethods,
    openingBtc,
    askPath: signInRedirect,
  };
  const noWalletNotice = <ListingWithoutBitcoin ways={ways} />;

  // Auth still hydrating — show skeleton to avoid flash
  if (authLoading) {
    return (
      <Card>
        <CardContent className="pt-6 flex justify-center">
          <div className="h-11 w-full animate-pulse rounded-md bg-surface-raised" />
        </CardContent>
      </Card>
    );
  }

  if (plan?.start && !planOrder) {
    return <PlanStartCard href={plan.start} />;
  }

  // Not logged in — permissionless by default (SignedOutPayment).
  if (!isAuthenticated) {
    return (
      <SignedOutPayment
        entityType={entityType}
        entityId={entityId}
        entityTitle={entityTitle}
        recipientName={recipientName}
        priceAmount={priceAmount}
        priceCurrency={priceCurrency}
        sellerReceive={sellerReceive}
        contributionBounds={contributionBounds}
        signInRedirect={signInRedirect}
        purchaseNeedsAccount={purchaseNeedsAccount}
        supportTitle={supportTitle}
        ways={ways}
      />
    );
  }

  // Wait for wallet check before determining owner vs buyer UI
  if (walletLoading) {
    return (
      <Card>
        <CardContent className="pt-6 flex justify-center">
          <div className="h-11 w-full animate-pulse rounded-md bg-surface-raised" />
        </CardContent>
      </Card>
    );
  }

  // Logged in, IS the seller — show the owner-facing collect panel.
  // Prompts to connect a wallet when none is set; otherwise shows which address
  // receives funds plus share/QR so the owner can get paid.
  // Whoever sells our plans can buy one for themselves.
  const isOwner = !plan && !!sellerUserId && user?.id === sellerUserId;
  if (isOwner) {
    if (!hasWallet) {
      return (
        <SellerWalletBanner
          isOwner={true}
          hasWallet={hasWallet}
          otherWays={listingTakesOtherWays(ways) ? otherMethods.length : 0}
        />
      );
    }
    return (
      <OwnerCollectPanel
        entityType={entityType}
        entityId={entityId}
        entityTitle={entityTitle}
        priceAmount={priceAmount}
        priceCurrency={priceCurrency}
      />
    );
  }

  // Booked first, paid once the provider accepts (the booking carries the
  // payment): no purchase on the page, only the optional extra support.
  if (bookedFirst) {
    return hasWallet && meta.canReceiveSupport ? (
      <OptionalSupportPanel
        entityType={entityType}
        entityId={entityId}
        entityTitle={entityTitle}
        recipientName={recipientName}
      />
    ) : null;
  }

  // Logged in, NOT the seller, seller has no wallet — no purchase CTA. A greyed
  // "No wallet connected" button promised an action that could never complete;
  // say the true thing instead.
  if (!hasWallet) {
    return noWalletNotice;
  }

  if (meta.paymentPattern === 'none') {
    return meta.canReceiveSupport ? (
      <ListingWaysToPay
        ways={ways}
        bitcoin={
          <PublicSupportPanel
            entityType={entityType}
            entityId={entityId}
            entityTitle={entityTitle}
            recipientName={recipientName}
            title={supportTitle}
          />
        }
      />
    ) : null;
  }

  // Logged in, NOT the seller — show payment button + what the payment means.
  return (
    <div className="space-y-4">
      <ListingWaysToPay
        ways={ways}
        bitcoin={
          <Card>
            <CardContent className="pt-6 space-y-3">
              <PaymentButton
                entityType={entityType}
                entityId={entityId}
                entityTitle={entityTitle}
                priceBtc={priceAmount}
                priceCurrency={priceCurrency}
                sellerProfileId={sellerProfileId ?? undefined}
                recipientName={recipientName}
                sellerHasWallet={hasWallet}
                contributionBounds={contributionBounds}
                defaultAmount={openingBtc}
                className="w-full min-h-11"
              />
              <PaymentExpectationNote />
            </CardContent>
          </Card>
        }
      />
      {meta.canReceiveSupport && meta.paymentPattern === 'fixed_price' && (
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
