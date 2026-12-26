/**
 * A browser whose push service is switched off (Brave ships that way) says yes
 * to the question and then gives no address. The person is told that, not
 * "try again", which would never work.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUSH_COPY } from '@/config/push';
import { PushServiceOff, turnPushOn } from '@/lib/push/client';

function browser(opts: { brave: boolean; subscribe: () => Promise<unknown> }) {
  const registration = {
    pushManager: { getSubscription: async () => null, subscribe: opts.subscribe },
  };
  const nav = {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    maxTouchPoints: 0,
    serviceWorker: { register: async () => registration, ready: Promise.resolve(registration) },
    ...(opts.brave ? { brave: {} } : {}),
  };
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('window', { PushManager: class {}, Notification: class {}, navigator: nav });
  vi.stubGlobal('Notification', {
    permission: 'granted',
    requestPermission: async () => 'granted',
  });
  vi.stubGlobal('fetch', async () => Response.json({ data: { publicKey: 'BAAA' } }));
}

afterEach(() => vi.unstubAllGlobals());

describe('a browser with its push service off', () => {
  it('is told apart from any other failure, and Brave is named', async () => {
    browser({
      brave: true,
      subscribe: async () => {
        throw new DOMException('Registration failed - push service not available', 'AbortError');
      },
    });
    const error = await turnPushOn().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PushServiceOff);
    expect((error as PushServiceOff).brave).toBe(true);
  });

  it('is not called Brave when it is not', async () => {
    browser({ brave: false, subscribe: async () => Promise.reject(new Error('no')) });
    const error = await turnPushOn().catch((e: unknown) => e);
    expect((error as PushServiceOff).brave).toBe(false);
  });

  it('has words that say where the switch is', () => {
    expect(PUSH_COPY.serviceOffBrave).toContain('brave://settings/privacy');
    expect(PUSH_COPY.serviceOff).not.toContain('Try again');
  });
});
