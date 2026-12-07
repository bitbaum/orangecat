import type { LinkedDevelopment, LinkedGoal } from '@bitbaum/bip-kit';

type Journey = LinkedDevelopment['journey'];

export interface RoadProgress {
  percent: number;
  done: number;
  total: number;
  /** What `done` and `total` count, so the sentence beside the number agrees with it. */
  unit: 'steps' | 'goals';
}

/**
 * How far along the road is, as ONE count the headline and the sentence under
 * it both read from.
 *
 * bip-kit's `percentShipped` counts whole goals (shipped goals / all goals)
 * while its `stepsDone/stepsTotal` counts steps on the unshipped goals only —
 * so the page said "0% shipped" beside "1 of 4 steps done". Steps are the
 * finer, truer measure: a goal half-built is not 0% built. A shipped goal's
 * steps all count as done; when nothing on the road has a checkbox, fall back
 * to whole goals.
 */
export function roadProgress(journey: Journey): RoadProgress {
  const goals: LinkedGoal[] = [
    ...journey.shipped,
    ...journey.now,
    ...journey.next,
    ...journey.later,
  ];
  let done = 0;
  let total = 0;
  for (const g of goals) {
    total += g.countable;
    done += g.phase === 'shipped' ? g.countable : g.done;
  }
  if (total > 0) {
    return { percent: Math.floor((done / total) * 100), done, total, unit: 'steps' };
  }
  const shipped = journey.shipped.length;
  return {
    percent: goals.length ? Math.floor((shipped / goals.length) * 100) : 0,
    done: shipped,
    total: goals.length,
    unit: 'goals',
  };
}

/**
 * A goal's target date as it should read today. A date already behind us on a
 * goal that has not shipped is stated as missed, never as upcoming.
 */
export function targetLabel(
  targetDate: string | null,
  phase: LinkedGoal['phase'],
  today: string = new Date().toISOString().slice(0, 10)
): string | null {
  if (!targetDate) {
    return null;
  }
  if (phase !== 'shipped' && targetDate < today) {
    return `target was ${targetDate} · overdue`;
  }
  return `target ${targetDate}`;
}
