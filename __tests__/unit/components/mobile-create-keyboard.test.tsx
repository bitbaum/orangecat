// @vitest-environment jsdom
/**
 * The tab bar steps aside while a phone's keyboard is up. The Create sheet is
 * drawn by that bar, so tapping "Say what you want to make", or opening the
 * small to-do form, took the sheet away with it. The keyboard hook is the real
 * one here: it reports a keyboard as soon as a text field has the focus.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MobileBottomNav from '@/components/layout/MobileBottomNav';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'writer' }, hydrated: true }) }));
vi.mock('@/hooks/useHeaderScroll', () => ({ useBottomNavScroll: () => ({ isCompact: false }) }));
vi.mock('@/components/map/TheDoor', () => ({ TheDoor: () => <input aria-label="words" /> }));

beforeEach(() => {
  // A touch screen: the hook does nothing with a mouse.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('coarse'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const bar = () => document.querySelector('[data-app-mobile-nav]');

it('typing in the sheet keeps the sheet open', async () => {
  const user = userEvent.setup();
  render(<MobileBottomNav />);
  await user.click(screen.getByRole('button', { name: 'Create' }));
  await user.type(screen.getByRole('textbox', { name: 'words' }), 'old bike');
  expect(screen.getByRole('dialog', { name: 'Create' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'words' })).toHaveValue('old bike');
});

it('the bar still steps aside for a field on the page', () => {
  render(
    <>
      <input aria-label="on the page" />
      <MobileBottomNav />
    </>
  );
  expect(bar()).not.toBeNull();
  act(() => screen.getByRole('textbox', { name: 'on the page' }).focus());
  expect(bar()).toBeNull();
});
