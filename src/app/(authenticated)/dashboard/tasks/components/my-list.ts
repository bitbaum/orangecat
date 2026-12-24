/**
 * The to-do list's words, and which part of the list a task sits in: what
 * is late is on top, then today, then coming up, then what has no date.
 * Pure; the list itself is MyListView.tsx.
 */

import { formatTime } from '@bitbaum/whenkit';
import type { ListTask } from '@/services/planner/tasks';
import { APP_LOCALE } from '@/utils/locale';

export const COPY = {
  title: 'To-do',
  description: 'What you mean to do. Your Cat and your bots read this, and add to it when you ask.',
  quick: {
    label: 'Add a to-do',
    placeholder: 'Call the landlord tomorrow',
    when: 'Due',
    time: 'Time',
    allDay: 'All day',
    length: 'How long',
    add: 'Add to-do',
    adding: 'Adding…',
    otherDate: 'Another date…',
    links: 'Links on this',
  },
  sections: { late: 'Late', today: 'Today', soon: 'Coming up', someday: 'No date' },
  done: (title: string) => `Tick off ${title}`,
  open: (title: string) => `Open ${title}`,
  choose: (title: string) => `Choose ${title}`,
  move: (title: string) => `Change the day of ${title}`,
  noDate: 'No date',
  reminder: 'Reminder',
  emptyTitle: 'Nothing to do',
  empty: 'Say or type a task in one line. "Call the landlord tomorrow" sets the day for you.',
  loading: 'Loading your list',
  failed: 'Your list could not be loaded.',
  notAdded: 'That could not be added. Try again.',
  more: (n: number) => `And ${n} more`,
  several: 'Hand several to a bot',
  /** The same button beside another: it has to fit on one line of a phone. */
  severalShort: 'Hand several',
  chooseFirst: 'Tap the to-dos you want to hand over.',
  handThese: (n: number) => (n === 1 ? 'Hand this one to a bot' : `Hand these ${n} to a bot`),
  handedSeveral: (n: number, bot: string) =>
    n === 1 ? `${bot} has it.` : `${bot} has ${n} to-dos and takes them one after another.`,
  notHanded: (n: number, why: string) =>
    n === 1 ? `One was not handed over. ${why}` : `${n} were not handed over. ${why}`,
  cancel: 'Not now',
  doneTitle: 'Done',
  nothingDone: 'Nothing is ticked off yet.',
  reopen: (title: string) => `Put ${title} back on your list`,
  reopened: (title: string) => `${title} is back on your list.`,
} as const;

export type SectionKey = keyof typeof COPY.sections;

/** Which part of the list a task sits in. Pure. */
export function sectionOf(task: Pick<ListTask, 'dueDay'>, today: string): SectionKey {
  if (!task.dueDay) {
    return 'someday';
  }
  return task.dueDay < today ? 'late' : task.dueDay === today ? 'today' : 'soon';
}

/** The small line under a title: its time, how often, and whether it rings. Pure. */
export function factsOf(task: Pick<ListTask, 'dueTime' | 'repeats' | 'isReminder'>): string {
  return [
    task.dueTime && formatTime(task.dueTime, APP_LOCALE),
    task.repeats,
    task.isReminder && COPY.reminder,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const ORDER: SectionKey[] = ['late', 'today', 'soon', 'someday'];
