/**
 * How /changelog reads: each line's lead sentence as its headline, the last
 * month open and older days folded per month. The record (CHANGELOG.md, via
 * the fleet map) is unchanged; this only shapes it for a reader, so the phone
 * page is a few screens and not fifty.
 */
import { APP_LOCALE } from '@/utils/locale';

/** Days, counted back from the newest entry, that stay open. */
export const CHANGELOG_OPEN_DAYS = 30;

/**
 * Every entry is written "**Lead sentence.** The rest." and the map drops the
 * bold, so the lead is the first sentence. A line with one sentence is all
 * lead.
 */
export function splitLead(text: string): { lead: string; rest: string } {
  const match = /^(.+?[.!?])\s+(\S[\s\S]*)$/.exec(text.trim());
  if (!match) {
    return { lead: text.trim(), rest: '' };
  }
  return { lead: match[1], rest: match[2] };
}

/**
 * Status lines an agent run wrote ("e2e ok — no changes (mwdwf70c)", "picked
 * up the QA findings", "Opened PR #1664 …", "fix committed on fix/x
 * (a1efa319)") reach the map beside real entries. They are housekeeping, not
 * news for a reader. CHANGELOG.md's own entries are reader-side sentences
 * that open with a capital and never cite a branch, a commit or a PR by
 * number — the test runs every one of them through this rule.
 */
const HOUSEKEEPING: RegExp[] = [
  /^e2e ok\b/i,
  // A sentence for a reader starts with a capital; a run's status line does not.
  /^[a-z]/,
  /^(Opened )?PR\b[^.]*?(#\d+|https?:\/\/|\bopened\b)/,
  /\b(committed|pushed) on [\w/.-]+/,
  /\bauto-merge on\b/,
  // A commit hash in brackets: "(a1efa319)".
  /\([0-9a-f]{7,40}\)/,
];

export function isHousekeeping(line: string): boolean {
  const text = line.trim();
  return text.length === 0 || HOUSEKEEPING.some(rule => rule.test(text));
}

/** The days with their housekeeping lines taken out; a day left empty goes too. */
export function forReaders<T extends { lines: Array<{ text: string }> }>(days: T[]): T[] {
  return days
    .map(day => ({ ...day, lines: day.lines.filter(line => !isHousekeeping(line.text)) }))
    .filter(day => day.lines.length > 0);
}

export interface ChangelogMonth<T> {
  key: string;
  label: string;
  days: T[];
  lineCount: number;
}

/** Splits newest-first days into the open window and older months, newest first. */
export function groupChangelog<T extends { date: string; lines: unknown[] }>(
  days: T[],
  openDays: number = CHANGELOG_OPEN_DAYS
): { recent: T[]; months: ChangelogMonth<T>[] } {
  if (days.length === 0) {
    return { recent: [], months: [] };
  }
  const newest = Date.parse(`${days[0].date.slice(0, 10)}T00:00:00Z`);
  const cutoff = newest - openDays * 24 * 60 * 60 * 1000;
  const recent: T[] = [];
  const months: ChangelogMonth<T>[] = [];
  const monthName = new Intl.DateTimeFormat(APP_LOCALE, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  for (const day of days) {
    const at = Date.parse(`${day.date.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(at) || at > cutoff) {
      recent.push(day);
      continue;
    }
    const key = day.date.slice(0, 7);
    let month = months[months.length - 1];
    if (!month || month.key !== key) {
      month = { key, label: monthName.format(at), days: [], lineCount: 0 };
      months.push(month);
    }
    month.days.push(day);
    month.lineCount += day.lines.length;
  }
  return { recent, months };
}

/** Headlines a product's page shows for one day of its changelog. */
export const SHIPPED_HEADLINES_PER_DAY = 3;

/**
 * One day of a changelog as the map hands it over ("done": one entry a line)
 * cut down to what a profile shows: the lead sentence of the first few
 * entries, and how many more there were. The page used to print the whole
 * day, thousands of characters, and hide all but three lines with CSS, so a
 * screen reader and a search engine still got all of it.
 */
export function shippedHeadlines(
  done: string,
  max: number = SHIPPED_HEADLINES_PER_DAY
): { headlines: string[]; more: number } {
  const entries = done
    .split('\n')
    .map(line => line.trim())
    .filter(line => !isHousekeeping(line));
  return {
    headlines: entries.slice(0, max).map(entry => splitLead(entry).lead),
    more: Math.max(0, entries.length - max),
  };
}
