'use client';

/**
 * What the Cat pointed out this morning, opened from its message: "Get ready
 * for the hackathon on Saturday", one tap for the to-dos that prepare for
 * it, a tap to keep each or all, and a bot to hand them to. The link
 * carries the entry (prepare-shape.ts).
 */

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { dayHeading } from '@/components/planner/days';
import { PrepareFor } from '@/components/planner/PrepareFor';
import { READY_PARAM, readReady } from '@/services/planner/prepare-shape';

export const READY_COPY = {
  title: (entry: string, when: string) => `Get ready for ${entry} · ${when}`,
  from: 'Suggested by your Cat',
} as const;

function Card({
  today,
  existing,
  onAdded,
}: {
  today: string;
  existing: readonly string[];
  onAdded: () => void;
}) {
  const ready = readReady(useSearchParams()?.get(READY_PARAM));
  if (!ready || ready.entry.day < today) {
    return null;
  }
  return (
    <section
      aria-label={READY_COPY.title(ready.entry.title, dayHeading(ready.entry.day, today))}
      className="flex flex-col gap-3 rounded-2xl border border-default bg-surface-base p-4"
    >
      <div className="flex flex-col gap-0.5">
        <span className="text-xs text-fg-secondary">{READY_COPY.from}</span>
        <h2 className="mb-0 text-base font-semibold text-fg-primary">
          {READY_COPY.title(ready.entry.title, dayHeading(ready.entry.day, today))}
        </h2>
      </div>
      <PrepareFor
        entry={ready.entry}
        today={today}
        existing={existing}
        onAdded={onAdded}
        initialTodos={ready.todos.length > 0 ? ready.todos : undefined}
      />
    </section>
  );
}

export function ReadyFromCat(props: {
  today: string;
  existing: readonly string[];
  onAdded: () => void;
}) {
  return (
    <Suspense fallback={null}>
      <Card {...props} />
    </Suspense>
  );
}
