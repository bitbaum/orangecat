// @vitest-environment jsdom
/**
 * On a phone nothing floats over the page: "Report a problem" is in the account
 * menu, opens the panel, and is never a dead end.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccountMenuControl from '@/components/layout/AccountMenuControl';
import { FeedbackInMenu } from '@/components/feedback/FeedbackInMenu';
import { getRouteChrome } from '@/config/routes';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'a@example.com' },
    profile: { name: 'Ada', username: 'ada' },
    session: null,
    signOut: vi.fn(),
  }),
}));
vi.mock('@/hooks/useOtherIdentities', () => ({ useOtherIdentities: () => [] }));
vi.mock('@/hooks/useManages', () => ({ useManages: () => false }));
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ fetchProfile: vi.fn() }) }));

async function report() {
  render(<AccountMenuControl />);
  fireEvent.click(screen.getAllByRole('button')[0]);
  fireEvent.click(await screen.findByText('Report a problem'));
}

afterEach(() => {
  delete window.Loki;
  vi.clearAllMocks();
});

describe('feedback in the account menu', () => {
  it('opens the panel', async () => {
    const open = vi.fn();
    window.Loki = { ready: true, report: vi.fn(), open };
    await report();
    await waitFor(() => expect(open).toHaveBeenCalledOnce());
    expect(push).not.toHaveBeenCalled();
  });

  it('goes to the feedback page when the panel cannot open', async () => {
    await report();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/feedback'));
  });

  it('tells the widget so on a phone, and beside a conversation at every width', () => {
    const { container, rerender } = render(<FeedbackInMenu onDesktopToo={false} />);
    const marker = () => container.querySelector('[data-fc-place="host"]');
    expect(marker()).toHaveClass('md:hidden');
    rerender(<FeedbackInMenu onDesktopToo />);
    expect(marker()).not.toHaveClass('md:hidden');
    expect(getRouteChrome('/messages/abc').feedbackTab).toBe(false);
    expect(getRouteChrome('/dashboard/things').feedbackTab).toBe(true);
  });
});
