// @vitest-environment jsdom
/**
 * A separate app opens inside OrangeCat unless it was launched as the app.
 *
 * Owner, 2026-11-16: "make it possible to not open messages in a separate
 * app … by all means let's have a separate app, but people should be able to
 * view it in OrangeCat." /messages, the calendar and the Studio wore their
 * own bar for everyone; now only the installed app's own window does — it
 * opens at a start_url marked `?app=<id>`, remembered for that window.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { useLaunchedOwnApp } from '@/components/layout/own-app/useLaunchedOwnApp';
import { OWN_APPS, ownAppLaunchUrl } from '@/config/own-apps';
import { STORAGE_KEYS } from '@/config/storage-keys';

// The suite's setup stubs window.location, so the address is set on it here.
const visit = (url: string) => {
  const parsed = new URL(url, 'https://orangecat.ch');
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { ...window.location, pathname: parsed.pathname, search: parsed.search },
  });
};

beforeEach(() => {
  // A real per-window store: the suite's shared spy storage is reset between
  // tests (mockReset), which would make every read come back empty.
  const store = new Map<string, string>();
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    },
  });
});

describe('which app a window was launched as', () => {
  it('an OrangeCat tab on /messages is OrangeCat, not the Messages app', async () => {
    visit('/messages');
    const { result } = renderHook(() => useLaunchedOwnApp());
    await waitFor(() => expect(result.current).toBeNull());
  });

  it.each(Object.values(OWN_APPS))('the installed $name app knows it is the app', async app => {
    visit(ownAppLaunchUrl(app));
    const { result } = renderHook(() => useLaunchedOwnApp());
    await waitFor(() => expect(result.current).toBe(app.id));
  });

  it('stays the app as you move around its window, without the mark', async () => {
    visit('/messages?app=messages');
    renderHook(() => useLaunchedOwnApp());
    visit('/messages/abc');
    const { result } = renderHook(() => useLaunchedOwnApp());
    await waitFor(() => expect(result.current).toBe('messages'));
  });

  it('a made-up mark is ignored', async () => {
    visit('/messages?app=evil');
    const { result } = renderHook(() => useLaunchedOwnApp());
    await waitFor(() => expect(result.current).toBeNull());
    expect(window.sessionStorage.getItem(STORAGE_KEYS.LAUNCHED_OWN_APP)).toBeNull();
  });
});
