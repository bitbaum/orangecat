import { CATBOT_DESKTOP_AGENT_MARK, CATBOT_DESKTOP_SIGN_IN } from '@/config/catbot-desktop';

/**
 * True inside Catbot's desktop app (desktop/catbot). There the app itself
 * shows notifications and is already installed, so the website does not
 * offer either.
 */
export function inCatbotDesktop(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    navigator.userAgent.includes(`${CATBOT_DESKTOP_AGENT_MARK}/`)
  );
}

/** The app's version as the window's name for itself says it, or null outside the app. */
export function catbotDesktopVersion(agent: string): [number, number, number] | null {
  const found = new RegExp(`${CATBOT_DESKTOP_AGENT_MARK}/(\\d+)\\.(\\d+)\\.(\\d+)`).exec(agent);
  return found ? [Number(found[1]), Number(found[2]), Number(found[3])] : null;
}

/** Whether this app can send the person to their browser to sign in. */
export function desktopSignsInByBrowser(agent: string): boolean {
  const version = catbotDesktopVersion(agent);
  if (!version) {
    return false;
  }
  const since = CATBOT_DESKTOP_SIGN_IN.since;
  for (let i = 0; i < 3; i++) {
    if (version[i] !== since[i]) {
      return version[i] > since[i];
    }
  }
  return true;
}
