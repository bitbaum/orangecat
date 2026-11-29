'use client';

/**
 * What can be done with a task besides ticking it off, one tap each: give it
 * an hour in the calendar, have the Cat help with it, or hand it to Loki to
 * be built. Three equal cells, each a link that carries the task's own words.
 */

import Link from '@/components/ui/Link';
import { askCatHref, planHref } from '@/components/planner/task-actions';

export const NEXT_STEPS_COPY = {
  label: (title: string) => `What to do with ${title}`,
  plan: 'Give it a time',
  cat: 'Ask your Cat',
  loki: 'Send to Loki',
  catWords: (title: string) => `Help me get this done: "${title}". What is the first step?`,
  lokiWords: (title: string) => `Send this task to Loki: "${title}"`,
} as const;

const cell =
  'flex min-h-11 items-center justify-center rounded-xl border border-subtle px-1 text-center text-sm text-fg-primary hover:bg-surface-raised';

export function TaskNextSteps({ title, day }: { title: string; day: string | null }) {
  return (
    <nav aria-label={NEXT_STEPS_COPY.label(title)} className="grid grid-cols-3 gap-2">
      <Link href={planHref(title, day)} className={cell}>
        {NEXT_STEPS_COPY.plan}
      </Link>
      <Link href={askCatHref(NEXT_STEPS_COPY.catWords(title))} className={cell}>
        {NEXT_STEPS_COPY.cat}
      </Link>
      <Link href={askCatHref(NEXT_STEPS_COPY.lokiWords(title))} className={cell}>
        {NEXT_STEPS_COPY.loki}
      </Link>
    </nav>
  );
}
