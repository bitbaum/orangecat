/**
 * Calendars a person keeps elsewhere, linked by their private iCal address.
 *
 * Every calendar service gives one: Google ("Secret address in iCal
 * format"), Apple (a shared iCloud calendar's public link), Outlook (a
 * published calendar's ICS link), Proton, Fastmail and the rest. It needs no
 * sign-in app on either side, which is why it is the first integration: it
 * works today, for every provider. It is read-only.
 *
 * The address grants read access to that calendar, so it is kept server-side
 * and never sent to a browser: the page sees a name, the provider and a hint.
 * Each file is fetched from public addresses only (pinned-get.ts), at most
 * 3 MB, and kept for a few minutes so a month view does not fetch it for
 * every redraw.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { PinnedGetRefused, pinnedGetText } from '@/lib/security/pinned-get';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import type { AgendaItem } from './calendar';
import { type CalendarRead, CalendarFileError, readCalendarFile } from './ics-read';

export const FEEDS_MAX = 10;
const FETCH_TIMEOUT_MS = 8_000;
const FILE_MAX_BYTES = 3 * 1024 * 1024;
const CACHE_MS = 5 * 60 * 1000;
const CACHE_ENTRIES = 200;

export type FeedProvider = 'google' | 'apple' | 'outlook' | 'other';

export interface LinkedCalendar {
  id: string;
  name: string;
  provider: FeedProvider;
  /** "calendar.google.com/…a1b2": enough to recognise it, not enough to read it. */
  hint: string;
  lastOkAt: string | null;
  lastError: string | null;
}

/** An address as people paste it, as one that can be fetched: webcal is https. Pure. */
export function normaliseFeedUrl(raw: string): string | null {
  const text = raw.trim().replace(/^webcals?:\/\//i, 'https://');
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Which service an address belongs to, from its host. Pure. */
export function feedProvider(url: string): FeedProvider {
  const host = new URL(url).hostname.toLowerCase();
  if (host === 'calendar.google.com' || host.endsWith('.google.com')) {
    return 'google';
  }
  const under = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (under('icloud.com')) {
    return 'apple';
  }
  if (under('outlook.com') || under('office365.com') || under('live.com') || under('office.com')) {
    return 'outlook';
  }
  return 'other';
}

/** "calendar.google.com/…a1b2": the host and the last four characters before the file ending. Pure. */
export function feedHint(url: string): string {
  const u = new URL(url);
  const tail = u.pathname
    .replace(/\/+$/, '')
    .replace(/(\/basic)?\.ics$/i, '')
    .slice(-4);
  return `${u.hostname}/…${tail}`;
}

/**
 * The calendar's own name, as the file gives it ("Work", "Family"):
 * X-WR-CALNAME, the property calendar services write for the calendar's
 * name. Folded lines are joined first (RFC 5545 §3.1). Pure.
 */
export function calendarNameIn(text: string): string | null {
  const head = text.slice(0, 20_000).replace(/\r?\n[ \t]/g, '');
  const match = head.match(/^X-WR-CALNAME(?:;[^:\r\n]*)?:(.*)$/im);
  const name = match?.[1]
    ?.replace(/\\([,;\\])/g, '$1')
    .replace(/\\n/gi, ' ')
    .trim();
  return name ? name.slice(0, 80) : null;
}

const DEFAULT_NAME: Record<FeedProvider, string> = {
  google: 'Google',
  apple: 'Apple',
  outlook: 'Outlook',
  other: 'Other calendar',
};

const cache = new Map<string, { at: number; text: string }>();
/** What a file gave for one span, so a redraw does not walk its repeating events again. */
const readCache = new Map<string, { at: number; read: CalendarRead }>();

/**
 * A file that could not be read is not tried again on every view: before
 * this, a file that timed out was fetched and parsed afresh by each page
 * view, and the workers piled up. Its reason is kept for this long.
 */
const FAILED_MS = 30 * 60 * 1000;
const failed = new Map<string, { at: number; reason: string }>();
/** One read per file and span at a time; a second view waits for the first. */
const inFlight = new Map<string, Promise<CalendarRead>>();

/** A file read for a span, from the cache when the same file was read for it lately. */
async function readFeed(url: string, from: Date, until: Date, name: string): Promise<CalendarRead> {
  const now = Date.now();
  const lastFailure = failed.get(url);
  if (lastFailure && now - lastFailure.at < FAILED_MS) {
    throw new CalendarFileError(lastFailure.reason);
  }
  const key = `${url}\n${from.toISOString()}\n${until.toISOString()}`;
  const hit = readCache.get(key);
  if (hit && now - hit.at < CACHE_MS) {
    return hit.read;
  }
  const pending = inFlight.get(key);
  if (pending) {
    return pending;
  }
  const reading = (async () => {
    try {
      const read = await readCalendarFile(await fetchFile(url, now), from, until, name);
      failed.delete(url);
      if (readCache.size >= CACHE_ENTRIES) {
        readCache.clear();
      }
      readCache.set(key, { at: now, read });
      return read;
    } catch (error) {
      const reason =
        error instanceof CalendarFileError ? error.message : 'It could not be read just now.';
      if (failed.size >= CACHE_ENTRIES) {
        failed.clear();
      }
      failed.set(url, { at: now, reason });
      throw error instanceof CalendarFileError ? error : new CalendarFileError(reason);
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, reading);
  return reading;
}

/** Bytes of calendar text kept in memory at most, across all files. */
const CACHED_BYTES_MAX = 24 * 1024 * 1024;

/** Drop expired files, then the oldest, until the cache fits. */
function trimFileCache(now: number, incoming: number): void {
  let bytes = incoming;
  for (const [url, entry] of cache) {
    if (now - entry.at >= CACHE_MS) {
      cache.delete(url);
    } else {
      bytes += entry.text.length;
    }
  }
  for (const [url, entry] of cache) {
    if (bytes <= CACHED_BYTES_MAX && cache.size < CACHE_ENTRIES) {
      break;
    }
    bytes -= entry.text.length;
    cache.delete(url);
  }
}

/** The file behind an address, from the cache when fresh. Throws a sentence for the person. */
async function fetchFile(url: string, now: number = Date.now()): Promise<string> {
  const hit = cache.get(url);
  if (hit && now - hit.at < CACHE_MS) {
    return hit.text;
  }
  let answer;
  try {
    answer = await pinnedGetText(url, {
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: FILE_MAX_BYTES,
      accept: 'text/calendar, */*',
    });
  } catch (error) {
    throw new CalendarFileError(
      error instanceof PinnedGetRefused
        ? `That address cannot be read: ${error.message}.`
        : 'That address did not answer. Check it and try again.'
    );
  }
  if (answer.status === 401 || answer.status === 403 || answer.status === 404) {
    throw new CalendarFileError(
      'That calendar is private or the link has changed. Copy its secret or public iCal link again.'
    );
  }
  if (answer.status < 200 || answer.status >= 300) {
    throw new CalendarFileError(`That address answered with an error (${answer.status}).`);
  }
  if (!/BEGIN:VCALENDAR/i.test(answer.text.slice(0, 2000))) {
    throw new CalendarFileError(
      'That address is a web page, not a calendar file. Use the iCal (.ics) link the calendar gives you.'
    );
  }
  trimFileCache(now, answer.text.length);
  cache.set(url, { at: now, text: answer.text });
  return answer.text;
}

interface FeedRow {
  id: string;
  name: string;
  url: string;
  provider: string;
  last_ok_at: string | null;
  last_error: string | null;
}

const toLinked = (r: FeedRow): LinkedCalendar => ({
  id: r.id,
  name: r.name,
  provider: (['google', 'apple', 'outlook'].includes(r.provider)
    ? r.provider
    : 'other') as FeedProvider,
  hint: feedHint(r.url),
  lastOkAt: r.last_ok_at,
  lastError: r.last_error,
});

async function feedRows(supabase: AnySupabaseClient, userId: string): Promise<FeedRow[]> {
  const { data } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_FEEDS)
    .select('id, name, url, provider, last_ok_at, last_error')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(FEEDS_MAX);
  return (data ?? []) as unknown as FeedRow[];
}

/** The person's linked calendars, without their addresses. */
export async function listLinkedCalendars(
  supabase: AnySupabaseClient,
  userId: string
): Promise<LinkedCalendar[]> {
  return (await feedRows(supabase, userId)).map(toLinked);
}

/**
 * Link a calendar: the address is fetched and read once first, so a wrong
 * link is refused with the reason instead of being kept and failing quietly.
 */
/**
 * Reading linked calendars is on. It was paused on 14 Nov 2026 after the app
 * stalled at the box's memory ceiling. Two causes were found and fixed:
 * reads now run one at a time with failures remembered (#1773), and the
 * app's V8 heap is capped below its cgroup limit (#1784), which was what
 * froze it even while reads were paused. Measured on 15 Nov with a 2.5 MB
 * file of 4,000 weekly series, eight concurrent reads for twelve rounds
 * under --max-old-space-size=512: every read complete, memory level at
 * 140 MB from round six on.
 *
 * CALENDAR_LINKED_READS=off in the app's environment pauses them again
 * without a deploy.
 */
export const LINKED_READS_PAUSED = process.env.CALENDAR_LINKED_READS === 'off';
const PAUSED_NOTE =
  'Calendars linked from Google, Apple or Outlook are paused for a short while as we fix a problem. Your own entries are all here.';

export async function linkCalendar(
  supabase: AnySupabaseClient,
  userId: string,
  input: { url: string; name?: string | null },
  now: Date = new Date()
): Promise<{ ok: true; calendar: LinkedCalendar; events: number } | { ok: false; error: string }> {
  if (LINKED_READS_PAUSED) {
    return {
      ok: false,
      error: 'Linking calendars is paused for a short while as we fix a problem. Try again later.',
    };
  }
  const url = normaliseFeedUrl(input.url);
  if (!url) {
    return {
      ok: false,
      error: 'That is not a web address. Paste the iCal link the calendar gives you.',
    };
  }
  if ((await feedRows(supabase, userId)).length >= FEEDS_MAX) {
    return { ok: false, error: `You can link up to ${FEEDS_MAX} calendars.` };
  }
  const provider = feedProvider(url);
  let name = (input.name?.trim() || DEFAULT_NAME[provider]).slice(0, 80);
  let events = 0;
  try {
    const text = await fetchFile(url, now.getTime());
    if (!input.name?.trim()) {
      name = calendarNameIn(text) ?? name;
    }
    events = (await readCalendarFile(text, now, new Date(now.getTime() + 31 * 86_400_000), name))
      .items.length;
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof CalendarFileError ? error.message : 'That calendar could not be read.',
    };
  }
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_FEEDS)
    .insert({ user_id: userId, name, url, provider, last_ok_at: now.toISOString() })
    .select('id, name, url, provider, last_ok_at, last_error')
    .single();
  if (error) {
    return {
      ok: false,
      error: /duplicate|unique/i.test(error.message)
        ? 'That calendar is already linked.'
        : 'That calendar could not be saved just now.',
    };
  }
  return { ok: true, calendar: toLinked(data as unknown as FeedRow), events };
}

export async function unlinkCalendar(
  supabase: AnySupabaseClient,
  userId: string,
  id: string
): Promise<boolean> {
  const { data, error } = await fromTable(supabase, DATABASE_TABLES.CALENDAR_FEEDS)
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('id');
  return !error && Array.isArray(data) && data.length > 0;
}

/**
 * A calendar linked before its own name was read is called "Google" or
 * "Apple": once its file is at hand, it takes the name the file gives.
 * Never throws.
 */
async function nameFromFile(supabase: AnySupabaseClient, row: FeedRow): Promise<void> {
  const text = cache.get(row.url)?.text;
  const own = text ? calendarNameIn(text) : null;
  if (!own || own === row.name || !Object.values(DEFAULT_NAME).includes(row.name)) {
    return;
  }
  await fromTable(supabase, DATABASE_TABLES.CALENDAR_FEEDS)
    .update({ name: own })
    .eq('id', row.id)
    .then(
      () => undefined,
      () => undefined
    );
}

/**
 * Every linked calendar's events in the span. A calendar that cannot be read
 * is left out and named in `notes`, and its row keeps the reason. Never throws.
 */
export async function readLinkedCalendars(
  supabase: AnySupabaseClient,
  userId: string,
  from: Date,
  until: Date
): Promise<{ items: AgendaItem[]; notes: string[] }> {
  let rows: FeedRow[];
  try {
    rows = await feedRows(supabase, userId);
  } catch {
    return { items: [], notes: [] };
  }
  if (LINKED_READS_PAUSED) {
    return { items: [], notes: rows.length > 0 ? [PAUSED_NOTE] : [] };
  }
  const results = await Promise.all(
    rows.map(async row => {
      try {
        const { items, complete } = await readFeed(row.url, from, until, row.name);
        await nameFromFile(supabase, row);
        if (row.last_error) {
          await fromTable(supabase, DATABASE_TABLES.CALENDAR_FEEDS)
            .update({ last_error: null, last_ok_at: new Date().toISOString() })
            .eq('id', row.id);
        }
        return {
          items: items.map(i => ({ ...i, provider: toLinked(row).provider })),
          note: complete
            ? null
            : `Your ${row.name} calendar is too large to read in full here; some repeating events may be missing.`,
        };
      } catch (error) {
        const reason =
          error instanceof CalendarFileError ? error.message : 'It could not be read just now.';
        logger.warn('linked calendar not read', { id: row.id, reason }, 'PlannerFeeds');
        await fromTable(supabase, DATABASE_TABLES.CALENDAR_FEEDS)
          .update({ last_error: reason.slice(0, 300) })
          .eq('id', row.id)
          .then(
            () => undefined,
            () => undefined
          );
        return { items: [], note: `Your ${row.name} calendar could not be read: ${reason}` };
      }
    })
  );
  return {
    items: results.flatMap(r => r.items),
    notes: results.flatMap(r => (r.note ? [r.note] : [])),
  };
}
