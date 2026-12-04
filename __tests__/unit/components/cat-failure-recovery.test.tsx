// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react';
import { TurnFailure } from '@/components/ai-chat/ModernChatPanel/components/TurnFailure';

const flags = vi.hoisted(() => ({ open: false, ready: false }));
vi.mock('@/config/commerce', () => ({
  get PAID_PLANS_OPEN() {
    return flags.open;
  },
}));
vi.mock('@/config/features', () => ({
  FEATURES: {
    get catCreditsLive() {
      return flags.ready;
    },
  },
}));
vi.mock('@/components/ai-chat/CatStatusNote', () => ({ CatStatusButton: () => null }));
vi.mock('@/components/ui/Button', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

afterEach(() => {
  cleanup();
  flags.open = false;
  flags.ready = false;
});

it('does not send a failed user to a closed or unconfigured top-up', () => {
  flags.open = true;
  render(<TurnFailure failure={{ kind: 'AI_RATE_LIMITED', message: 'Busy' } as never} />);
  expect(screen.getByRole('link', { name: 'Add a free key' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Top up Cat Credits' })).toBeNull();
});

it('offers top-up only when commerce and the credit rail are enabled', () => {
  flags.open = true;
  flags.ready = true;
  render(<TurnFailure failure={{ kind: 'AI_RATE_LIMITED', message: 'Busy' } as never} />);
  expect(screen.getByRole('link', { name: 'Top up Cat Credits' })).toBeTruthy();
});

// G's review, 2026-12-04: a dropped stream showed "Add a free key" and a pink
// alarm. Only a key, credit or limit problem asks the person to act.
it('does not offer a key for a fault a key cannot fix', () => {
  for (const kind of ['STREAM_ERROR', 'TIMEOUT', 'NO_VISION_MODEL']) {
    const { container } = render(<TurnFailure failure={{ kind, message: 'x' } as never} />);
    expect(screen.queryByRole('link', { name: 'Add a free key' })).toBeNull();
    expect(container.querySelector('.oc-turn-needs-you')).toBeNull();
    cleanup();
  }
});

it('marks a key, credit or limit fault as needing the person', () => {
  for (const kind of ['INSUFFICIENT_CREDITS', 'DAILY_LIMIT', 'NO_API_KEY']) {
    const { container } = render(<TurnFailure failure={{ kind, message: 'x' } as never} />);
    expect(screen.getByRole('link', { name: 'Add a free key' })).toBeTruthy();
    expect(container.querySelector('.oc-turn-needs-you')).not.toBeNull();
    cleanup();
  }
});
