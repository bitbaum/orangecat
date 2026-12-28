/**
 * Catbot as an app on a computer (desktop/catbot): where it is downloaded
 * and how the website knows it runs inside it.
 *
 * The installers are the files of the newest Catbot release, built on GitHub
 * by .github/workflows/catbot-desktop.yml. Their names are fixed by
 * desktop/catbot/package.json (`artifactName`), and the workflow refuses to
 * publish a release that lacks one, so these links cannot point at nothing.
 */

import { brand } from '@/config/brand';

/** The same word as AGENT_MARK in desktop/catbot/src/rules.mjs (a test holds them together). */
export const CATBOT_DESKTOP_AGENT_MARK = 'CatbotDesktop';
/** The same word as PROTOCOL there: the links that open the app (`catbot://…`). */
export const CATBOT_DESKTOP_PROTOCOL = 'catbot';
/**
 * Signing the app in through the person's browser
 * (services/auth/desktop-handover.ts). The app catches a move to START and
 * opens the browser instead; an app older than this version does not, so
 * the button is offered from this version on.
 */
export const CATBOT_DESKTOP_SIGN_IN = {
  since: [0, 2, 0] as const,
  start: '/auth/desktop/start',
  ask: '/auth/desktop',
  finish: '/auth/desktop/finish',
  /**
   * The header the app adds to the request that exchanges the code: its
   * secret. No page can set it (the app takes off whatever a page put there).
   */
  header: 'x-catbot-signin',
  /** Where a signed-in app window goes: the same page the app starts on. */
  home: '/catbot?app=catbot',
} as const;

/**
 * Every installer and every update is asked for at this site's own address
 * (src/app/download/catbot/[file]/route.ts), which sends the request on to
 * where the files are kept. The installed app updates from this address for
 * good, so the files can move without a new app: Loki's installers were
 * linked on GitHub directly and all broke the day GitHub hid the organisation
 * from signed-out people (November 2026).
 */
export const CATBOT_DOWNLOAD_PATH = '/download/catbot';
const RELEASE = CATBOT_DOWNLOAD_PATH;

/**
 * Where the files are kept today: the newest full release on GitHub, built by
 * the workflow. Read by the download route only; nothing a visitor sees links
 * here. Measured open to a signed-out request on 2026-12-26.
 */
export const CATBOT_RELEASE_SOURCE =
  'https://github.com/bitbaum/orangecat/releases/latest/download';

/** A name a release file can have: an installer, its block map, or an update manifest. */
export const CATBOT_RELEASE_FILE =
  /^(Catbot-[A-Za-z0-9][A-Za-z0-9._-]{0,80}|latest(-linux|-mac)?\.yml)$/;

export interface CatbotDownload {
  id: 'linux' | 'mac' | 'windows';
  system: string;
  /** The main file, and a second one where a system has two usual kinds. */
  files: readonly { label: string; href: string }[];
  /** What the person does after the download, in one sentence. */
  then: string;
}

export const CATBOT_DOWNLOADS: readonly CatbotDownload[] = [
  {
    id: 'linux',
    system: 'Linux',
    files: [
      { label: 'AppImage', href: `${RELEASE}/Catbot-linux-x86_64.AppImage` },
      { label: '.deb', href: `${RELEASE}/Catbot-linux-amd64.deb` },
    ],
    then: 'Make the AppImage runnable and open it, or install the .deb.',
  },
  {
    id: 'mac',
    system: 'Mac',
    files: [{ label: 'Download for Mac', href: `${RELEASE}/Catbot-mac-universal.dmg` }],
    then: 'Open the file and drag Catbot to Applications. The first time, open it with a right click and "Open": it is not yet signed with Apple.',
  },
  {
    id: 'windows',
    system: 'Windows',
    files: [{ label: 'Download for Windows', href: `${RELEASE}/Catbot-win-x64.exe` }],
    then: 'Open the file. Windows asks once whether to run it ("More info", then "Run anyway"): it is not yet signed with Microsoft.',
  },
];

export const CATBOT_DESKTOP_COPY = {
  title: 'Catbot on your computer',
  lede: 'Your bots and the people you write to, in a window of their own. It tells you when a bot is done, needs your yes, or somebody writes, also while the window is closed.',
  same: 'It is the same Catbot as in the browser: the same account, the same conversations, and it updates itself. You sign in through the browser you already use.',
  phoneTitle: 'On a phone',
  phone:
    'Open Catbot in the browser and add it to the home screen. It then opens like an app and can notify you.',
  openInBrowser: 'Open Catbot in the browser',
  source: `The app is open source, like the rest of ${brand.name}.`,
  /** The quiet line under Catbot's list, in a browser on a computer. */
  listLink: 'Get the desktop app',
  signIn: {
    /** On the app's sign-in screen. */
    button: 'Sign in with your browser',
    why: 'Uses the browser where you are signed in already. Google and passkeys work there.',
    waiting: 'Finish in your browser. This window signs in by itself.',
    /** In the browser. */
    askTitle: 'Sign in to the Catbot app?',
    askAs: (name: string) => `The app on this computer will be signed in as ${name}.`,
    yes: 'Open Catbot',
    notMe: 'Use another account',
    opened: 'Catbot is opening. You can close this tab.',
    notOpened: 'Nothing opened? Start Catbot and press the button there again.',
    /** In the app, while the code is exchanged. */
    finishing: 'Signing in…',
    staleLink:
      'This sign-in link is too old or was not started by this app. Start again in Catbot.',
    noAddress: 'This account has no email address yet. Add one in Settings, then try again.',
    failed: 'Signing the app in did not work. Try again.',
    again: 'Back to sign in',
  },
} as const;
