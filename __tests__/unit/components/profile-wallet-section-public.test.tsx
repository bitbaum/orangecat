// @vitest-environment jsdom
/**
 * What a VISITOR receives is not what the owner receives, and this section was
 * written against the owner's shape.
 *
 * GET /api/wallets serves non-owners a curated PUBLIC_WALLET_FIELDS list. It
 * omits `is_active` and `balance_btc` — deliberately, so raw wallet internals
 * are not enumerable. Two consequences met here:
 *
 *   - the section filtered `w => w.is_active`, which for a visitor tested
 *     `undefined` and dropped every wallet. The heading rendered and not one
 *     card beneath it. (The API already filters is_active server-side, so the
 *     client-side filter was a second, wrong copy of that rule.)
 *   - the balance block formatted `wallet.balance_btc` unconditionally, and
 *     formatCurrency(Number(undefined),'BTC') is the literal string "₿NaN".
 *
 * Neither was visible until the Wallets tab itself started appearing again
 * (walletCount was permanently 0 — see check-rpc-exists.mjs), which is why a
 * fix to the tab had to come with this one.
 *
 * The rule both halves encode: a value we did not fetch is not a value of zero.
 */

import { render, screen } from '@testing-library/react';

vi.mock('@/hooks/useDisplayCurrency', () => ({
  useDisplayCurrency: () => ({
    formatAmountBtc: (n: number) => `₿${n}`,
    formatPrice: (n: number, c: string) => `${c} ${n}`,
    formatSats: (n: number) => `${n}`,
  }),
}));

vi.mock('@/hooks/useCurrencyConversion', () => ({
  useCurrencyConversion: () => ({ convertFromBTC: () => 0, convertToBTC: () => 0 }),
}));

vi.mock('qrcode.react', () => ({ QRCodeSVG: () => null }));

import ProfileWalletSection from '@/components/profile/ProfileWalletSection';

/** Exactly the shape GET /api/wallets returns to a non-owner. */
const publicWallet = {
  id: 'w-1',
  address_or_xpub: null,
  wallet_type: 'xpub',
  label: 'General',
  category: 'general',
  category_icon: '💰',
  lightning_address: null,
  is_primary: false,
  display_order: 0,
  profile_id: 'p-1',
  project_id: null,
} as never;

function renderSection(wallets: never[]) {
  return render(
    <ProfileWalletSection
      wallets={wallets}
      loading={false}
      isOwnProfile={false}
      ownerName="Cato"
      payHref="/pay/cato"
    />
  );
}

describe('ProfileWalletSection with a visitor-shaped payload', () => {
  it('renders the wallet — the missing is_active must not delete it', () => {
    renderSection([publicWallet]);
    expect(screen.getByRole('heading', { name: 'Pay Cato' })).toBeInTheDocument();
    expect(screen.getByText('General', { selector: 'span.truncate' })).toBeInTheDocument();
  });

  it('gives a visitor ONE way to pay, not a button per wallet', () => {
    const second = { ...publicWallet, id: 'w-2', label: 'Rent', lightning_address: 'a@b.io' };
    const third = { ...publicWallet, id: 'w-3', label: 'Rent again', lightning_address: 'a@b.io' };
    renderSection([publicWallet, second, third] as never[]);
    expect(screen.getAllByRole('link', { name: 'Pay Cato' })).toHaveLength(1);
    // Two rows that land in the same place are one destination.
    expect(screen.queryByText('Rent again')).not.toBeInTheDocument();
    expect(screen.queryByText(/Send with Wallet/)).not.toBeInTheDocument();
  });

  it('never prints a balance it was not given', () => {
    renderSection([publicWallet]);
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Not checked yet/)).not.toBeInTheDocument();
  });

  it('shows the owner a balance that WAS fetched, and a way to manage', () => {
    // A chain lookup records when it happened; that is what makes it a reading.
    render(
      <ProfileWalletSection
        wallets={
          [
            {
              ...publicWallet,
              address_or_xpub: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
              wallet_type: 'address',
              balance_btc: 0.5,
              balance_updated_at: '2026-11-12T07:00:00Z',
            },
          ] as never
        }
        loading={false}
        isOwnProfile
      />
    );
    expect(screen.getByText('₿0.5')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage/ })).toHaveAttribute(
      'href',
      '/dashboard/wallets'
    );
    expect(screen.queryByRole('link', { name: /^Pay / })).not.toBeInTheDocument();
  });

  it("says the owner's balance is not checked yet, not 0, before any lookup", () => {
    // The column defaults to 0; the owner's payload carries it before anyone
    // has read the address (production, 2026-11-12: "Current Balance CHF 0.00").
    render(
      <ProfileWalletSection
        wallets={
          [
            {
              ...publicWallet,
              address_or_xpub: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
              wallet_type: 'address',
              balance_btc: 0,
              balance_updated_at: null,
            },
          ] as never
        }
        loading={false}
        isOwnProfile
      />
    );
    expect(screen.getByText(/Not checked yet/)).toBeInTheDocument();
    expect(screen.queryByText(/0\.00|₿0(?!\.)/)).not.toBeInTheDocument();
  });

  it('tells the owner when two wallets land in the same place', () => {
    const a = { ...publicWallet, id: 'a', label: 'Coinos', lightning_address: 'me@coinos.io' };
    const b = {
      ...publicWallet,
      id: 'b',
      label: 'Coinos backup',
      lightning_address: 'me@coinos.io',
    };
    render(<ProfileWalletSection wallets={[a, b] as never} loading={false} isOwnProfile />);
    expect(screen.getByText(/Same place as “Coinos backup”/)).toBeInTheDocument();
  });
});
