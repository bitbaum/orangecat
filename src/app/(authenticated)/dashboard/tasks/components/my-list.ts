/**
 * The to-do list's words, and which part of the list a task sits in: what
 * is late is on top, then today, then coming up, then what has no date.
 * Pure; the list itself is MyListView.tsx.
 */

import type { ListTask } from '@/services/planner/tasks';

export const COPY = {
  title: 'To-do',
  description: 'What you mean to do. Your Cat and your bots read this, and add to it when you ask.',
  quick: {
    label: 'Add a task',
    placeholder: 'Call the landlord tomorrow',
    when: 'Due',
    time: 'Time',
    allDay: 'All day',
    length: 'How long',
    add: 'Add task',
    adding: 'Adding…',
    otherDate: 'Another date…',
    links: 'Links on this',
  },
  sections: { late: 'Late', today: 'Today', soon: 'Coming up', someday: 'No date' },
  done: (title: string) => `Tick off ${title}`,
  move: (title: string) => `Change the day of ${title}, or act on it`,
  noDate: 'No date',
  reminder: 'Reminder',
  emptyTitle: 'Nothing to do',
  empty: 'Say or type a task in one line. "Call the landlord tomorrow" sets the day for you.',
  failed: 'Your list could not be loaded. Try again in a moment.',
  notAdded: 'That could not be added. Try again.',
  notChanged: 'That could not be changed. Try again.',
  handed: (title: string, bot: string) => `${title} is with ${bot}.`,
  calendar: 'Calendar',
  all: 'All tasks, filters and analytics',
} as const;

export type SectionKey = keyof typeof COPY.sections;

/** Which part of the list a task sits in. Pure. */
export function sectionOf(task: Pick<ListTask, 'dueDay'>, today: string): SectionKey {
  if (!task.dueDay) {
    return 'someday';
  }
  return task.dueDay < today ? 'late' : task.dueDay === today ? 'today' : 'soon';
}

export const ORDER: SectionKey[] = ['late', 'today', 'soon', 'someday'];
