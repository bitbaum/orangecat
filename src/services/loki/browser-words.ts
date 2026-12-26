/**
 * The two lines a step in a bot's browser leaves in the thread that say
 * whether the browser is open: where it now is, and that it was closed.
 * Written by `browser.ts` (server), read by the chat to offer the live view
 * (components/companions/talk/browser-open.ts). One place, so a reworded
 * line cannot leave the chat blind.
 */

/** Starts the line that says where the browser is now. */
export const BROWSER_NOW_ON = 'Now on: ';

/** The whole line of a closed browser. */
export const BROWSER_CLOSED_LINE = 'The browser is closed.';
