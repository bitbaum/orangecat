/**
 * Catbot's desktop app (desktop/catbot): the rules it decides by, and that
 * the website and the app agree on the words they share.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AGENT_MARK,
  HOME_URL,
  PROTOCOL,
  SIGN_IN,
  SIGN_IN_HEADER,
  SIGN_IN_WAIT_MS,
  asNotice,
  homeOrigin,
  isSignInStart,
  linkIn,
  newToShow,
  pageForLink,
  saneBounds,
  signInAskUrl,
  signInCode,
  signInFinishUrl,
  whereItGoes,
  withSignInSecret,
} from '../../../desktop/catbot/src/rules.mjs';
import { API_ROUTES } from '@/config/api-routes';
import { desktopSignsInByBrowser } from '@/lib/catbot-desktop';
import {
  CATBOT_DESKTOP_AGENT_MARK,
  CATBOT_DESKTOP_PROTOCOL,
  CATBOT_DESKTOP_SIGN_IN,
  CATBOT_DOWNLOADS,
  CATBOT_DOWNLOAD_PATH,
  CATBOT_RELEASE_FILE,
} from '@/config/catbot-desktop';

const HOME = HOME_URL;
const BOT = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';

describe('which site the app shows', () => {
  it('is orangecat.ch unless a local address is given for development', () => {
    expect(homeOrigin(undefined)).toBe(HOME);
    expect(homeOrigin('http://localhost:3000/x')).toBe('http://localhost:3000');
    expect(homeOrigin('https://evil.example')).toBe(HOME);
    expect(homeOrigin('https://localhost.evil.example')).toBe(HOME);
    expect(homeOrigin('not an address')).toBe(HOME);
  });
});

describe('where an address goes', () => {
  it('keeps the site in the window', () => {
    expect(whereItGoes(`${HOME}/catbot?with=${BOT}`, HOME)).toBe('window');
    expect(whereItGoes(`${HOME}/settings`, HOME, { newWindow: true })).toBe('window');
  });
  it("sends somebody else's page to the browser", () => {
    expect(whereItGoes('https://example.com/a', HOME, { from: `${HOME}/catbot` })).toBe('browser');
    expect(whereItGoes('https://example.com/a', HOME, { newWindow: true })).toBe('browser');
    expect(whereItGoes('https://orangecat.ch.evil.example/', HOME)).toBe('browser');
  });
  it('opens nothing that is not a web address', () => {
    for (const url of [
      'file:///etc/passwd',
      'javascript:alert(1)',
      'smb://x/y',
      'http://example.com',
      '',
    ]) {
      expect(whereItGoes(url, HOME, { from: `${HOME}/catbot` })).toBe('refuse');
    }
  });
  it('lets a sign-in leave and come back in the same window, but not in a new one', () => {
    const from = `${HOME}/auth?mode=login`;
    expect(whereItGoes('https://accounts.google.com/o/oauth2', HOME, { from })).toBe('window');
    expect(
      whereItGoes('https://accounts.google.com/signin', HOME, {
        from: 'https://accounts.google.com/o/oauth2',
      })
    ).toBe('window');
    expect(whereItGoes('https://accounts.google.com/x', HOME, { from, newWindow: true })).toBe(
      'browser'
    );
  });
});

describe('catbot:// links', () => {
  it('open a bot by id and the list for anything else', () => {
    expect(pageForLink(`catbot://open?with=${BOT.toUpperCase()}`, HOME)).toBe(
      `${HOME}/catbot?app=catbot&with=${BOT}`
    );
    for (const link of [
      'catbot://open?with=../../settings',
      'catbot://x',
      'https://evil.example',
      'nonsense',
    ]) {
      expect(pageForLink(link, HOME)).toBe(`${HOME}/catbot?app=catbot`);
    }
  });
  it('are found among the arguments of a second start', () => {
    expect(linkIn(['/opt/Catbot/catbot', '--flag', `catbot://open?with=${BOT}`])).toBe(
      `catbot://open?with=${BOT}`
    );
    expect(linkIn(['/opt/Catbot/catbot'])).toBeNull();
  });
});

describe('signing in through the browser', () => {
  const pending = { verifier: 'v'.repeat(43), at: 1_000_000 };
  const CODE = 'eyJ1IjoiYSJ9.c2lnbmVk';

  it('catches the one address that means it, on this site only', () => {
    expect(isSignInStart(`${HOME}${SIGN_IN.start}`, HOME)).toBe(true);
    expect(isSignInStart(`${HOME}${SIGN_IN.start}?x=1`, HOME)).toBe(true);
    expect(isSignInStart(`${HOME}/auth`, HOME)).toBe(false);
    expect(isSignInStart(`https://evil.example${SIGN_IN.start}`, HOME)).toBe(false);
    expect(isSignInStart('not an address', HOME)).toBe(false);
  });

  it('shows the browser the challenge and nothing else', () => {
    expect(signInAskUrl(HOME, 'abc_-')).toBe(`${HOME}${SIGN_IN.ask}?challenge=abc_-`);
  });

  it('reads the code from the answer, and from no other link', () => {
    expect(signInCode(`catbot://signin?code=${CODE}`)).toBe(CODE);
    expect(signInCode(`catbot://open?with=${BOT}`)).toBeNull();
    expect(signInCode('catbot://signin')).toBeNull();
    expect(signInCode('catbot://signin?code=has spaces.x')).toBeNull();
    expect(signInCode(`https://signin/?code=${CODE}`)).toBeNull();
    expect(signInCode(`catbot://signin?code=${'a'.repeat(700)}.b`)).toBeNull();
  });

  it('opens the finishing page with the code after the #, and without the secret', () => {
    const url = signInFinishUrl(HOME, CODE, pending, pending.at + 5_000);
    expect(url).toBe(`${HOME}${SIGN_IN.finish}#code=${CODE}`);
    expect(url).not.toContain(pending.verifier);
    // Nothing of it is in the part a server is sent.
    expect(new URL(url ?? '').search).toBe('');
  });

  it('adds its secret to the exchange itself, and takes off what a page put there', () => {
    const fromPage = {
      'Content-Type': 'application/json',
      'X-Catbot-Signin': 'a-secret-of-theirs',
    };
    expect(withSignInSecret(fromPage, pending, pending.at + 5_000)).toEqual({
      'Content-Type': 'application/json',
      [SIGN_IN_HEADER]: pending.verifier,
    });
    // With no sign-in under way (a link somebody posted), the request has no secret at all.
    expect(withSignInSecret(fromPage, null)).toEqual({ 'Content-Type': 'application/json' });
    expect(withSignInSecret(fromPage, pending, pending.at + SIGN_IN_WAIT_MS + 1)).toEqual({
      'Content-Type': 'application/json',
    });
  });

  it('opens nothing for a code this app did not ask for, or asked for too long ago', () => {
    expect(signInFinishUrl(HOME, CODE, null)).toBeNull();
    expect(signInFinishUrl(HOME, null, pending, pending.at)).toBeNull();
    expect(signInFinishUrl(HOME, CODE, pending, pending.at + SIGN_IN_WAIT_MS + 1)).toBeNull();
  });

  it('a sign-in answer is not mistaken for a chat to open', () => {
    expect(pageForLink(`catbot://signin?code=${CODE}`, HOME)).toBe(`${HOME}/catbot?app=catbot`);
  });
});

describe('notifications', () => {
  const row = (id: string, message = 'Probe is done') => ({ id, message });
  it('shows nothing for what was unread before the app opened', () => {
    const first = newToShow([row('a'), row('b')], null);
    expect(first.show).toEqual([]);
    expect([...first.seen].sort()).toEqual(['a', 'b']);
  });
  it('shows each new one once, three at most', () => {
    const seen = new Set(['a']);
    const next = newToShow([row('a'), row('b'), row('c'), row('d'), row('e')], seen);
    expect(next.show.map(n => n.id)).toEqual(['b', 'c', 'd']);
    expect(newToShow([row('a'), row('b')], next.seen).show).toEqual([]);
  });
  it('ignores rows it cannot read', () => {
    expect(newToShow([{ id: 1 }, null, row('x', '  ')], new Set()).show).toEqual([]);
    expect(newToShow('nonsense', new Set()).show).toEqual([]);
  });
  it('a click never leaves the site', () => {
    const base = { id: 'a', message: ' Probe needs your yes ' };
    expect(asNotice({ ...base, action_url: `/catbot?with=${BOT}` }, HOME)).toEqual({
      title: 'Catbot',
      body: 'Probe needs your yes',
      url: `${HOME}/catbot?with=${BOT}`,
    });
    for (const action_url of ['https://evil.example', '//evil.example', 'javascript:1', null]) {
      expect(asNotice({ ...base, action_url }, HOME).url).toBe(`${HOME}/catbot?app=catbot`);
    }
    expect(asNotice({ ...base, metadata: { title: 'Probe' } }, HOME).title).toBe('Probe');
  });
  it('says a sentence once when it is title and text alike', () => {
    const n = { id: 'a', message: 'Reminder: Stretch', metadata: { title: 'Reminder: Stretch' } };
    expect(asNotice(n, HOME)).toMatchObject({ title: 'Catbot', body: 'Reminder: Stretch' });
  });
});

describe('the window', () => {
  it('opens at its usual size when nothing sensible was saved', () => {
    expect(saneBounds(null)).toEqual({ width: 1100, height: 780 });
    expect(saneBounds({ width: 'x' })).toEqual({ width: 1100, height: 780 });
    expect(saneBounds({ width: 10, height: 99999, x: 5, y: 6 })).toEqual({
      width: 380,
      height: 3000,
      x: 5,
      y: 6,
    });
  });
});

describe('the website and the app agree', () => {
  const root = join(__dirname, '../../..');
  const pkg = JSON.parse(readFileSync(join(root, 'desktop/catbot/package.json'), 'utf8'));
  it('on the word that marks the app', () => {
    expect(CATBOT_DESKTOP_AGENT_MARK).toBe(AGENT_MARK);
    expect(CATBOT_DESKTOP_PROTOCOL).toBe(PROTOCOL);
  });
  it('on the addresses of signing in through the browser, and on the version that can', () => {
    expect(CATBOT_DESKTOP_SIGN_IN.start).toBe(SIGN_IN.start);
    expect(CATBOT_DESKTOP_SIGN_IN.ask).toBe(SIGN_IN.ask);
    expect(CATBOT_DESKTOP_SIGN_IN.finish).toBe(SIGN_IN.finish);
    expect(CATBOT_DESKTOP_SIGN_IN.header).toBe(SIGN_IN_HEADER);
    expect(API_ROUTES.AUTH.DESKTOP_EXCHANGE).toBe(SIGN_IN.exchange);
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), 'desktop/catbot/package.json'), 'utf8')
    ) as { version: string };
    // The app that ships this code is at least the version the site offers the button to.
    expect(desktopSignsInByBrowser(`x CatbotDesktop/${pkg.version}`)).toBe(true);
    expect(desktopSignsInByBrowser('x CatbotDesktop/0.1.1')).toBe(false);
    expect(desktopSignsInByBrowser('Mozilla/5.0 Chrome/150')).toBe(false);
  });
  it('on the names of the files that are downloaded', () => {
    expect(pkg.build.artifactName).toBe('Catbot-${os}-${arch}.${ext}');
    const names = CATBOT_DOWNLOADS.flatMap(d => d.files.map(f => f.href.split('/').pop()));
    expect(names).toEqual([
      'Catbot-linux-x86_64.AppImage',
      'Catbot-linux-amd64.deb',
      'Catbot-mac-universal.dmg',
      'Catbot-win-x64.exe',
    ]);
    const workflow = readFileSync(join(root, '.github/workflows/catbot-desktop.yml'), 'utf8');
    for (const name of names) {
      expect(workflow).toContain(name as string);
    }
  });
  it('on where the app updates from: this site, and only release files are sent on', () => {
    expect(pkg.build.publish).toEqual({
      provider: 'generic',
      url: `${HOME}${CATBOT_DOWNLOAD_PATH}`,
    });
    for (const ok of [
      'Catbot-linux-x86_64.AppImage',
      'Catbot-mac-universal.zip',
      'latest.yml',
      'latest-mac.yml',
    ]) {
      expect(CATBOT_RELEASE_FILE.test(ok)).toBe(true);
    }
    for (const bad of [
      '../x',
      'latest.yml/../../x',
      'other.exe',
      'Catbot-',
      'latest-x.yml',
      'Catbot-a/b',
    ]) {
      expect(CATBOT_RELEASE_FILE.test(bad)).toBe(false);
    }
  });
  it('on the icon, which is the one the website installs with', () => {
    const icons = JSON.stringify(pkg.build);
    expect(icons).toContain('../../public/icons/catbot-512.png');
  });
});
