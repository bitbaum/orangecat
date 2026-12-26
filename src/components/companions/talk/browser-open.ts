/**
 * Is this bot's browser open? Read from the thread, which is the record of
 * every step (services/loki/browser.ts): the last line that says where the
 * browser is, or that it was closed, decides.
 *
 * It is what the thread says, not what Loki holds: a browser Loki closed
 * for being idle still reads as open here, and the live view then says that
 * no browser is open.
 */

import { BROWSER_CLOSED_LINE, BROWSER_NOW_ON } from '@/services/loki/browser-words';

export function browserOpenIn(messages: readonly { content: string }[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const text = messages[i].content;
    // A turn worked through in steps is one message with every step's lines.
    const at = Math.max(
      text.lastIndexOf(`\n${BROWSER_NOW_ON}`),
      text.startsWith(BROWSER_NOW_ON) ? 0 : -1
    );
    const closed = text.lastIndexOf(BROWSER_CLOSED_LINE);
    if (at >= 0 || closed >= 0) {
      return at > closed;
    }
  }
  return false;
}
