/**
 * Web push: what a device may be, what it is sent, and what is worth sending.
 */
import { SITE_URL } from '@/config/brand';
import { isPushServiceEndpoint } from '@/config/push';
import { deviceLabel } from '@/services/push/devices';
import { pushPath, pushPayload } from '@/services/push/send';
import { QUIET_PUSH_TYPES, tellNotification } from '@/services/push/tell';

describe('a device address', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://db5p.notify.windows.com/w/?token=abc',
  ])('%s is a browser push service', endpoint => {
    expect(isPushServiceEndpoint(endpoint)).toBe(true);
  });

  // The server posts to this address later: nothing but a push service.
  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://127.0.0.1/hook',
    'https://supabase.orangecat.ch/rest/v1/profiles',
    'https://fcm.googleapis.com.evil.example/x',
    'https://evilfcm.googleapis.com.example/x',
    'https://user@fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'not a url',
  ])('%s is refused', endpoint => {
    expect(isPushServiceEndpoint(endpoint)).toBe(false);
  });
});

describe('what a device is sent', () => {
  it('is short, and leads to a path on this site', () => {
    const sent = JSON.parse(
      pushPayload({ title: 'Funes', body: `Done.\n\n${'x'.repeat(400)}`, url: '/catbot?with=a1' })
    );
    expect(sent.title).toBe('Funes');
    expect(sent.body.length).toBeLessThanOrEqual(180);
    expect(sent.body.startsWith('Done. x')).toBe(true);
    expect(sent.url).toBe('/catbot?with=a1');
    expect(sent).not.toHaveProperty('tag');
  });

  it.each([
    ['/catbot?c=1', '/catbot?c=1'],
    [`${SITE_URL}/dashboard/tasks/t1`, '/dashboard/tasks/t1'],
    ['https://elsewhere.example/x', '/'],
    ['//elsewhere.example/x', '/'],
    [null, '/'],
  ])('%s leads to %s', (given, path) => {
    expect(pushPath(given)).toBe(path);
  });
});

describe('what is worth a push', () => {
  it('a like, a follow and a match stay in the bell', async () => {
    expect([...QUIET_PUSH_TYPES].sort()).toEqual(['follow', 'like', 'match']);
    await expect(tellNotification({ userId: 'u1', type: 'like', title: 'x' })).resolves.toBe(0);
  });

  it('never throws when the server cannot reach its database', async () => {
    await expect(
      tellNotification({ userId: 'u1', type: 'task_completed', title: 'Done' })
    ).resolves.toBe(0);
  });
});

describe('a device is named so two can be told apart', () => {
  it.each([
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox on Linux'],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'Safari on iPhone',
    ],
    [
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      'Chrome on Android',
    ],
    ['', null],
  ])('%s → %s', (ua, label) => {
    expect(deviceLabel(ua)).toBe(label);
  });
});
