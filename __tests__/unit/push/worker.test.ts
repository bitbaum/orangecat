/**
 * public/sw.js shows a notification and opens what it is about. It must
 * never answer a page's requests: a worker that does can keep serving an old
 * page after a deploy, and this one is registered on people's phones.
 */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

type Handler = (event: Record<string, unknown>) => void;

function worker() {
  const handlers = new Map<string, Handler>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const windows: Array<{ url: string; focus: () => unknown; navigate: (url: string) => unknown }> =
    [];
  const self = {
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    skipWaiting: vi.fn(),
    location: { origin: 'https://orangecat.ch' },
    registration: { showNotification },
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => windows), openWindow },
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL });
  const fire = async (type: string, event: Record<string, unknown>) => {
    let waited: unknown;
    handlers.get(type)!({ ...event, waitUntil: (p: unknown) => (waited = p) });
    await waited;
  };
  return { handlers, showNotification, openWindow, windows, fire };
}

describe('the notification worker', () => {
  it('never answers a request', () => {
    expect([...worker().handlers.keys()].sort()).toEqual([
      'activate',
      'install',
      'notificationclick',
      'push',
    ]);
  });

  it('shows what it is sent, one note per conversation', async () => {
    const w = worker();
    const note = { title: 'Maya', body: 'See you at four', url: '/catbot?c=1', tag: 'c:1' };
    await w.fire('push', { data: { json: () => note } });
    expect(w.showNotification).toHaveBeenCalledWith(
      'Maya',
      expect.objectContaining({
        body: 'See you at four',
        tag: 'c:1',
        renotify: true,
        data: { url: '/catbot?c=1' },
      })
    );
  });

  it('never leads off this site, whatever it is sent', async () => {
    const w = worker();
    await w.fire('push', {
      data: { json: () => ({ title: 'x', url: 'https://elsewhere.example' }) },
    });
    expect(w.showNotification.mock.calls[0]![1].data).toEqual({ url: '/' });
  });

  it('a tap brings a window that is already there forward', async () => {
    const w = worker();
    const focus = vi.fn();
    w.windows.push({ url: 'https://orangecat.ch/catbot?c=1', focus, navigate: vi.fn() });
    await w.fire('notificationclick', {
      notification: { close: vi.fn(), data: { url: '/catbot?c=1' } },
    });
    expect(focus).toHaveBeenCalled();
    expect(w.openWindow).not.toHaveBeenCalled();
  });

  it('a tap with no window open opens one', async () => {
    const w = worker();
    await w.fire('notificationclick', {
      notification: { close: vi.fn(), data: { url: '/catbot?with=a1' } },
    });
    expect(w.openWindow).toHaveBeenCalledWith('https://orangecat.ch/catbot?with=a1');
  });
});
