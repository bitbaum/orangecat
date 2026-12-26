import { CATBOT_DESKTOP_AGENT_MARK } from '@/config/catbot-desktop';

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
