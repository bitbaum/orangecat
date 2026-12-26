/**
 * @vitest-environment jsdom
 */
/** Fund together on the page: no way to pay while it is open, and the right sum after. */

import { fireEvent, render, screen } from '@testing-library/react';
import type { TogetherView } from '@/config/together';

const auth = { isAuthenticated: true };
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/components/reputation/SellerRecord', () => ({ SellerRecord: () => null }));

import { TogetherSection } from '@/components/together/TogetherSection';

const view = (over: Partial<TogetherView> = {}): TogetherView => ({
  id: 'r1',
  state: 'open',
  target: 1100,
  currency: 'CHF',
  closesAt: '2027-01-20T12:00:00Z',
  promised: 640,
  people: 12,
  mine: null,
  promises: null,
  ...over,
});

const show = (v: TogetherView | null, isOwner = false) =>
  render(
    <TogetherSection
      view={v}
      project={{ id: 'pr1', goal: 1000, currency: 'CHF', payee: 'Mira', payeeId: 'u1' }}
      isOwner={isOwner}
      canStart
      onShare={vi.fn()}
    >
      <p>PAY HERE</p>
    </TogetherSection>
  );
const button = (name: RegExp) => screen.queryByRole('button', { name });

beforeEach(() => {
  auth.isAuthenticated = true;
});

it('offers no way to pay while people are only saying they are in', () => {
  show(view());
  expect(screen.queryByText('PAY HERE')).toBeNull();
  expect(screen.getByText('12 people in')).toBeTruthy();
  fireEvent.click(button(/^100$/)!);
  expect(button(/I’m in with CHF 100/)).toBeTruthy();
});

it('lets nobody promise more than half', () => {
  show(view());
  fireEvent.change(screen.getByLabelText(/Your part/), { target: { value: '600' } });
  expect(screen.getByRole('alert').textContent).toMatch(/at most CHF 550/);
  expect((button(/^I’m in$/) as HTMLButtonElement).disabled).toBe(true);
});

it('carries the sum through sign-in', () => {
  auth.isAuthenticated = false;
  show(view());
  const link = screen.getByRole('link', { name: /I’m in with CHF 50/ });
  const from = new URL(link.getAttribute('href')!, 'https://x.test').searchParams.get('from');
  expect(from).toBe('/projects/pr1?in=50#pay');
});

it('brings the payment back once enough people are in', () => {
  show(view({ state: 'reached', mine: { amount: 50, state: 'unpaid' } }));
  expect(screen.getByText('PAY HERE')).toBeTruthy();
  expect(screen.getByText(/Pay your CHF 50/)).toBeTruthy();
});

it('shows names to the owner only as given, and lets them start or call off', () => {
  const { unmount } = show(null, true);
  expect(button(/Set it up/)).toBeTruthy();
  unmount();
  show(
    view({ promises: [{ id: 'p', name: 'Ben', username: 'ben', amount: 50, state: 'in' }] }),
    true
  );
  expect(screen.getByText('Ben')).toBeTruthy();
  expect(button(/Call it off/)).toBeTruthy();
  expect(button(/I’m in/)).toBeNull();
});

it('leaves the page as it was for a stranger when it was missed', () => {
  show(view({ state: 'missed' }));
  expect(screen.getByText('PAY HERE')).toBeTruthy();
  expect(screen.queryByText(/Not enough/)).toBeNull();
});
