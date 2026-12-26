// @vitest-environment jsdom
/**
 * A bot's browser runs in Loki, which shows it live to its owner and lets
 * them take the wheel. The chat offers that view while the thread says the
 * browser is open, and no longer once it says the browser was closed.
 */
import { render, screen } from '@testing-library/react';
import { browserOpenIn } from '@/components/companions/talk/browser-open';
import { BrowserWatch } from '@/components/companions/talk/BrowserWatch';
import { COMPANION_COPY } from '@/config/companions';
import { browserMessage } from '@/services/loki/browser';

vi.mock('@/services/loki/signed-post', () => ({ postSignedToLoki: vi.fn() }));

const view = {
  url: 'https://example.com/prices',
  title: 'Prices',
  text: 'Three plans.',
  elements: [{ n: 1, kind: 'link', name: 'Buy' }],
  screenshotUrl: 'https://loki.orangecat.ch/shots/1.jpg',
};
// The lines exactly as a step writes them into the thread.
const step = browserMessage({ ok: true, done: true, closed: false, view });
const closed = browserMessage({ ok: true, done: true, closed: true });
const stopped = browserMessage({
  ok: true,
  done: false,
  stopped: true,
  detail: 'This page asks for a password. Your owner types that.',
  view,
});
const say = (content: string) => ({ content });

describe('is the bot’s browser open, by what the thread says', () => {
  it('is not, in a chat without a browser step', () => {
    expect(browserOpenIn([])).toBe(false);
    expect(browserOpenIn([say('Hello'), say('Now on to the next point: taxes.')])).toBe(false);
  });

  it('is, after a step that shows a page', () => {
    expect(browserOpenIn([say('Open the price page'), say(step)])).toBe(true);
  });

  it('still is when the talk went on to other things', () => {
    expect(browserOpenIn([say(step), say('Thanks'), say('You are welcome.')])).toBe(true);
  });

  it('is while the bot waits for its owner at a password', () => {
    expect(browserOpenIn([say(stopped)])).toBe(true);
  });

  it('is not, once the browser was closed', () => {
    expect(browserOpenIn([say(step), say(closed)])).toBe(false);
  });

  it('reads a turn of several steps as one: the last step decides', () => {
    expect(browserOpenIn([say(`${step}\n\n${closed}`)])).toBe(false);
    expect(browserOpenIn([say(`${closed}\n\n${step}`)])).toBe(true);
  });
});

describe('the way to the live view', () => {
  it('names the bot and opens Loki’s browser view in a new tab', () => {
    render(<BrowserWatch name="Pilot" />);
    expect(
      screen.getByText(COMPANION_COPY.talk.browser.open('Pilot'), { exact: false })
    ).toBeTruthy();
    const link = screen.getByRole('link', { name: COMPANION_COPY.talk.browser.watch });
    const url = new URL(link.getAttribute('href') ?? '');
    expect(url.pathname).toBe('/terminal');
    expect(url.searchParams.get('view')).toBe('browser');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
});
