/**
 * A person who opens Catbot signed out is asked to sign in to Catbot, and is
 * still in Catbot afterwards. Found by starting the desktop app: the sign-in
 * screen sold OrangeCat, and after it the window was an OrangeCat tab.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OWN_APP_LAUNCH_PARAM, ownAppForReturnPath } from '@/config/own-apps';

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

describe('Catbot stays the app after signing in', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../../..', p), 'utf8');
  it('the sign-in keeps the mark that says "this window is the app"', () => {
    expect(OWN_APP_LAUNCH_PARAM).toBe('app');
    expect(read('src/app/catbot/page.tsx')).toMatch(
      /\['with', 'room', 'c', OWN_APP_LAUNCH_PARAM\]/
    );
  });
  it('the desktop app is Catbot on every page of its window', () => {
    expect(read('src/components/layout/own-app/useLaunchedOwnApp.ts')).toMatch(
      /inCatbotDesktop\(\)\s*\?\s*OWN_APPS\.catbot\.id/
    );
  });
});
