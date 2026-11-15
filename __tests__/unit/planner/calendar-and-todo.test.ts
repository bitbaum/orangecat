import { describe, expect, it } from 'vitest';
import { askCatHref, planHref } from '@/components/planner/task-actions';
import { todoCounts, todoWords } from '@/components/planner/calendar/TodoLine';
import { calendarRowsToday } from '@/app/(authenticated)/dashboard/tasks/components/TodayInCalendar';
import { NEXT_STEPS_COPY } from '@/app/(authenticated)/dashboard/tasks/components/TaskNextSteps';
import { agendaForPage } from '@/services/planner/calendar-page';
import type { Agenda } from '@/services/planner/calendar';

const agenda: Agenda = {
  days: 1,
  googleNote: null,
  items: [
    {
      source: 'task',
      id: 't1',
      title: 'Tax form',
      start: '2026-11-16T22:59:00.000Z',
      allDay: false,
    },
    {
      source: 'reminder',
      id: 't2',
      title: 'Call Ana',
      start: '2026-11-16T14:00:00.000Z',
      allDay: false,
    },
    {
      source: 'calendar',
      id: 'e1',
      title: 'Dentist',
      start: '2026-11-16T08:00:00.000Z',
      end: '2026-11-16T08:30:00.000Z',
      allDay: false,
    },
  ],
};
const page = agendaForPage(agenda, 'Europe/Zurich', new Date('2026-11-16T06:00:00Z'));

describe('the calendar and the to-do list are one planner', () => {
  it('a task shown in the calendar can be ticked off or moved there: its row carries its id', () => {
    const rows = page.byDay.flatMap(d => d.rows);
    expect(rows.map(r => [r.title, r.taskId, r.entryId])).toEqual([
      ['Tax form', 't1', undefined],
      ['Call Ana', 't2', undefined],
      ['Dentist', undefined, 'e1'],
    ]);
  });

  it('the calendar says what waits on the list', () => {
    const counts = todoCounts({
      today: '2026-11-16',
      tasks: [
        { id: 'a', title: 'a', dueDay: '2026-11-10', isReminder: false, priority: 'normal' },
        { id: 'b', title: 'b', dueDay: '2026-11-16', isReminder: false, priority: 'normal' },
        { id: 'c', title: 'c', dueDay: null, isReminder: false, priority: 'normal' },
        { id: 'd', title: 'd', dueDay: '2026-11-20', isReminder: false, priority: 'normal' },
      ],
    });
    expect(counts).toEqual({ late: 1, today: 1 });
    expect(todoWords(counts)).toBe('1 late · 1 due today');
    expect(todoWords({ late: 0, today: 0 })).toBe('nothing due');
  });

  it('the list shows what the day already holds, in time order, without its own tasks', () => {
    expect(calendarRowsToday(page).map(r => r.title)).toEqual(['Dentist']);
  });

  it('a task leads to the calendar with its own words, and to the Cat and Loki as a sentence', () => {
    expect(planHref('Fix the checkout bug', '2026-11-18')).toBe(
      '/dashboard/calendar?plan=Fix+the+checkout+bug&day=2026-11-18'
    );
    expect(planHref('Fix it', null)).toBe('/dashboard/calendar?plan=Fix+it');
    const loki = askCatHref(NEXT_STEPS_COPY.lokiWords('Fix "it" & ship'));
    expect(loki.startsWith('/dashboard/cat?')).toBe(true);
    expect(new URL(loki, 'https://x').searchParams.values().next().value).toBe(
      'Send this task to Loki: "Fix "it" & ship"'
    );
  });
});
