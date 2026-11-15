/**
 * What to do before a day in the calendar. A calendar entry says when
 * something happens; the to-dos that get a person ready for it ("Rehearse
 * the slides", "Charge the laptop") belong on the list, each due before the
 * day. This asks the platform's model for them, a handful at most, and
 * dates each one between today and the day itself.
 *
 * Nothing is added here: the person picks which to keep, and a kept one is
 * an ordinary task, which can then be handed to a bot.
 */

import { callPlatformJson, parseJsonLoose } from '@/services/cat/platform-llm';

export const PREP_MAX = 4;
const TITLE_MAX = 120;

export interface PrepEntry {
  title: string;
  /** YYYY-MM-DD the entry falls on. */
  day: string;
  /** "09:00", "09:00 to 10:00", "All day". */
  time?: string | null;
  location?: string | null;
}

export interface PrepTodo {
  title: string;
  /** YYYY-MM-DD it is due: never before today, never after the entry's day. */
  day: string;
}

const SYSTEM = [
  'You help a person get ready for something in their calendar.',
  'Given the entry, list the few concrete to-dos that prepare them for it, the ones a careful assistant would put on their list.',
  'Each to-do is one short imperative line in the language of the entry ("Rehearse the talk once out loud"), something that can be done in one sitting.',
  `At most ${PREP_MAX}. If the entry needs no preparation (a lunch, a routine call), return none.`,
  'For each, say how many days before the entry it is best done (0 = that day).',
  'Answer only JSON: {"todos":[{"title":"…","daysBefore":2}]}',
].join(' ');

/** What the model is told about the entry. Pure. */
export function prepPrompt(entry: PrepEntry, today: string): string {
  return [
    `Today is ${today}.`,
    `Calendar entry: "${entry.title}" on ${entry.day}${entry.time ? `, ${entry.time}` : ''}.`,
    entry.location ? `Where: ${entry.location}.` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** `day` moved by `delta` days. Pure. */
export function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** The model's answer as dated to-dos; anything malformed is dropped. Pure. */
export function readPrepAnswer(raw: string | null, entryDay: string, today: string): PrepTodo[] {
  const parsed = parseJsonLoose<{ todos?: unknown }>(raw);
  const list = Array.isArray(parsed?.todos) ? parsed.todos : [];
  const seen = new Set<string>();
  const todos: PrepTodo[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const { title, daysBefore } = item as { title?: unknown; daysBefore?: unknown };
    const text = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : '';
    if (!text || seen.has(text.toLowerCase())) {
      continue;
    }
    seen.add(text.toLowerCase());
    const before =
      typeof daysBefore === 'number' && Number.isFinite(daysBefore)
        ? Math.max(0, Math.round(daysBefore))
        : 1;
    const due = shiftDay(entryDay, -before);
    todos.push({
      title: text.slice(0, TITLE_MAX),
      day: due < today ? today : due,
    });
    if (todos.length >= PREP_MAX) {
      break;
    }
  }
  return todos;
}

/**
 * The to-dos that prepare for one entry. `null` when no model answered, so
 * the page can say so rather than show an empty list as if none were needed.
 */
export async function suggestPrep(entry: PrepEntry, today: string): Promise<PrepTodo[] | null> {
  const raw = await callPlatformJson(SYSTEM, prepPrompt(entry, today), {
    temperature: 0.4,
    maxTokens: 400,
    timeoutMs: 15_000,
  });
  return raw === null ? null : readPrepAnswer(raw, entry.day, today);
}
