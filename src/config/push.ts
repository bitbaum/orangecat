/**
 * Web push: where a device's address may point.
 *
 * A subscription is an address the SERVER later posts to. Taken as given, it
 * would let anyone make this server call any address they like, inside the
 * network included. So only the browsers' own push services are accepted:
 * Chrome and Edge on Android and desktop (FCM), Firefox (Mozilla), Safari and
 * installed apps on iPhone (Apple), Edge on Windows (WNS).
 */

const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
] as const;

export const PUSH_ENDPOINT_MAX_CHARS = 2000;

export function isPushServiceEndpoint(endpoint: string): boolean {
  if (endpoint.length > PUSH_ENDPOINT_MAX_CHARS) {
    return false;
  }
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.port &&
      PUSH_SERVICE_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))
    );
  } catch {
    return false;
  }
}

/** The worker that shows a notification (public/sw.js), and how far it reaches. */
export const PUSH_WORKER = { path: '/sw.js', scope: '/' } as const;

/** The words of the switch, in Catbot's list and in Settings. */
export const PUSH_COPY = {
  row: {
    title: 'Get told when it matters',
    body: 'A notification when a bot is done, needs your yes, or somebody writes.',
    on: 'Turn on',
    later: 'Not now',
  },
  setting: {
    title: 'On this device',
    label: 'Notifications on this device',
    detail:
      'When a bot is done, needs your yes, or somebody writes. Each device has its own switch.',
  },
  needsInstall:
    'On an iPhone, notifications work from the home screen: tap Share, then "Add to Home Screen", and open Catbot from there.',
  blocked:
    'Notifications are blocked for this site in the browser. Allow them in the site settings of the browser, then turn this on.',
  unsupported: 'This browser cannot show notifications.',
  failed: 'That did not work. Try again.',
  serviceOff:
    'This browser has its notification service switched off, so nothing can reach it here. Another browser on this device will do.',
  serviceOffBrave:
    'Brave keeps notifications from websites switched off. Open brave://settings/privacy, turn on "Use Google services for push messaging", restart Brave, then turn this on.',
} as const;
