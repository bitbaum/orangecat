// @vitest-environment jsdom
/**
 * A request is paid to the requester, in any way they take. With none, the form used to
 * let them ask anyway, and the payer met "hasn't added a Bitcoin wallet yet"
 * (full-path review 2026-11-13, money#3). The screen now says so and offers
 * one tap to set up receiving; the server refuses the same case.
 */

import { cleanup, render, screen } from '@testing-library/react';
import { usePeopleFinder } from '@/hooks/usePeopleFinder';
import { RequestsScreen } from '@/components/requests/RequestsScreen';
import { REQUEST_COPY } from '@/config/payment-requests';
import { ROUTES } from '@/config/routes';

const receive = { hasWallet: false, otherWays: 0, loading: false };
const auth: { user: { id: string } | null; isLoading: boolean } = {
  user: { id: 'me' },
  isLoading: false,
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/requests',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/hooks/useAuth', () => ({
  useRequireAuth: () => auth,
}));
vi.mock('@/hooks/useSellerPaymentMethods', () => ({
  useSellerPaymentMethods: () => receive,
}));
vi.mock('@/hooks/useDisplayCurrency', () => ({
  useDisplayCurrency: () => ({ formatAmountBtc: (n: number) => `${n} BTC` }),
}));
vi.mock('@/hooks/usePeopleFinder', () => ({
  usePeopleFinder: vi.fn(() => ({ people: [], loading: false })),
}));
vi.mock('@/components/requests/ClaimsToConfirm', () => ({ ClaimsToConfirm: () => null }));
vi.mock('@/components/send/useRecipientCheck', () => ({
  useRecipientCheck: () => ({ state: 'idle' }),
}));
vi.mock('@/services/payment-requests/request-client', () => ({
  fetchPaymentRequests: async () => ({ incoming: [], outgoing: [] }),
  createRequest: vi.fn(),
  closeRequest: vi.fn(),
  answerClaim: vi.fn(),
}));

afterEach(() => {
  cleanup();
  auth.user = { id: 'me' };
  vi.mocked(usePeopleFinder).mockClear();
});

describe('RequestsScreen', () => {
  it('without any way to be paid, offers to add one instead of the form', async () => {
    receive.hasWallet = false;
    render(<RequestsScreen />);
    expect(await screen.findByText(REQUEST_COPY.noWalletTitle)).toBeTruthy();
    const cta = screen.getByRole('link', { name: REQUEST_COPY.noWalletCta });
    expect(cta.getAttribute('href')).toBe(ROUTES.RECEIVE);
    expect(screen.queryByRole('button', { name: REQUEST_COPY.submit })).toBeNull();
    // What was asked of them is still in reach.
    expect(screen.getByText(REQUEST_COPY.incomingTitle)).toBeTruthy();
  });

  it('Twint alone is enough to ask', async () => {
    receive.hasWallet = false;
    receive.otherWays = 1;
    render(<RequestsScreen />);
    expect(await screen.findByRole('button', { name: REQUEST_COPY.submit })).toBeTruthy();
    receive.otherWays = 0;
  });

  it('with a wallet, shows the form', async () => {
    receive.hasWallet = true;
    render(<RequestsScreen />);
    expect(await screen.findByRole('button', { name: REQUEST_COPY.submit })).toBeTruthy();
    expect(screen.queryByText(REQUEST_COPY.noWalletTitle)).toBeNull();
  });

  it('a visitor, on the way to sign-in, asks nothing of the API (no 401 on the page)', () => {
    auth.user = null;
    render(<RequestsScreen />);
    expect(vi.mocked(usePeopleFinder)).toHaveBeenCalled();
    for (const [, enabled] of vi.mocked(usePeopleFinder).mock.calls) {
      expect(enabled).toBe(false);
    }
  });
});
