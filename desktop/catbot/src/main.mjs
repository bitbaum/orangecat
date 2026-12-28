/**
 * Catbot, the desktop app: a window on https://orangecat.ch/catbot.
 *
 * One Catbot, two ways to open it. The screen is the website's own, so what
 * ships there is here the same minute; this file adds only what a browser tab
 * cannot do: its own window and icon, a place in the tray, notifications
 * while the window is closed, `catbot://` links, and updates of itself.
 * Every decision it makes is a rule in rules.mjs.
 */
import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  nativeImage,
  session,
  shell,
} from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AGENT_MARK,
  NOTIFY_EVERY_MS,
  PROTOCOL,
  START_PATH,
  asNotice,
  homeOrigin,
  isSignInStart,
  linkIn,
  newToShow,
  pageForLink,
  saneBounds,
  SIGN_IN,
  signInAskUrl,
  signInCode,
  signInFinishUrl,
  whereItGoes,
  withSignInSecret,
} from './rules.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const HOME = homeOrigin(process.env.CATBOT_URL);
const SMOKE = process.env.CATBOT_SMOKE ?? '';
const boundsFile = () => join(app.getPath('userData'), 'window.json');
const iconPath = () => {
  const packed = join(process.resourcesPath ?? '', 'icon.png');
  return existsSync(packed)
    ? packed
    : join(here, '..', '..', '..', 'public', 'icons', 'catbot-512.png');
};

let win = null;
let tray = null;
let quitting = false;
let seen = null;
/** The secret of a sign-in this app started in the browser, until the answer comes. */
let signingIn = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}
app.setName('Catbot');
if (process.platform === 'linux') {
  app.setDesktopName('catbot.desktop');
}

function readBounds() {
  try {
    return saneBounds(JSON.parse(readFileSync(boundsFile(), 'utf8')));
  } catch {
    return saneBounds(null);
  }
}

function show(url) {
  if (!win) {
    open(url);
    return;
  }
  if (win.isMinimized()) {
    win.restore();
  }
  win.show();
  win.focus();
  if (url) {
    void win.loadURL(url);
  }
}

function open(url) {
  win = new BrowserWindow({
    ...readBounds(),
    minWidth: 380,
    minHeight: 560,
    title: 'Catbot',
    icon: iconPath(),
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  win.webContents.setUserAgent(
    `${win.webContents.getUserAgent()} ${AGENT_MARK}/${app.getVersion()}`
  );

  // Somebody else's page opens in the person's browser, never in this window.
  win.webContents.setWindowOpenHandler(({ url: to }) => {
    const where = whereItGoes(to, HOME, { newWindow: true });
    if (where === 'window') {
      void win?.loadURL(to);
    } else if (where === 'browser') {
      void shell.openExternal(to);
    }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, to) => {
    // "Sign in with your browser": the page stays, the browser opens.
    if (isSignInStart(to, HOME)) {
      event.preventDefault();
      signInWithBrowser();
      return;
    }
    const where = whereItGoes(to, HOME, { from: win?.webContents.getURL() });
    if (where === 'window') {
      return;
    }
    event.preventDefault();
    if (where === 'browser') {
      void shell.openExternal(to);
    }
  });
  win.webContents.on('did-fail-load', (_e, code, why, _url, mainFrame) => {
    if (!mainFrame || code === -3) {
      return;
    }
    if (SMOKE) {
      console.error(`smoke: the page did not load (${code} ${why})`);
      app.exit(1);
      return;
    }
    void win?.loadFile(join(here, 'offline.html'));
  });

  const keep = () => {
    if (win && !win.isMinimized() && !win.isFullScreen()) {
      try {
        writeFileSync(boundsFile(), JSON.stringify(win.getBounds()));
      } catch {
        // A window that is not remembered opens at its usual size.
      }
    }
  };
  win.on('close', event => {
    keep();
    // With a tray icon, closing the window keeps Catbot running so that a
    // notification can still arrive; Quit is in the tray's menu.
    if (!quitting && tray && !SMOKE) {
      event.preventDefault();
      win?.hide();
    }
  });
  win.on('closed', () => {
    win = null;
  });
  void win.loadURL(url ?? HOME + START_PATH);
}

/** Only Catbot's own site may ask, and only for these: a microphone to talk, a notification, the clipboard. */
function guardPermissions() {
  const allowed = new Set(['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen']);
  const ours = url => {
    try {
      return new URL(url).origin === HOME;
    } catch {
      return false;
    }
  };
  guardSignInExchange();
  session.defaultSession.setPermissionRequestHandler((wc, permission, done, details) => {
    const video = permission === 'media' && details.mediaTypes?.includes('video');
    done(ours(details.requestingUrl ?? wc.getURL()) && allowed.has(permission) && !video);
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => {
    return ours(origin ?? '') && allowed.has(permission);
  });
}

function makeTray() {
  try {
    const image = nativeImage.createFromPath(iconPath()).resize({ width: 22, height: 22 });
    tray = new Tray(image);
    tray.setToolTip('Catbot');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open Catbot', click: () => show() },
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            quitting = true;
            app.quit();
          },
        },
      ])
    );
    tray.on('click', () => show());
  } catch {
    // No tray on this desktop: closing the window then quits, as a person expects.
    tray = null;
  }
}

/**
 * Notifications while the window is closed. The website's own (web push)
 * need a push service no desktop app has, so the app asks the site, as the
 * signed-in person, what is unread, and shows each new one once.
 */
async function lookForNews() {
  try {
    const res = await session.defaultSession.fetch(
      `${HOME}/api/notifications?filter=unread&limit=20`,
      { headers: { accept: 'application/json' } }
    );
    if (!res.ok) {
      // Signed out: nothing is seen, so signing in does not ring for old news.
      seen = null;
      app.setBadgeCount(0);
      return;
    }
    const body = await res.json();
    const data = body?.data ?? {};
    app.setBadgeCount(Number.isFinite(data.total) ? data.total : 0);
    const next = newToShow(data.notifications, seen);
    seen = next.seen;
    if (win?.isFocused() || !Notification.isSupported()) {
      return;
    }
    for (const row of next.show) {
      const notice = asNotice(row, HOME);
      const n = new Notification({ title: notice.title, body: notice.body, icon: iconPath() });
      n.on('click', () => show(notice.url));
      n.show();
    }
  } catch {
    // Offline: the next look is in a minute.
  }
}

async function updateItself() {
  if (!app.isPackaged || SMOKE) {
    return;
  }
  try {
    const { default: updater } = await import('electron-updater');
    updater.autoUpdater.autoDownload = true;
    await updater.autoUpdater.checkForUpdatesAndNotify();
  } catch {
    // No update this time; the app works as it is.
  }
}

/** For the build's check: start, load Catbot, save a picture, say what was loaded. */
async function smoke() {
  win.webContents.once('did-finish-load', () => {
    setTimeout(async () => {
      const image = await win.webContents.capturePage();
      writeFileSync(SMOKE, image.toPNG());
      const agent = await win.webContents.executeJavaScript('navigator.userAgent');
      console.log(`smoke: loaded ${win.webContents.getURL()}`);
      console.log(`smoke: title ${win.getTitle()}`);
      console.log(`smoke: marked ${agent.includes(AGENT_MARK)}`);
      app.exit(agent.includes(AGENT_MARK) ? 0 : 1);
    }, 4000);
  });
  setTimeout(() => {
    console.error('smoke: nothing loaded in 60 seconds');
    app.exit(1);
  }, 60_000);
}

/**
 * The person's browser is asked to sign this app in. The secret stays here;
 * the browser sees its SHA-256 and answers with a code that is worth
 * something only together with the secret (PKCE).
 */
function signInWithBrowser() {
  const verifier = randomBytes(32).toString('base64url');
  signingIn = { verifier, at: Date.now() };
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  void shell.openExternal(signInAskUrl(HOME, challenge));
}

/**
 * The one request that exchanges the code gets the secret from the app, once.
 * No page ever holds it, so no page (and no link to one) can sign this window
 * in as somebody else.
 */
function guardSignInExchange() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: [`${HOME}${SIGN_IN.exchange}`] },
    (details, done) => {
      done({ requestHeaders: withSignInSecret(details.requestHeaders, signingIn) });
      signingIn = null;
    }
  );
}

/** A `catbot://` link: the browser's answer to a sign-in, or a chat to open. */
function openLink(link) {
  const code = signInCode(link);
  if (code) {
    // A code nobody here asked for opens nothing: the window comes forward as
    // it is. The secret stays until the request that needs it (onSignInExchange).
    show(signInFinishUrl(HOME, code, signingIn) ?? undefined);
    return;
  }
  show(pageForLink(link, HOME));
}

app.on('second-instance', (_e, argv) => {
  const link = linkIn(argv);
  if (link) {
    openLink(link);
  } else {
    show();
  }
});
app.on('open-url', (event, link) => {
  event.preventDefault();
  openLink(link);
});
app.on('before-quit', () => {
  quitting = true;
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
app.on('activate', () => show());

void app.whenReady().then(() => {
  app.setAsDefaultProtocolClient(PROTOCOL);
  guardPermissions();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ])
  );
  const link = linkIn(process.argv);
  // A sign-in code cannot start the app: the secret it goes with is gone.
  open(link && !signInCode(link) ? pageForLink(link, HOME) : undefined);
  if (SMOKE) {
    void smoke();
    return;
  }
  makeTray();
  void lookForNews();
  setInterval(() => void lookForNews(), NOTIFY_EVERY_MS);
  void updateItself();
});
