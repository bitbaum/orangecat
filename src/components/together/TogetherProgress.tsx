import { Progress } from '@/components/ui/progress';
import type { TogetherView } from '@/config/together';
import { formatCurrency } from '@/services/currency';

export const peopleCount = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** How far along it is. The total and a count: never who, never a ranking. */
export function TogetherProgress({ view }: { view: TogetherView }) {
  return (
    <div className="space-y-2">
      <p className="text-fg-primary">
        <span className="block text-2xl font-bold tabular-nums">
          {formatCurrency(view.promised, view.currency)}
        </span>
        <span className="block text-sm text-fg-secondary">
          promised of {formatCurrency(view.target, view.currency)}
        </span>
      </p>
      <Progress value={(view.promised / view.target) * 100} aria-label="Promised so far" />
      <p className="text-sm text-fg-secondary">
        {view.people === 0
          ? 'Nobody is in yet. Somebody has to be first.'
          : `${peopleCount(view.people)} in`}
      </p>
    </div>
  );
}
