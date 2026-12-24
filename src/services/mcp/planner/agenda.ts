/**
 * orangecat_agenda: the one cheap read. What is on between two times, what is
 * to be done, and what waits for a yes.
 */
import { addDays } from '@bitbaum/whenkit';
import { z } from 'zod';
import { hasScope } from '@/lib/api/resolveRequestAuth';
import { parseWhen, RANGE_DAYS_MAX, readAgendaBetween } from '@/services/planner/calendar';
import { entryOfItem } from '@/services/planner/entry-shape';
import { readTodos, TODOS_PER_PAGE_MAX } from '@/services/planner/todo-read';
import type { Todo } from '@/services/planner/todo-shape';
import { readWaiting, type WaitingItem } from '@/services/planner/waiting';
import { wallText, zonedIso } from '@/services/planner/when-text';
import { logger } from '@/utils/logger';
import { adminDb, toolError, type McpTool } from '../tool';
import { plannerMarker } from './marker';
import {
  answer,
  ASK_AGAIN_AFTER,
  botNames,
  clockOf,
  eventOf,
  eventShape,
  todoItem,
  todoShape,
  waitingOf,
  waitingShape,
  WHOSE_WORDS,
  zoneInput,
} from './shapes';

const UNDATED_MAX = 10;
const WAITING_SHOWN = 10;
const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const NOT_ALLOWED_TO_SEE_WAITING =
  'What waits for your yes is not in here, because this connection may not see it.';

/** The two instants that were asked for, or a sentence saying what is wrong with them. Pure. */
export function spanOf(
  said: { from?: string; to?: string },
  zone: string,
  now: Date
): { from: Date; until: Date } | { error: string } {
  const midnight = (day: string) => parseWhen(day, zone) as string;
  const read = (words: string, end: boolean) =>
    // A day alone as the end is all of that day.
    end && DAY.test(words) ? midnight(addDays(words, 1)) : parseWhen(words, zone, { now });
  const unreadable = (words: string) => ({
    error: `I could not read the day and time from "${words.slice(0, 80)}".`,
  });
  const today = wallText(now.toISOString(), zone).slice(0, 10);
  const from = said.from ? read(said.from.trim(), false) : midnight(today);
  if (!from) {
    return unreadable(said.from ?? '');
  }
  const until = said.to
    ? read(said.to.trim(), true)
    : midnight(addDays(wallText(from, zone).slice(0, 10), 1));
  if (!until) {
    return unreadable(said.to ?? '');
  }
  const long = Date.parse(until) - Date.parse(from);
  if (long <= 0) {
    return { error: 'It cannot end before it starts.' };
  }
  // An hour more, for the day the clocks go back.
  if (long > RANGE_DAYS_MAX * DAY_MS + 3_600_000) {
    return { error: `Ask for ${RANGE_DAYS_MAX} days at most.` };
  }
  return { from: new Date(from), until: new Date(until) };
}

/** Which open to-dos an agenda shows: due in the span, then late ones, then a few with no day. Pure. */
export function todosFor(
  todos: readonly Todo[],
  span: { from: Date; until: Date }
): { shown: Todo[]; left: number } {
  const at = (t: Todo) => Date.parse(t.due ?? '');
  const inSpan = todos.filter(
    t => t.due && at(t) >= span.from.getTime() && at(t) < span.until.getTime()
  );
  const late = todos.filter(t => t.overdue && !inSpan.includes(t));
  const undated = todos.filter(t => !t.due);
  return {
    shown: [...inSpan, ...late, ...undated.slice(0, UNDATED_MAX)],
    left: Math.max(0, undated.length - UNDATED_MAX),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const agendaTool: McpTool = {
  name: 'orangecat_agenda',
  title: 'See the agenda',
  description:
    'Reads the person’s calendar and open to-dos between two times (today when none are said), and what waits for their yes. Use it for "what do I have today" or "am I free on Friday", and before adding anything, to see what is there. Send the marker of the last answer as if_marker: when nothing changed the answer is only {changed: false}. Do not ask more often than ask_again_after says. ' +
    WHOSE_WORDS,
  scope: 'planner.read',
  inputSchema: {
    from: z
      .string()
      .max(80)
      .optional()
      .describe(
        'ISO 8601, e.g. 2026-12-24T00:00:00+01:00 or 2026-12-24. Default: the start of today.'
      ),
    to: z
      .string()
      .max(80)
      .optional()
      .describe(
        `The same; a day alone means to the end of that day. Default: the end of the first day. At most ${RANGE_DAYS_MAX} days after from.`
      ),
    zone: zoneInput,
    if_marker: z.string().max(100).optional().describe('The marker of your last answer.'),
  },
  outputSchema: {
    changed: z.boolean(),
    marker: z.string().describe('Compare it, never read it.'),
    as_of: z.string(),
    ask_again_after: z.number().int().describe('Seconds to wait before asking again.'),
    zone: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    events: z.array(eventShape).optional(),
    todos: z.array(todoShape).optional(),
    waiting: z.array(waitingShape).optional(),
    more: z
      .object({ todos: z.number().int(), waiting: z.number().int() })
      .optional()
      .describe('How many were left out of each list.'),
    notes: z.array(z.string()).optional().describe('What could not be read, for the person.'),
  },
  readOnly: true,
  async run(args, { caller }) {
    const db = adminDb();
    const { userId } = caller;
    const now = new Date();
    const zone = await clockOf(db, caller, args.zone);
    const span = spanOf(args as { from?: string; to?: string }, zone, now);
    if ('error' in span) {
      return toolError(span.error);
    }
    const [from, to] = [span.from, span.until].map(d => zonedIso(d.toISOString(), zone));
    const seesWaiting = hasScope(caller.scopes, 'approvals.read');
    const marker = await plannerMarker(db, userId, {
      now,
      zone,
      asked: ['agenda', from, to, seesWaiting],
      todos: 'open',
      entries: true,
      waiting: seesWaiting,
    });
    const same = {
      marker,
      as_of: zonedIso(now.toISOString(), zone),
      ask_again_after: ASK_AGAIN_AFTER,
    };
    if (args.if_marker === marker) {
      return answer('Nothing has changed.', { changed: false, ...same });
    }
    const [agenda, page, waits] = await Promise.all([
      readAgendaBetween(db, userId, span.from, span.until, { zone }),
      readTodos(db, userId, { zone, now, limit: TODOS_PER_PAGE_MAX }),
      seesWaiting
        ? readWaiting(db, userId, now).catch((error): null => {
            logger.warn('agenda without what waits', { error }, 'MCP');
            return null;
          })
        : ([] as WaitingItem[]),
    ]);
    // A to-do that is due is in `todos`, with everything about it, and not twice.
    const items = agenda.items.filter(i => i.source !== 'task' && i.source !== 'reminder');
    const seen = new Map<string, number>();
    const events = items.map(i => {
      const event = eventOf(entryOfItem(i, zone));
      const times = (seen.get(event.id) ?? 0) + 1;
      seen.set(event.id, times);
      // Two of the same name at the same time in one outside calendar are two.
      return times > 1 && !event.editable ? { ...event, id: `${event.id}_${times}` } : event;
    });
    const { shown, left } = todosFor(page?.todos ?? [], span);
    const names = await botNames(db, userId, shown);
    const waiting = (waits ?? []).slice(0, WAITING_SHOWN);
    return answer(
      `${plural(events.length, 'thing', 'things')} in the calendar, ${plural(shown.length, 'to-do', 'to-dos')}, ${waiting.length} waiting for a yes.`,
      {
        changed: true,
        ...same,
        zone,
        from,
        to,
        events,
        todos: shown.map(t => todoItem(t, names, zone)),
        waiting: waiting.map(w => waitingOf(w, zone)),
        more: { todos: left + (page?.more ?? 0), waiting: (waits ?? []).length - waiting.length },
        notes: [
          agenda.googleNote,
          page || agenda.googleNote?.includes('to-dos')
            ? null
            : 'Your to-dos could not be read just now.',
          waits ? null : 'What waits for your yes could not be read just now.',
          seesWaiting ? null : NOT_ALLOWED_TO_SEE_WAITING,
        ].filter((n): n is string => Boolean(n)),
      }
    );
  },
};
