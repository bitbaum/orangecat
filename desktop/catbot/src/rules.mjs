/**
 * Catbot's desktop app: the rules, without Electron.
 *
 * The app is a window on the website (one Catbot, two ways to open it), so
 * everything it decides by itself is here, where a test can read it: which
 * address stays in the window, which notification is new, what a
 * `catbot://` link opens. main.mjs only wires these to Electron.
 */

export const HOME_URL = 'https://orangecat.ch';
/** The page the app opens: Catbot, told that it is the separate app. */
export const START_PATH = '/catbot?app=catbot';
export const PROTOCOL = 'catbot';
/** How the website knows it runs inside this app (`CatbotDesktop/<version>`). */
export const AGENT_MARK = 'CatbotDesktop';
export const NOTIFY_EVERY_MS = 60_000;
/**
 * Signing in through the person's browser. The sign-in page moves the window
 * to START; the app catches that, opens ASK in the browser with the SHA-256
 * of a secret it just made, and the browser answers with
 * `catbot://signin?code=…`. The window then opens FINISH with the code after
 * the `#`, and that page posts it to EXCHANGE. The secret never reaches a
 * page: the app itself adds it, as SIGN_IN_HEADER, to that one request. So a
 * link somebody posted cannot sign this window in as them: no page can send
 * the header, and nobody else knows this app's secret.
 * The same words as CATBOT_DESKTOP_SIGN_IN in src/config/catbot-desktop.ts
 * (a test holds them together).
 */
export const SIGN_IN = {
  start: '/auth/desktop/start',
  ask: '/auth/desktop',
  finish: '/auth/desktop/finish',
  exchange: '/api/auth/desktop/exchange',
};
export const SIGN_IN_HEADER = 'x-catbot-signin';
/** A code is good for two minutes; a secret older than this is forgotten. */
export const SIGN_IN_WAIT_MS = 10 * 60_000;

/** The site this app shows. Another address only for development, and only a local one. */
export function homeOrigin(given) {
  if (!given) {
    return HOME_URL;
  }
  try {
    const u = new URL(given);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return local && u.protocol === 'http:' ? u.origin : HOME_URL;
  } catch {
    return HOME_URL;
  }
}

/**
 * Where an address goes.
 *   'window'   it is Catbot's own site: it stays in the app
 *   'browser'  somebody else's page: the person's browser opens it
 *   'refuse'   not a web address (file:, javascript:, an app link): nothing opens
 *
 * A sign-in that leaves for another site and comes back (Google, GitHub) is a
 * page the person asked for from our sign-in page: it stays, or the answer
 * would arrive in a browser that is not signed in here.
 */
export function whereItGoes(url, home, { from, newWindow = false } = {}) {
  let to;
  try {
    to = new URL(url);
  } catch {
    return 'refuse';
  }
  if (to.origin === home) {
    return 'window';
  }
  if (to.protocol !== 'https:') {
    return 'refuse';
  }
  if (!newWindow && from && isSignInPage(from, home)) {
    return 'window';
  }
  return 'browser';
}

function isSignInPage(url, home) {
  try {
    const u = new URL(url);
    return u.origin !== home || /^\/(auth|login|signup|api\/auth)(\/|$)/.test(u.pathname);
  } catch {
    return false;
  }
}

/** Whether the window is being moved to the address that means "sign in with the browser". */
export function isSignInStart(url, home) {
  try {
    const u = new URL(url);
    return u.origin === home && u.pathname === SIGN_IN.start;
  } catch {
    return false;
  }
}

/** The page the browser opens: it is shown the secret's SHA-256, never the secret. */
export function signInAskUrl(home, challenge) {
  return `${home}${SIGN_IN.ask}?challenge=${encodeURIComponent(challenge)}`;
}

/** The code in a `catbot://signin?code=…` link, or null for any other link. */
export function signInCode(link) {
  let u;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  if (u.protocol !== `${PROTOCOL}:` || u.hostname !== 'signin') {
    return null;
  }
  const code = u.searchParams.get('code');
  return code && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(code) && code.length <= 600 ? code : null;
}

/** The secret of a sign-in this app started, while it is fresh. */
function freshSecret(pending, now) {
  return pending && typeof pending.verifier === 'string' && now - pending.at <= SIGN_IN_WAIT_MS
    ? pending.verifier
    : null;
}

/**
 * Where the window goes with a code: the page that exchanges it. Only when
 * this app asked for one and still holds the secret; a code that arrives
 * unasked (a link somebody sent) opens nothing.
 */
export function signInFinishUrl(home, code, pending, now = Date.now()) {
  if (!code || !freshSecret(pending, now)) {
    return null;
  }
  return `${home}${SIGN_IN.finish}#${new URLSearchParams({ code }).toString()}`;
}

/**
 * The headers of the request that exchanges the code: whatever a page put
 * under the secret's name is taken off, and the app's own secret is put on
 * when it has a sign-in under way.
 */
export function withSignInSecret(headers, pending, now = Date.now()) {
  const out = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (name.toLowerCase() !== SIGN_IN_HEADER) {
      out[name] = value;
    }
  }
  const secret = freshSecret(pending, now);
  if (secret) {
    out[SIGN_IN_HEADER] = secret;
  }
  return out;
}

/** The page a `catbot://` link opens; anything unknown opens the list. */
export function pageForLink(link, home) {
  const start = home + START_PATH;
  let u;
  try {
    u = new URL(link);
  } catch {
    return start;
  }
  if (u.protocol !== `${PROTOCOL}:`) {
    return start;
  }
  const withId = u.searchParams.get('with');
  return withId && /^[0-9a-f-]{36}$/i.test(withId)
    ? `${start}&with=${withId.toLowerCase()}`
    : start;
}

/** The link among a second start's arguments, if it was started by one. */
export function linkIn(argv) {
  return argv.find(a => typeof a === 'string' && a.startsWith(`${PROTOCOL}://`)) ?? null;
}

/**
 * Which unread notifications to show now. The first read after a start shows
 * nothing (they were unread before the app opened; the list already says so);
 * after that, each one is shown once.
 */
export function newToShow(unread, seen) {
  const rows = (Array.isArray(unread) ? unread : []).filter(
    n => n && typeof n.id === 'string' && typeof n.message === 'string' && n.message.trim()
  );
  const ids = new Set(rows.map(n => n.id));
  if (seen === null) {
    return { show: [], seen: ids };
  }
  const show = rows.filter(n => !seen.has(n.id)).slice(0, 3);
  return { show, seen: new Set([...seen].filter(id => ids.has(id)).concat([...ids])) };
}

/** What a notification says and where a click on it leads (never off the site). */
export function asNotice(n, home) {
  const title =
    n.metadata && typeof n.metadata.title === 'string' && n.metadata.title.trim()
      ? n.metadata.title.trim()
      : 'Catbot';
  let url = home + START_PATH;
  if (
    typeof n.action_url === 'string' &&
    n.action_url.startsWith('/') &&
    !n.action_url.startsWith('//')
  ) {
    url = home + n.action_url;
  }
  const body = n.message.trim().slice(0, 240);
  // Many notifications carry their one sentence as title too: said once, under the app's name.
  return { title: title === n.message.trim() ? 'Catbot' : title.slice(0, 80), body, url };
}

/** Window size and place from the last time, if it is still sensible. */
export function saneBounds(saved) {
  const ok = v => Number.isFinite(v);
  if (!saved || !ok(saved.width) || !ok(saved.height)) {
    return { width: 1100, height: 780 };
  }
  const size = {
    width: Math.min(Math.max(Math.round(saved.width), 380), 4000),
    height: Math.min(Math.max(Math.round(saved.height), 560), 3000),
  };
  return ok(saved.x) && ok(saved.y)
    ? { ...size, x: Math.round(saved.x), y: Math.round(saved.y) }
    : size;
}
