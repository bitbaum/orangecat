/**
 * Make a turn's tool results fit the free Groq link instead of losing it.
 *
 * Live, 2026-11-15: "What happened in the news today?" found six sources and
 * read pages of up to 9,000 characters each. The prompt then outgrew the free
 * Groq per-minute cap, the pre-flight skipped Groq, the free fallbacks were
 * rate-limited, and the person got "Cat couldn't reach an AI model" with the
 * sources already in hand. A shorter page read is a far better answer than
 * none, so on that link the longest tool results are cut down until the
 * prompt fits. Pure.
 */

import type { ToolAugmentedMessage } from './tool-use-types';

/** No tool result is cut below this: the title and the opening of a page. */
const FLOOR_CHARS = 600;
const CUT_NOTE = '\n[…cut to fit this model]';

/**
 * The messages with their tool results shortened, longest first, until
 * `fits` says yes, or every result is at the floor. Messages that are not
 * tool results are never touched. Returns the input itself when it already
 * fits or there is nothing to shorten.
 */
export function fitToolResults(
  messages: ToolAugmentedMessage[],
  fits: (messages: ToolAugmentedMessage[]) => boolean
): ToolAugmentedMessage[] {
  if (fits(messages)) {
    return messages;
  }
  const out = messages.map(m => ({ ...m })) as ToolAugmentedMessage[];
  const tools = out
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => m.role === 'tool' && typeof m.content === 'string');
  if (tools.length === 0) {
    return messages;
  }
  for (let round = 0; round < 12; round++) {
    const longest = tools
      .map(({ i }) => i)
      .sort((a, b) => String(out[b].content).length - String(out[a].content).length)[0];
    const text = String(out[longest].content);
    if (text.length <= FLOOR_CHARS + CUT_NOTE.length) {
      break;
    }
    const keep = Math.max(FLOOR_CHARS, Math.floor(text.replace(CUT_NOTE, '').length * 0.6));
    out[longest] = {
      ...out[longest],
      content: text.replace(CUT_NOTE, '').slice(0, keep) + CUT_NOTE,
    } as ToolAugmentedMessage;
    if (fits(out)) {
      return out;
    }
  }
  return out;
}
