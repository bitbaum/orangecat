/**
 * Talking with a draft: the author asks about their own article ("what is the
 * weakest part?", "would a sceptic accept this?") and gets an editor's answer.
 * Nothing is changed here. When the answer amounts to an edit, it also comes
 * back as one instruction the author can hand to `instructEdit` with a press.
 */
import { callPlatformJson, parseJsonLoose } from './platform-llm';
import { logger } from '@/utils/logger';

/** A whole long article fits; anything past this is cut from the end. */
export const DISCUSS_MAX_ARTICLE_CHARS = 40_000;
const MAX_TURNS = 12;
const MAX_TURN_CHARS = 2000;

export interface DiscussTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface DiscussAnswer {
  answer: string;
  /** One instruction that would carry out what the answer recommends, or ''. */
  change: string;
}

const SYSTEM = `You are the editor inside OrangeCat. The author is reading their own article and talking with you about it. You have the whole article.

- Answer the question they asked, honestly and specifically. If something is weak, unclear, unsupported or missing, say so plainly and say where: quote a few of the article's own words so they can find the place.
- Be brief: a few sentences, or a short list when they ask for several things. Plain words. No praise for its own sake, no preamble, no summary of the article back to them.
- Judge only what is on the page. Never invent facts, figures or sources, and never claim the article says something it does not. If you cannot tell, say so.
- Their words were probably spoken. Read them for what they mean.
- You do not change the article. If your answer recommends one specific edit, also give it as "change": a single instruction, in the author's voice, that an editor could carry out on that place without seeing this conversation (for example: Give a concrete example after the sentence that starts "Most of what is wrong"). Otherwise "change" is "".

Output ONLY JSON: {"answer":"markdown","change":"one instruction or empty"}.`;

/** The conversation so far, oldest first, trimmed to what the model needs. */
export function trimTurns(turns: readonly DiscussTurn[]): DiscussTurn[] {
  return turns
    .filter(turn => turn.content.trim())
    .slice(-MAX_TURNS)
    .map(turn => ({ role: turn.role, content: turn.content.trim().slice(0, MAX_TURN_CHARS) }));
}

export async function discussArticle(input: {
  title?: string;
  text: string;
  /** The part of the article on the author's screen when they asked. */
  focus?: string;
  messages: readonly DiscussTurn[];
}): Promise<DiscussAnswer | null> {
  const turns = trimTurns(input.messages);
  const last = turns[turns.length - 1];
  const text = input.text.trim().slice(0, DISCUSS_MAX_ARTICLE_CHARS);
  if (!text || !last || last.role !== 'user') {
    return null;
  }
  const earlier = turns
    .slice(0, -1)
    .map(turn => `${turn.role === 'user' ? 'AUTHOR' : 'EDITOR'}: ${turn.content}`)
    .join('\n\n');
  const user = `${input.title ? `Article title: ${input.title}\n\n` : ''}ARTICLE:
"""
${text}
"""
${
  input.focus?.trim()
    ? `\nTHE PART ON THE AUTHOR'S SCREEN (what "this" and "here" mean):\n"""\n${input.focus.trim().slice(0, 6000)}\n"""\n`
    : ''
}${earlier ? `\nTHE CONVERSATION SO FAR:\n${earlier}\n` : ''}
THE AUTHOR NOW SAYS:
"""
${last.content}
"""

Answer as JSON.`;
  const raw = await callPlatformJson(SYSTEM, user, { temperature: 0.4, maxTokens: 1200 });
  const parsed = parseJsonLoose<{ answer?: unknown; change?: unknown }>(raw);
  const answer = typeof parsed?.answer === 'string' ? parsed.answer.trim() : '';
  if (!answer) {
    logger.warn('writing-discuss: empty answer', {}, 'WritingDiscuss');
    return null;
  }
  const change = typeof parsed?.change === 'string' ? parsed.change.trim().slice(0, 600) : '';
  return { answer, change };
}
