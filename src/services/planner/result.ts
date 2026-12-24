/**
 * What a change to a to-do or a calendar entry answers with, for every
 * caller: the pages, the routes, the Cat, the bots and programs outside.
 * Either the thing as it is now and the call that takes the change back, or
 * a sentence for a person and a code for a machine. Pure.
 */

/**
 * not_found:  no such thing of theirs (the only one that is a 404)
 * not_yours:  they can see it, and only the person who made it may do this
 * unreadable: words that could not be read as a time, a repeat or a priority
 * invalid:    readable, but it cannot be ("it cannot end before it starts")
 * conflict:   it changed, or is in a state that does not allow this
 * failed:     our side
 */
export type PlannerErrorCode =
  'not_found' | 'not_yours' | 'unreadable' | 'invalid' | 'conflict' | 'failed';

export interface PlannerRefusal {
  ok: false;
  code: PlannerErrorCode;
  error: string;
}

export const refuse = (code: PlannerErrorCode, error: string): PlannerRefusal => ({
  ok: false,
  code,
  error,
});

/** The call that takes a change back: which function, and what to give it. */
export const UNDO_CALLS = [
  'todo.change',
  'todo.remove',
  'entry.add',
  'entry.change',
  'entry.remove',
] as const;
export interface UndoCall {
  do: (typeof UNDO_CALLS)[number];
  arguments: Record<string, unknown>;
}

/** Whose words a thing is made of, most trusted first. */
export const WORDS_FROM = ['me', 'cat', 'bot', 'others'] as const;
export type WordsFrom = (typeof WORDS_FROM)[number];

/** `made_by` as it is stored: 'me', 'cat', or the id of a bot or a program. */
export const writerId = (madeBy: string | null | undefined): string =>
  (madeBy || 'me').slice(0, 64);

/** A program that writes with the person's sign-in counts as a bot. Pure. */
export const writerWords = (madeBy: string | null | undefined): WordsFrom => {
  const id = writerId(madeBy);
  return id === 'me' || id === 'cat' ? id : 'bot';
};

/** A stored or offered value; anything unknown is the least trusted. Pure. */
export const readWordsFrom = (value: unknown): WordsFrom =>
  WORDS_FROM.find(w => w === value) ?? 'others';

/**
 * Whose words it is made of after one more writer. It only ever goes down: a
 * bot's sentence does not become the person's because they fixed its title.
 */
export const leastTrusted = (a: WordsFrom, b: WordsFrom): WordsFrom =>
  WORDS_FROM[Math.max(WORDS_FROM.indexOf(a), WORDS_FROM.indexOf(b))] ?? 'others';

export const cleanText = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
