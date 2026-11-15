import { describe, expect, it } from 'vitest';
import { calendarRowsAhead } from '@/app/(authenticated)/dashboard/tasks/components/TodayInCalendar';
import { prepPrompt, readPrepAnswer, shiftDay, PREP_MAX } from '@/services/planner/prepare';
import type { CalendarPage, CalendarPageRow } from '@/services/planner/calendar-page';

const row = (title: string, source: CalendarPageRow['source'] = 'calendar'): CalendarPageRow => ({
  source,
  title,
  time: 'All day',
  location: null,
  startMinute: null,
  endMinute: null,
});

describe('to-dos that prepare for a calendar entry', () => {
  it('dates each one before the entry, never before today', () => {
    const raw = JSON.stringify({
      todos: [
        { title: 'Rehearse the talk', daysBefore: 2 },
        { title: 'Charge the laptop', daysBefore: 0 },
        { title: 'Book the train', daysBefore: 30 },
      ],
    });
    expect(readPrepAnswer(raw, '2026-11-20', '2026-11-15')).toEqual([
      { title: 'Rehearse the talk', day: '2026-11-18' },
      { title: 'Charge the laptop', day: '2026-11-20' },
      { title: 'Book the train', day: '2026-11-15' },
    ]);
  });

  it('drops what is malformed or repeated, and keeps a handful at most', () => {
    const raw = `Sure! \`\`\`json
{"todos":[{"title":"  Print   handouts "},{"title":"print handouts"},{"title":""},7,
{"title":"A"},{"title":"B"},{"title":"C"},{"title":"D"}]}
\`\`\``;
    const todos = readPrepAnswer(raw, '2026-11-20', '2026-11-15');
    expect(todos[0]).toEqual({ title: 'Print handouts', day: '2026-11-19' });
    expect(todos).toHaveLength(PREP_MAX);
    expect(readPrepAnswer('not json', '2026-11-20', '2026-11-15')).toEqual([]);
    expect(readPrepAnswer('{"todos":[]}', '2026-11-20', '2026-11-15')).toEqual([]);
  });

  it('tells the model the day, the time and the place', () => {
    const text = prepPrompt(
      { title: 'Hackathon', day: '2026-11-21', time: '09:00', location: 'Zurich' },
      '2026-11-15'
    );
    expect(text).toContain('Today is 2026-11-15.');
    expect(text).toContain('"Hackathon" on 2026-11-21, 09:00');
    expect(text).toContain('Where: Zurich.');
  });

  it('moves a day across a month end', () => {
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30');
    expect(shiftDay('2026-11-30', 14)).toBe('2026-12-14');
  });
});

describe('what is coming up in the calendar', () => {
  it('is the next entries after today, soonest first, without tasks', () => {
    const page: CalendarPage = {
      today: '2026-11-15',
      days: 14,
      zone: null,
      googleNote: null,
      byDay: [
        { day: '2026-11-21', rows: [row('Hackathon')] },
        { day: '2026-11-15', rows: [row('Today thing')] },
        { day: '2026-11-17', rows: [row('Pay rent', 'task'), row('Presentation')] },
      ],
    };
    expect(calendarRowsAhead(page).map(r => [r.day, r.title])).toEqual([
      ['2026-11-17', 'Presentation'],
      ['2026-11-21', 'Hackathon'],
    ]);
  });
});
