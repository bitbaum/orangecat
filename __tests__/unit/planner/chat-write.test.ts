import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/planner/zone', () => ({
  plannerZone: async () => 'Europe/Zurich',
  FALLBACK_ZONE: 'Europe/Zurich',
}));
vi.mock('@/services/cat/permission-service', () => ({
  CatPermissionService: class {
    checkPermission = async () => ({ allowed: true });
  },
}));
const add = vi.fn();
vi.mock('@/services/planner/calendar', async orig => ({
  ...((await orig()) as object),
  addCalendarEntry: (...args: unknown[]) => add(...args),
}));

import { differs, writeCalendarFromChat } from '@/services/planner/chat-write';

/** Saturday 14 Nov 2026, afternoon in Zurich. */
const now = new Date('2026-11-14T14:00:00Z');
const supabase = {} as never;

describe('the Cat writing a calendar entry in code', () => {
  it('has a sentence for the person that does not need a model', async () => {
    add.mockResolvedValueOnce({
      success: true,
      data: {
        id: 'e1',
        title: 'dentist',
        starts_at: '2026-11-16T08:00:00.000Z',
        ends_at: '2026-11-16T09:00:00.000Z',
        location: null,
      },
    });
    const done = await writeCalendarFromChat(
      supabase,
      'u1',
      'put dentist on Monday at 9 in my calendar',
      null,
      now
    );
    expect(done?.reply).toBe('Added to your calendar: dentist, Monday, November 16 at 9:00 AM.');
    expect(done?.evidence).toContain(done?.reply);
  });

  it('says plainly when the write failed', async () => {
    add.mockResolvedValueOnce({ success: false, error: 'the calendar is full' });
    const done = await writeCalendarFromChat(
      supabase,
      'u1',
      'put dentist on Monday at 9 in my calendar',
      null,
      now
    );
    expect(done?.reply).toBe('I could not add that to your calendar: the calendar is full.');
  });

  it('does nothing for a message that is not such an ask', async () => {
    expect(await writeCalendarFromChat(supabase, 'u1', 'how are you', null, now)).toBeNull();
  });
});

import { calendarWriteIntent } from '@/services/planner/calendar-intent';
import { parseWhen } from '@/services/planner/calendar';
import { wallTimeToUtc } from '@/utils/timezone';

const G_MESSAGE =
  'Please add this event to my calendar: "Meet Agatha at Hiltl Dachterrasse", Friday 4 December 2026, 12:00-13:30 Zurich time, at Bahnhofstrasse 88, 8001 Zürich.';
const entry = calendarWriteIntent(G_MESSAGE, '2026-12-03')!;
const good = {
  id: 'x',
  title: 'Meet Agatha at Hiltl Dachterrasse',
  starts_at: '2026-12-04T11:00:00.000Z', // CET is UTC+1 in December
  ends_at: '2026-12-04T12:30:00.000Z',
  location: 'Bahnhofstrasse 88, 8001 Zürich',
};

describe('Added is only said for a stored row that matches the request', () => {
  it('accepts the exact row', () => {
    expect(differs(entry, good, 'Europe/Zurich')).toBeNull();
  });
  it('names a one-hour shift (the stored time was read as UTC)', () => {
    expect(
      differs(
        entry,
        { ...good, starts_at: '2026-12-04T12:00:00.000Z', ends_at: '2026-12-04T13:30:00.000Z' },
        'Europe/Zurich'
      )
    ).toBe('start, end');
  });
  it('names a 60-minute default end, a fragment title and a missing place', () => {
    expect(differs(entry, { ...good, ends_at: '2026-12-04T12:00:00.000Z' }, 'Europe/Zurich')).toBe(
      'end'
    );
    expect(differs(entry, { ...good, title: 'this event : "Meet Agatha' }, 'Europe/Zurich')).toBe(
      'title'
    );
    expect(differs(entry, { ...good, location: null }, 'Europe/Zurich')).toBe('location');
  });
});

describe('the free fallback model (live 2026-12-03)', () => {
  it('a model call with no zone is read in Zurich, not UTC, once the zone is given', () => {
    // What the model sent: wall times with no offset. In UTC they were an hour late in Zurich.
    expect(parseWhen('2026-12-04T12:00', 'Europe/Zurich')).toBe('2026-12-04T11:00:00.000Z');
    expect(parseWhen('2026-12-04T12:00', null)).toBe('2026-12-04T12:00:00.000Z');
  });
  it('is DST-correct: the same wall time in summer is UTC+2', () => {
    expect(wallTimeToUtc('2026-07-03T12:00', 'Europe/Zurich')).toBe('2026-07-03T10:00:00.000Z');
  });
  it("the free model's garbled sentence is not a title: the request is read from the user's words", () => {
    // The reply "this event : "Meet Agatha…, Friday 2026, -13:30 Zurich time…" came from reading
    // the sentence as one casual line; the full reading keeps the quoted title whole.
    expect(entry.title).not.toMatch(/event|2026|13:30/);
    expect(entry.place).toBe('Bahnhofstrasse 88, 8001 Zürich');
  });
});

describe("G's message end to end (live 2026-12-03)", () => {
  it('writes the whole request and confirms only a matching row', async () => {
    add.mockResolvedValueOnce({ success: true, data: good });
    const done = await writeCalendarFromChat(
      supabase,
      'u1',
      G_MESSAGE,
      null,
      new Date('2026-12-03T20:17:00Z')
    );
    expect(add).toHaveBeenLastCalledWith(
      supabase,
      'u1',
      {
        title: 'Meet Agatha at Hiltl Dachterrasse',
        start: '2026-12-04T12:00',
        end: '2026-12-04T13:30',
        zone: 'Europe/Zurich',
        location: 'Bahnhofstrasse 88, 8001 Zürich',
      },
      { madeBy: 'cat', zone: 'Europe/Zurich' }
    );
    expect(done?.reply).toMatch(/^Added to your calendar: Meet Agatha at Hiltl Dachterrasse, /);
    expect(done?.reply).toContain('12:00 PM–1:30 PM');
  });

  it('does not say Added when the stored row is the old fragment with an hour default', async () => {
    add.mockResolvedValueOnce({
      success: true,
      data: {
        ...good,
        title: 'this event : "Meet Agatha',
        ends_at: '2026-12-04T12:00:00.000Z',
        location: null,
      },
    });
    const done = await writeCalendarFromChat(
      supabase,
      'u1',
      G_MESSAGE,
      null,
      new Date('2026-12-03T20:17:00Z')
    );
    expect(done?.reply).not.toMatch(/^Added/);
    expect(done?.reply).toContain('title, end, location');
  });
});
