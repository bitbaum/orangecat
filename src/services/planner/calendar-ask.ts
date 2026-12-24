/**
 * A calendar request said in full: a quoted title, a day with its year, a
 * time range (start AND end), a named time zone and "at <place>".
 *
 *   Please add this event to my calendar: "Meet Agatha at Hiltl Dachterrasse",
 *   Friday 4 December 2026, 12:00-13:30 Zurich time, at Bahnhofstrasse 88, 8001 Zürich.
 *
 * quick-add.ts reads one casual line and leaves what it does not know in the
 * title; that is right for "dentist Monday 9" and wrong here, where every part
 * is named. This reads only what it can read whole, and returns null when a
 * part is missing or contradicts another (a Friday that is not the 4th), so
 * the model asks instead of code guessing.
 *
 * Pure. English and German.
 */

import { isISODate, weekday, type ISODate, type WallTime } from '@bitbaum/whenkit';
import { isValidTimeZone } from '@/utils/timezone';
import type { QuickAdd } from './quick-add';

export interface CalendarAsk extends QuickAdd {
  /** The end as a wall time on the same day. */
  endTime: WallTime | null;
  /** A zone the sentence names ("Zurich time", "Europe/Zurich"), else null. */
  zone: string | null;
}

const QUOTED = /["“„«]([^"”“«»]{2,200})["”“»]/u;

export const MONTH_NAMES =
  'jan(?:uary|uar)?|feb(?:ruary|ruar)?|mar(?:ch)?|m[aä]rz|apr(?:il)?|may|mai|jun[ei]?|jul[iy]?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dez(?:ember)?';
const MONTH_NUMBER: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  mär: 3,
  mae: 3,
  apr: 4,
  may: 5,
  mai: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  okt: 10,
  nov: 11,
  dec: 12,
  dez: 12,
};
const WEEKDAY_NUMBER: ReadonlyArray<readonly [RegExp, number]> = [
  [/^(?:sun|sonn)/i, 0],
  [/^(?:mon|mon)/i, 1],
  [/^(?:tue|die)/i, 2],
  [/^(?:wed|mit)/i, 3],
  [/^(?:thu|don)/i, 4],
  [/^(?:fri|fre)/i, 5],
  [/^(?:sat|sam)/i, 6],
];
export const WEEKDAY_WORD =
  '(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag';

const pad = (n: number) => String(n).padStart(2, '0');

function monthOf(name: string): number | null {
  return MONTH_NUMBER[name.slice(0, 3).toLowerCase()] ?? null;
}

/** "4 December 2026", "4. Dezember 2026", "December 4th, 2026", "2026-12-04". */
export function explicitDay(text: string): { day: ISODate; rest: string } | null {
  const forms: Array<[RegExp, (m: RegExpExecArray) => [number, number, number]]> = [
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, m => [+m[1], +m[2], +m[3]]],
    [
      new RegExp(
        `\\b(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s+(${MONTH_NAMES})\\b\\.?,?\\s+(\\d{4})\\b`,
        'i'
      ),
      m => [+m[3], monthOf(m[2]) ?? 0, +m[1]],
    ],
    [
      new RegExp(`\\b(${MONTH_NAMES})\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i'),
      m => [+m[3], monthOf(m[1]) ?? 0, +m[2]],
    ],
    [/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/, m => [+m[3], +m[2], +m[1]]],
  ];
  for (const [re, read] of forms) {
    const m = re.exec(text);
    if (!m) {
      continue;
    }
    const [y, mo, d] = read(m);
    const iso = `${y}-${pad(mo)}-${pad(d)}`;
    if (mo >= 1 && mo <= 12 && isISODate(iso)) {
      return { day: iso, rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}` };
    }
  }
  return null;
}

/** "12:00-13:30", "12:00 to 1:30pm", "von 12 bis 13:30 Uhr", "9am-10am". */
function timeRange(text: string): { start: WallTime; end: WallTime; rest: string } | null {
  const re =
    /\b(?:from |von )?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|—|to|until|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|uhr)?(?:\s*uhr)?\b/i;
  const m = re.exec(text);
  if (!m) {
    return null;
  }
  // "4-5" alone is not a time: one side must carry a minute or am/pm.
  if (!m[2] && !m[5] && !m[3] && !(m[6] && /^[ap]m$/i.test(m[6]))) {
    return null;
  }
  const hour = (h: string, half: string | undefined) => {
    let n = Number(h);
    const p = (half ?? '').toLowerCase();
    if (p === 'pm' && n < 12) {
      n += 12;
    }
    if (p === 'am' && n === 12) {
      n = 0;
    }
    return n;
  };
  const endHalf = m[6] && /^[ap]m$/i.test(m[6]) ? m[6] : undefined;
  // "9-10am" is 9am to 10am.
  const startHalf = m[3] ?? (endHalf && Number(m[1]) <= Number(m[4]) ? endHalf : undefined);
  const [sh, sm, eh, em] = [
    hour(m[1], startHalf),
    Number(m[2] ?? 0),
    hour(m[4], endHalf),
    Number(m[5] ?? 0),
  ];
  if (sh > 23 || eh > 23 || sm > 59 || em > 59) {
    return null;
  }
  return {
    start: `${pad(sh)}:${pad(sm)}`,
    end: `${pad(eh)}:${pad(em)}`,
    rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`,
  };
}

/** "Zurich time", "Zürich Zeit", "CET", "Europe/Zurich". Null when none is named. */
function namedZone(text: string): { zone: string; rest: string } | null {
  const iana = /\b([A-Z][a-z]+\/[A-Z][A-Za-z_]+)\b/.exec(text);
  if (iana && isValidTimeZone(iana[1])) {
    return { zone: iana[1], rest: text.replace(iana[0], ' ') };
  }
  const swiss =
    /\b(?:z[uü]rich|swiss|bern|geneva|basel)\s+(?:local\s+)?(?:time|zeit)\b|\b(?:CEST|CET|MESZ|MEZ)\b/i.exec(
      text
    );
  return swiss ? { zone: 'Europe/Zurich', rest: text.replace(swiss[0], ' ') } : null;
}

/**
 * Read a request that quotes its title and gives a full date and a time
 * range. Null when it does not (the caller then reads it as a casual line);
 * 'conflict' when its parts contradict each other, which is for the model to ask about.
 */
export function parseCalendarAsk(message: string): CalendarAsk | 'conflict' | null {
  const quoted = QUOTED.exec(message);
  if (!quoted) {
    return null;
  }
  const title = quoted[1].trim();
  let rest = `${message.slice(0, quoted.index)} ${message.slice(quoted.index + quoted[0].length)}`;
  const day = explicitDay(rest);
  if (!day) {
    return null;
  }
  rest = day.rest;
  const range = timeRange(rest);
  if (!range) {
    return null;
  }
  rest = range.rest;
  const zone = namedZone(rest);
  rest = zone?.rest ?? rest;
  // A weekday that is not the date's weekday means one of them is wrong.
  const named = new RegExp(`(?<![\\p{L}])(${WEEKDAY_WORD})(?![\\p{L}])`, 'iu').exec(rest);
  if (named) {
    const target = WEEKDAY_NUMBER.find(([re]) => re.test(named[1]))?.[1];
    if (target !== undefined && target !== weekday(day.day)) {
      return 'conflict';
    }
    rest = rest.replace(named[0], ' ');
  }
  if (range.end <= range.start) {
    return 'conflict';
  }
  const place = /(?:^|[\s,;:])(?:at|in|@|bei|im)\s+([^\n]+?)\s*[.!?]*\s*$/iu.exec(
    rest.replace(/\s+/g, ' ').trim()
  );
  const location = place ? place[1].replace(/^[,;:\s]+|[,;:\s]+$/g, '').slice(0, 300) : '';
  const minutes =
    (Number(range.end.slice(0, 2)) - Number(range.start.slice(0, 2))) * 60 +
    (Number(range.end.slice(3)) - Number(range.start.slice(3)));
  return {
    title,
    day: day.day,
    time: range.start,
    endTime: range.end,
    minutes,
    place: location || null,
    links: [],
    zone: zone?.zone ?? null,
  };
}
