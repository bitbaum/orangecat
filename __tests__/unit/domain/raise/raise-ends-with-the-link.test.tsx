// @vitest-environment jsdom
/** /raise hands over a link only when that link opens for the people it is sent to. */
import { act, render, renderHook, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/raise',
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'me' }, isAuthenticated: true, isLoading: false, hydrated: true }),
}));
vi.mock('@/hooks/useDisplayCurrency', () => ({
  useDisplayCurrency: () => ({ displayCurrency: 'CHF' }),
}));
vi.mock('@/hooks/useSellerPaymentMethods', () => ({
  useSellerPaymentMethods: () => ({ hasWallet: true, otherWays: 0, loading: false }),
}));
vi.mock('@/components/share/ShareLinkCard', () => ({
  ShareLinkCard: ({ path }: { path: string }) => <div data-testid="share">{path}</div>,
}));
vi.mock('@/lib/analytics', () => ({ entityEvents: { published: vi.fn() } }));

import { DoneStep } from '@/components/raise/DoneStep';
import { RAISE_DRAFT_STORAGE_KEY } from '@/config/raise';
import { useRaiseFlow } from '@/hooks/useRaiseFlow';

const plan = {
  need: 'A van for the shop',
  title: 'A van',
  story: 'We deliver by hand today. A van makes it one trip.',
  currency: 'CHF',
  lines: [{ label: 'Van', amount: 9000 }],
  rail: 'lend',
  railWhy: '',
  estimated: false,
  ratePercent: 4,
  termMonths: 24,
};

async function lend(status: [number, unknown]) {
  sessionStorage.setItem(RAISE_DRAFT_STORAGE_KEY, JSON.stringify(plan));
  const answers: [number, unknown][] = [
    [201, { success: true, data: { id: 'l1', status: 'draft', is_public: false } }],
    status,
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      const [code, body] = answers.shift()!;
      return new Response(JSON.stringify(body), { status: code });
    })
  );
  const { result } = renderHook(() => useRaiseFlow());
  await act(async () => {
    await result.current.publish();
  });
  expect(result.current.step).toBe('done');
  render(<DoneStep flow={result.current} />);
}

afterEach(() => vi.unstubAllGlobals());

it('a published loan ends with its public page', async () => {
  await lend([200, { data: { id: 'l1', status: 'active', is_public: true } }]);
  expect(screen.getByText('It’s live.')).toBeInTheDocument();
  expect(screen.getByTestId('share')).toHaveTextContent('/loans/l1');
});

it('a loan that was not published ends at the owner’s page, with no link to send', async () => {
  await lend([500, {}]);
  expect(screen.getByText('Saved as a draft')).toBeInTheDocument();
  expect(screen.queryByTestId('share')).toBeNull();
  expect(screen.getByRole('link', { name: 'Open it' })).toHaveAttribute(
    'href',
    '/dashboard/loans/l1'
  );
});
