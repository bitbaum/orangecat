import { describe, expect, it } from 'vitest';
import { suggestTimes } from '@/services/planner/when-to-do';
import type { AgendaItem } from '@/services/planner/calendar';

const zone = 'Europe/Zurich';
/** Saturday 14 Nov 2026, 10:00 in Zurich. */
const now = new Date('2026-11-14T09:00:00Z');
const entry = (start: string, end: string): AgendaItem => ({
  source: 'calendar',
  title: 'x',
  start,
  end,
  allDay: false,
});

describe('when a to-do fits (the owner, 2026-11-15)', () => {
  it('offers the first free hour of each of the next days', () => {
    const s = suggestTimes({ items: [], now, zone });
    expect(s.map(x => x.start)).toEqual([
      '2026-11-14T10:30',
      '2026-11-15T08:00',
      '2026-11-16T08:00',
    ]);
    expect(s[0].label).toMatch(/^Today 10:30 AM$/);
    expect(s[1].label).toMatch(/^Tomorrow 8:00 AM$/);
  });

  it('steps around what is already in the calendar', () => {
    const s = suggestTimes({
      items: [
        // Tomorrow 08:00-10:00 Zurich is taken.
        entry('2026-11-15T07:00:00.000Z', '2026-11-15T09:00:00.000Z'),
        // A to-do is not busy time.
        { source: 'task', title: 'call', start: '2026-11-16T07:00:00.000Z', allDay: false },
      ],
      now,
      zone,
    });
    expect(s.map(x => x.start)).toEqual([
      '2026-11-14T10:30',
      '2026-11-15T10:00',
      '2026-11-16T08:00',
    ]);
  });

  it('spreads the choice over the deadline day when that is today', () => {
    const s = suggestTimes({ items: [], now, zone, deadlineDay: '2026-11-14' });
    expect(s.map(x => x.start)).toEqual([
      '2026-11-14T10:30',
      '2026-11-14T13:30',
      '2026-11-14T16:30',
    ]);
  });

  it('offers nothing after the deadline', () => {
    const s = suggestTimes({ items: [], now, zone, deadlineDay: '2026-11-15' });
    expect(s.every(x => x.start <= '2026-11-15T23:59')).toBe(true);
    expect(s).toHaveLength(2);
  });
});
