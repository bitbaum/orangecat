// @vitest-environment jsdom
/**
 * The footer draws the feedback launcher, so the widget's floating tab does not
 * lie on the page (it covered the Search button on /events at 390px,
 * 2026-12-23), and a click is never a dead end.
 */
import { createEvent, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, hydrated: true }) }));

import Footer from '@/components/layout/Footer';

function clickReport() {
  render(<Footer />);
  const link = screen.getByRole('link', { name: 'Report a problem' });
  const click = createEvent.click(link);
  // jsdom cannot navigate; this runs after the link's own handler.
  let handled = false;
  document.addEventListener(
    'click',
    e => {
      handled = e.defaultPrevented;
      e.preventDefault();
    },
    { once: true }
  );
  fireEvent(link, click);
  return { link, handled };
}

describe('footer feedback link', () => {
  afterEach(() => {
    delete window.Loki;
  });

  it('is the launcher the widget looks for, and a real link without it', () => {
    render(<Footer />);
    const link = screen.getByRole('link', { name: 'Report a problem' });
    // Only on a phone does the page say it has its own way in; from md up the tab shows.
    const marker = document.querySelector('[data-fc-place="host"]');
    expect(marker?.className).toContain('md:hidden');
    expect(link.hasAttribute('data-fc-place')).toBe(false);
    expect(link.getAttribute('href')).toBe('/feedback');
  });

  it('opens the panel once the widget is ready', () => {
    const open = vi.fn();
    window.Loki = { ready: true, report: vi.fn(), open };
    const { handled } = clickReport();
    expect(open).toHaveBeenCalledOnce();
    expect(handled).toBe(true);
  });

  it('does not call a widget that is still booting', () => {
    const open = vi.fn();
    window.Loki = { ready: false, report: vi.fn(), open };
    clickReport();
    expect(open).not.toHaveBeenCalled();
  });
});
