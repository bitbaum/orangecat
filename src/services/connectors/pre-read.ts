/**
 * The read happens in code, before the model speaks.
 *
 * A model is the part that puts things into words. Whether a person's
 * calendar gets opened when they ask about their week should not depend on
 * how well that model chooses tools: the weakest free model on the chain
 * cannot be trusted to call `calendar_read`, and the strongest should not
 * have to spend a round trip deciding to. So the turn's own words decide.
 * A message that plainly asks about the calendar, the to-do list or the
 * mail has the read
 * run here, as the person, and the result is put in front of whichever
 * model answers. All that is left for the model is to say what it shows.
 *
 * Only on a plain ask, never on every turn: a mailbox is not handed to a
 * model that was asked about something else. Anything narrower than the
 * default read (one message, a search for a sender) is still the model's to
 * ask for with `gmail_read` / `calendar_read`.
 *
 * Nothing here calls a model.
 */

import { asksBtcPrice, readBtcPrice } from './btc-price';
import { calculate } from './calc';
import { asksWeather, placeFromZone, readWeather } from './weather';
import { dayLabel, formatTime } from '@bitbaum/whenkit';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { APP_LOCALE } from '@/utils/locale';
import { logger } from '@/utils/logger';
import { PLANNER_HANDS } from '@/services/planner/hands';
import { CONNECTOR_HANDS, OUTSIDE_CONTENT_NOTE } from './hands';

export interface ConnectorIntent {
  /** Read the calendar this many days ahead. */
  calendar?: { days: number };
  /** Search the mail with these Gmail words. */
  mail?: { query: string };
  /** Read what is open on the to-do list. */
  tasks?: true;
}

const CALENDAR =
  /\b(calendar|kalender|agenda|schedule|appointments?|meetings?|termin(e|en|kalender)?|besprechung(en)?)\b/i;
/** "What's my day?", "how does my week look", "mein Tag". */
const MY_DAY = /\b(my (day|week|morning|afternoon|evening)|mein(en)? (tag|woche))\b/i;
/** "What do I have next week", "what's on tomorrow", "was steht morgen an". */
const WHAT_IS_ON =
  /\b(what('?s| is| do i have| should i do)|was (steht|habe ich|ist|soll ich)|anything)\b[^.?!]{0,40}\b(today|tonight|tomorrow|this week|next week|weekend|heute|morgen|diese woche|n[aä]chste woche|wochenende)\b/i;
/** The mailbox as a thing to look in; "email me when…" is a verb, not the inbox. */
const MAIL =
  /\b(e-?mails?(?!\s+(me|us|him|her|them|it|to)\b)|inbox|mailbox|posteingang|post ?fach|gmail)\b|\bmy mail\b|\bmeine mails?\b/i;
/** The list as a thing to look at; "create a task" is an instruction, not a look. */
const TASKS =
  /\b(to-?dos?( list)?|task list|my tasks|open tasks|aufgaben(liste)?|meine aufgaben|what (should|do) i (need to )?do|what needs my attention|was (muss|soll) ich (tun|machen|erledigen))\b/i;
const UNREAD = /\b(unread|ungelesen\w*|new mails?|neue mails?)\b/i;

/** How far ahead the words reach: the day asked about, and a week when unsaid. Pure. */
export function calendarReach(message: string): number {
  if (/\b(next week|n[aä]chste woche|next 2 weeks|two weeks)\b/i.test(message)) {
    return 14;
  }
  if (/\b(this month|diesen monat|next month|n[aä]chsten monat)\b/i.test(message)) {
    return 31;
  }
  if (/\b(tomorrow|morgen)\b/i.test(message)) {
    return 2;
  }
  if (/\b(today|tonight|heute|my day|mein(en)? tag)\b/i.test(message)) {
    return 1;
  }
  return 7;
}

/** What the person's own words plainly ask to have read, or null. Pure. */
export function connectorIntent(message: string): ConnectorIntent | null {
  // Words in quotes are what the person is asking about, not the ask:
  // "Translate 'I will be late for the meeting'" read their calendar (live,
  // 2026-11-15).
  const text = message
    .slice(0, 600)
    .replace(/"[^"]*"|“[^”]*”|„[^“”]*[“”]|«[^»]*»|(^|\s)'[^']*'(?=\W|$)|‘[^’]*’/g, ' ');
  const intent: ConnectorIntent = {};
  if (CALENDAR.test(text) || WHAT_IS_ON.test(text) || MY_DAY.test(text)) {
    intent.calendar = { days: calendarReach(text) };
  }
  if (MAIL.test(text)) {
    intent.mail = { query: UNREAD.test(text) ? 'is:unread in:inbox' : 'in:inbox newer_than:7d' };
  }
  if (TASKS.test(text)) {
    intent.tasks = true;
  }
  return intent.calendar || intent.mail || intent.tasks ? intent : null;
}

export interface PreRead {
  /** What goes in front of the model. */
  block: string;
  /** What was read, for the check that an answer says only what it was shown. */
  evidence: string[];
  /**
   * The person's own calendar and list as plain words, to show them when no
   * model answers: the read happened, so they still see their week. Mail is
   * never in it (null when only mail was read).
   */
  plain: string | null;
}

/**
 * How long one read may take before the answer goes on without it. The turn
 * waits for every read before the model starts, so one slow account must not
 * hold the person's answer: the browser gives up at 60 seconds.
 */
const READ_TIME_MS = 12_000;

class ReadTooSlow extends Error {}

function withinReadTime<T>(read: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    read,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ReadTooSlow()), READ_TIME_MS);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * How an answer about the calendar reads. Live, 2026-11-15: the week came
 * back as one paragraph, an event in California was listed for a person in
 * Zurich without a word, and the answer ended on what it could not do.
 */
export function calendarAnswerNote(zone: string | null | undefined): string {
  return [
    '### How to answer about their calendar',
    '- A short list grouped by day: the day in bold ("**Fri 20 Nov**"), then one line per entry ("19:00 Theater"). Never a paragraph.',
    '- Then, in one or two lines, only what needs their attention: an entry marked "check the time"; two entries at the same time; an entry far from where they are' +
      (zone ? ` (they live in the ${zone} time zone)` : '') +
      ', which is likely from a calendar they subscribed to or that someone shared, not something they attend: say so.',
    '- Leave out the free times unless they asked when they are free.',
    '- End with one useful thing you can do now, such as a reminder before an entry. Do not list what you cannot do.',
  ].join('\n');
}

/** Their own things, safe to show back without a model; mail is not. */
const OWN = new Set(['calendar_read', 'tasks_read', 'calc', 'btc_price', 'weather']);

/**
 * A read as the person should see it: ids gone, "2026-11-20 17:00" as
 * "Friday, November 20 at 5:00 PM" (the short weekday goes: the long form says it). Pure.
 */
export function readForPerson(text: string): string {
  const day = (iso: string) => dayLabel(iso, { locale: APP_LOCALE }).long;
  return text
    .replace(/ \[(entry|task)_id: [^\]]*\]/g, '')
    .replace(/ \(times in [^)]*\)/g, '')
    .replace(/\b(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) (?=\d{4}-\d{2}-\d{2}\b)/g, '')
    .replace(/(\d{4}-\d{2}-\d{2}) \(all day\)/g, (_m, d: string) => `${day(d)} (all day)`)
    .replace(
      /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})( UTC)?/g,
      (_m, d: string, t: string, utc?: string) =>
        `${day(d)} at ${formatTime(t as `${number}:${number}`, APP_LOCALE)}${utc ?? ''}`
    )
    .replace(
      / to (\d{2}:\d{2})/g,
      (_m, t: string) => ` to ${formatTime(t as `${number}:${number}`, APP_LOCALE)}`
    );
}

type Hand = (
  supabase: AnySupabaseClient,
  userId: string,
  params: Record<string, unknown>
) => Promise<{ success: boolean; data?: unknown; error?: string }>;

/** The reads a message can set off: the person's own planner, and their connected mail. */
const READS: Readonly<Record<string, Hand>> = {
  calendar_read: PLANNER_HANDS.calendar_read,
  tasks_read: PLANNER_HANDS.tasks_read,
  gmail_read: (_supabase, userId, params) => CONNECTOR_HANDS.gmail_read(userId, params),
};

/** The person's own list is their words; a calendar or a mailbox carries other people's. */
const OUTSIDE = new Set(['calendar_read', 'gmail_read']);

const shown = (outcome: { success: boolean; data?: unknown; error?: string }): string =>
  outcome.success
    ? String((outcome.data as { text?: unknown } | undefined)?.text ?? '')
    : `It could not be read: ${outcome.error ?? 'no reason given'}`;

/**
 * Run what the message plainly asks for and return it as a block for the
 * model. `allowed` narrows it (a bot's hand that is switched off, or an
 * account that is not connected, is simply not read). Never throws.
 */
export async function preReadForTurn(
  supabase: AnySupabaseClient,
  userId: string,
  message: string,
  opts: {
    allowed?: (handId: string) => boolean;
    hands?: Readonly<Record<string, Hand>>;
    /** The zone the person's browser sent, for times when they set none. */
    zone?: string | null;
  } = {}
): Promise<PreRead | null> {
  const intent = connectorIntent(message);
  // A sum in the message is worked out here, not by the model (calc.ts), and
  // the bitcoin price comes from OrangeCat's rate source, not memory.
  const sum = calculate(message);
  const price = asksBtcPrice(message);
  // The weather comes from a forecast read now (weather.ts), not memory.
  const weather = asksWeather(message);
  if (!intent && !sum && !price && !weather) {
    return null;
  }
  const hands = opts.hands ?? READS;
  const may = opts.allowed ?? (() => true);
  const jobs: Array<
    Promise<{ handId: string; title: string; text: string; ok: boolean; outside: boolean }>
  > = [];
  const run = (handId: string, title: string, params: Record<string, unknown>) => {
    if (!may(handId) || !hands[handId]) {
      return;
    }
    jobs.push(
      withinReadTime(hands[handId](supabase, userId, params))
        .catch((err: unknown) => {
          const timedOut = err instanceof ReadTooSlow;
          logger.warn(
            'Pre-read failed',
            { handId, kind: timedOut ? 'timeout' : 'threw', err },
            'connectors/pre-read'
          );
          return {
            success: false,
            error: timedOut
              ? `it took longer than ${READ_TIME_MS / 1000} seconds, so it was stopped`
              : 'the read failed just now',
          };
        })
        .then(outcome => {
          if (!outcome.success) {
            logger.warn('Pre-read refused', { handId }, 'connectors/pre-read');
          }
          return outcome;
        })
        .then(outcome => ({
          handId,
          title,
          text: shown(outcome),
          ok: outcome.success,
          outside: OUTSIDE.has(handId),
        }))
    );
  };
  if (sum) {
    jobs.push(
      Promise.resolve({
        handId: 'calc',
        title: 'Worked out exactly, in code',
        text: `${sum.expression} = ${sum.value}. Give this number as the result; do not work it out again.`,
        ok: true,
        outside: false,
      })
    );
  }
  if (price) {
    jobs.push(
      readBtcPrice().then(text => ({
        handId: 'btc_price',
        title: 'The bitcoin price, read just now',
        text,
        ok: !text.startsWith('The live bitcoin rate could not be read'),
        outside: false,
      }))
    );
  }
  if (weather) {
    jobs.push(
      readWeather(weather.place ?? placeFromZone(opts.zone), fetch, opts.zone ?? null).then(
        read => ({
          handId: 'weather',
          title: 'The weather, read just now',
          text: read.text,
          ok: read.ok,
          outside: false,
        })
      )
    );
  }
  if (intent?.calendar) {
    run('calendar_read', 'Their calendar', {
      days: intent.calendar.days,
      ...(opts.zone ? { zone: opts.zone } : {}),
    });
  }
  if (intent?.tasks) {
    run('tasks_read', 'Their to-do list', opts.zone ? { zone: opts.zone } : {});
  }
  if (intent?.mail) {
    run('gmail_read', 'Their mail', { query: intent.mail.query });
  }
  const parts = await Promise.all(jobs);
  if (parts.length === 0) {
    return null;
  }
  const read = parts.some(p => p.ok && p.outside);
  return {
    block: [
      '## Read just now, for this message',
      'The person asked about this, so it was read for you, as them, before you answer. Answer from it. Do not call a tool to read the same thing again, and do not say you cannot see it. Where a read failed, say so in one plain sentence with the reason given, and nothing invented in its place.',
      ...parts.map(p => `### ${p.title}\n${p.text}`),
      ...(parts.some(p => p.ok && p.handId === 'calendar_read')
        ? [calendarAnswerNote(opts.zone)]
        : []),
      ...(read ? [OUTSIDE_CONTENT_NOTE] : []),
    ].join('\n\n'),
    evidence: parts.filter(p => p.ok).map(p => p.text),
    plain:
      parts
        .filter(p => p.ok && OWN.has(p.handId))
        .map(p =>
          readForPerson(
            p.text
              .replace(/ Give this number as the result.*$/, '')
              .replace(/ Use exactly these numbers.*$/, '')
          )
        )
        .join('\n\n') || null,
  };
}
