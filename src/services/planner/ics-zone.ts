/**
 * A time zone as a calendar file spells it (VTIMEZONE, RFC 5545 3.6.5).
 *
 * Something at nine every Monday stays at nine when the clocks change, so a
 * repeating entry is written on its own clock, and the standard asks for that
 * clock to be described in the same file. Pure.
 */
import { instantToWallTime, zoneOffsetMinutes } from '@/utils/timezone';

const WEEK_MS = 7 * 86_400_000;
/** Clock changes written ahead of today; a subscriber fetches again long before they run out. */
const YEARS_AHEAD = 5;

/** 2026-11-16T09:00 → 20261116T090000 */
export const wallStamp = (wall: string) => `${wall.replace(/[-:]/g, '').slice(0, 13)}00`;

/** 60 → +0100 */
function offsetText(minutes: number): string {
  const abs = Math.abs(minutes);
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${minutes < 0 ? '-' : '+'}${two(abs / 60)}${two(abs % 60)}`;
}

interface Change {
  /** The new clock starts here, read on the old one. */
  wall: string;
  before: number;
  after: number;
}

/** Every change of the clock in the zone between two instants, the first one being its start. */
function changesOf(zone: string, from: number, until: number): Change[] {
  const offset = (ms: number) => zoneOffsetMinutes(new Date(ms), zone);
  const first = offset(from);
  const out: Change[] = [
    { wall: instantToWallTime(new Date(from).toISOString(), zone), before: first, after: first },
  ];
  for (let at = from; at < until; at += WEEK_MS) {
    const before = offset(at);
    const after = offset(at + WEEK_MS);
    if (before === after) {
      continue;
    }
    let [low, high] = [at, at + WEEK_MS];
    while (high - low > 60_000) {
      const middle = Math.floor((low + high) / 120_000) * 60_000;
      if (offset(middle) === before) {
        low = middle;
      } else {
        high = middle;
      }
    }
    const wall = new Date(high + before * 60_000).toISOString().slice(0, 16);
    out.push({ wall, before, after });
  }
  return out;
}

/** The lines that describe the zone from a year on. */
export function zoneLines(zone: string, fromYear: number, now: Date): string[] {
  const from = Date.UTC(fromYear, 0, 1);
  const changes = changesOf(zone, from, Date.UTC(now.getUTCFullYear() + YEARS_AHEAD, 11, 31));
  const standard = Math.min(...changes.map(c => c.after));
  return [
    'BEGIN:VTIMEZONE',
    `TZID:${zone}`,
    ...changes.flatMap(c => {
      const kind = c.after > standard ? 'DAYLIGHT' : 'STANDARD';
      return [
        `BEGIN:${kind}`,
        `DTSTART:${wallStamp(c.wall)}`,
        `TZOFFSETFROM:${offsetText(c.before)}`,
        `TZOFFSETTO:${offsetText(c.after)}`,
        `END:${kind}`,
      ];
    }),
    'END:VTIMEZONE',
  ];
}
