/**
 * OrangeCat's service worker: it shows a notification, and opens the page the
 * notification is about. Nothing else.
 *
 * It has no fetch handler on purpose. A worker that answers requests can keep
 * serving an old page after a deploy; this one cannot touch a page load. It
 * is registered when a person turns notifications on (src/lib/push/client.ts)
 * and what it is sent is written in src/services/push/send.ts.
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let note = {};
  try {
    note = event.data ? event.data.json() : {};
  } catch {
    note = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof note.title === 'string' && note.title ? note.title : 'OrangeCat';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof note.body === 'string' ? note.body : '',
      icon: '/icons/catbot-192.png',
      badge: '/icons/catbot-192.png',
      // One per conversation: a second message replaces the first, and says so.
      ...(typeof note.tag === 'string' && note.tag ? { tag: note.tag, renotify: true } : {}),
      data: { url: typeof note.url === 'string' && note.url.startsWith('/') ? note.url : '/' },
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // A window already on that page comes forward; otherwise one of ours goes there.
      const there = windows.find(client => client.url === url);
      if (there) {
        return there.focus();
      }
      const ours = windows.find(client => 'navigate' in client);
      if (ours) {
        await ours.navigate(url).catch(() => undefined);
        return ours.focus();
      }
      return self.clients.openWindow(url);
    })()
  );
});
