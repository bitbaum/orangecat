// @vitest-environment jsdom
/**
 * A listing is payable by every way its owner accepts, not only by Bitcoin.
 *
 * Walked on orangecat.ch as a newcomer (2026-12-24): with Twint or PayPal set
 * up and no Bitcoin wallet, the pay page offered them and every listing said
 * "hasn't connected a wallet yet". Most people a link is sent to do not own
 * Bitcoin, so a fundraiser shared with friends could not be paid by them.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { PublicEntityPaymentSection } from '@/components/payment/PublicEntityPaymentSection';
import { SellerWalletBanner } from '@/components/payment/SellerWalletBanner';
import { PAYMENT_METHODS_COPY } from '@/config/payment-methods';
import { takesOtherWays } from '@/config/payment-flow';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

let viewer: string | null = null;
let ownerHasWallet = false;
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: viewer ? { id: viewer } : null,
    isAuthenticated: !!viewer,
    isLoading: false,
    hydrated: true,
  }),
}));
vi.mock('@/hooks/useSellerPaymentMethods', () => ({
  useSellerPaymentMethods: () => ({ hasWallet: ownerHasWallet, loading: false }),
}));
vi.mock('@/hooks/useUserCurrency', () => ({ useUserCurrency: () => 'CHF' }));
vi.mock('@/hooks/useCurrencyConversion', () => ({
  useCurrencyConversion: () => ({ convertFromBTC: (btc: number) => btc * 100_000 }),
}));
vi.mock('@/components/payment/PublicSupportPanel', () => ({
  PublicSupportPanel: () => <div data-testid="bitcoin" />,
}));
vi.mock('@/components/payment/GuestPurchasePanel', () => ({
  GuestPurchasePanel: () => <div data-testid="bitcoin" />,
  GUEST_PURCHASE_COPY: {},
}));
vi.mock('@/components/payment/OptionalSupportPanel', () => ({
  OptionalSupportPanel: () => null,
}));
vi.mock('@/components/events/GuestTicketPurchase', () => ({
  default: () => <div data-testid="ticket" />,
}));

afterEach(() => {
  cleanup();
  viewer = null;
  ownerHasWallet = false;
});

const PAYPAL: PublicPaymentMethod = {
  id: 'm1',
  method: 'paypal',
  handle: 'lena',
  label: null,
  visibility: 'public',
};

type Kind = 'project' | 'product' | 'service' | 'event';
const section = (entityType: Kind, over: Record<string, unknown> = {}) => (
  <PublicEntityPaymentSection
    entityType={entityType}
    entityId="e1"
    entityTitle="The school roof"
    recipientName="Lena"
    sellerProfileId="owner"
    sellerUserId="owner"
    sellerReceive={null}
    signInRedirect="/projects/e1"
    otherMethods={[PAYPAL]}
    {...over}
  />
);

describe('a listing whose owner has PayPal and no Bitcoin wallet', () => {
  it('offers PayPal where it used to say nobody can pay', () => {
    render(section('project'));
    expect(screen.getByText(PAYMENT_METHODS_COPY.publicOnlyHeading('Lena'))).toBeTruthy();
    expect(screen.getByRole('link', { name: PAYMENT_METHODS_COPY.open })).toBeTruthy();
    expect(screen.queryByText(/hasn.t connected a wallet/)).toBeNull();
  });

  it('puts a stated price into the pay link as it stands', () => {
    render(section('product', { priceAmount: 20, priceCurrency: 'CHF' }));
    const href = screen.getByRole('link', { name: PAYMENT_METHODS_COPY.open }).getAttribute('href');
    expect(href).toContain('lena');
    expect(href).toContain('20');
  });

  it('tells the owner people can already pay, and offers Bitcoin as the extra', () => {
    viewer = 'owner';
    render(section('project'));
    expect(screen.getByText('People can pay you here')).toBeTruthy();
    expect(screen.queryByText('Nobody can pay you here yet')).toBeNull();
  });
});

describe('a listing whose owner has both', () => {
  it('shows Bitcoin first and the other ways under it', () => {
    render(
      section('project', { sellerReceive: { method: 'lightning_address', address: 'a@b.c' } })
    );
    expect(screen.getByTestId('bitcoin')).toBeTruthy();
    expect(screen.getByText(PAYMENT_METHODS_COPY.publicHeading('Lena'))).toBeTruthy();
  });
});

describe('what cannot be paid another way', () => {
  it('a ticket: a payment in another app reaches no holder the door can scan', () => {
    expect(takesOtherWays('event', true, 1)).toBe(false);
    render(
      section('event', {
        priceAmount: 30,
        priceCurrency: 'CHF',
        sellerReceive: { method: 'lightning_address', address: 'a@b.c' },
      })
    );
    expect(screen.getByTestId('ticket')).toBeTruthy();
    expect(screen.queryByRole('link', { name: PAYMENT_METHODS_COPY.open })).toBeNull();
  });

  it('a booked service: it is paid on the accepted booking', () => {
    expect(takesOtherWays('service', true, 1)).toBe(false);
  });

  it('anything, when the owner listed none', () => {
    expect(takesOtherWays('project', false, 0)).toBe(false);
    render(section('project', { otherMethods: [] }));
    expect(screen.getByText(/hasn.t connected a wallet/)).toBeTruthy();
  });

  it('a free event and a project can', () => {
    expect(takesOtherWays('event', false, 1)).toBe(true);
    expect(takesOtherWays('project', false, 2)).toBe(true);
  });
});

describe('the owner with no way at all', () => {
  it('is sent to the one screen that offers every way, not to Bitcoin only', () => {
    render(<SellerWalletBanner isOwner hasWallet={false} />);
    expect(screen.getByText('Nobody can pay you here yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Choose how to be paid/ }).getAttribute('href')).toBe(
      '/receive'
    );
  });
});
