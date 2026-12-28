/**
 * A person who opens Catbot signed out is asked to sign in to Catbot, and is
 * still in Catbot afterwards. Found by starting the desktop app: the sign-in
 * screen sold OrangeCat, and after it the window was an OrangeCat tab.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWN_APP_LAUNCH_PARAM, ownAppForReturnPath } from '@/config/own-apps';
import { catbotReturnPath } from '@/lib/catbot-return';

describe('the app a sign-in leads back to', () => {
  it("is Catbot for Catbot's paths", () => {
    expect(ownAppForReturnPath('/catbot')?.name).toBe('Catbot');
    expect(ownAppForReturnPath('/catbot?app=catbot&with=abc')?.name).toBe('Catbot');
  });
  it('is none for the rest of the site, an app without its own name, or another site', () => {
    for (const from of [
      '/dashboard',
      '/messages',
      '/',
      '',
      null,
      undefined,
      '//evil.example/catbot',
      'https://evil.example/catbot',
      'catbot',
    ]) {
      expect(ownAppForReturnPath(from)).toBeNull();
    }
  });
});

describe('what Catbot was opened with survives the sign-in', () => {
  it('an invitation to a bot comes back whole', () => {
    const code = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea.abcdefghijklmnopqrstuvwxyz012345';
    const back = catbotReturnPath({ join: code });
    expect(new URL(back, 'https://x.test').searchParams.get('join')).toBe(code);
    expect(back.startsWith('/catbot?')).toBe(true);
  });
  it('a bot, a group and a conversation come back too', () => {
    expect(catbotReturnPath({ with: 'a' })).toBe('/catbot?with=a');
    expect(catbotReturnPath({ room: 'r' })).toBe('/catbot?room=r');
    expect(catbotReturnPath({ c: 'c1' })).toBe('/catbot?c=c1');
  });
  it('nothing else rides along, and a key given twice or empty is left out', () => {
    expect(catbotReturnPath({})).toBe('/catbot');
    expect(catbotReturnPath({ next: 'https://evil.example', utm: 'x' })).toBe('/catbot');
    expect(catbotReturnPath({ join: ['a', 'b'], with: '' })).toBe('/catbot');
  });
});

describe('Catbot stays the app after signing in', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../../..', p), 'utf8');
  it('the sign-in keeps the mark that says "this window is the app"', () => {
    expect(OWN_APP_LAUNCH_PARAM).toBe('app');
    expect(catbotReturnPath({ with: 'b1', app: 'catbot' })).toBe('/catbot?with=b1&app=catbot');
    expect(read('src/app/catbot/page.tsx')).toMatch(/catbotReturnPath\(await searchParams\)/);
  });
  it('the desktop app is Catbot on every page of its window', () => {
    expect(read('src/components/layout/own-app/useLaunchedOwnApp.ts')).toMatch(
      /inCatbotDesktop\(\)\s*\?\s*OWN_APPS\.catbot\.id/
    );
  });
});
