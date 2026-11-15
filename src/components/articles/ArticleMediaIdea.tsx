'use client';

import Button from '@/components/ui/Button';
import type { ArticleMediaPlan } from '@/services/cat/writing-types';

/**
 * Cat's picture idea for the article: where an illustration would help and
 * what to look for. Each button opens the image picker already searching for
 * it (and with a generation prompt ready), for that spot or for the cover.
 * A chart of the writer's numbers comes as its own suggestion, drawn.
 */
export default function ArticleMediaIdea({
  plan,
  onFind,
  onDismiss,
}: {
  plan: ArticleMediaPlan;
  onFind: (target: 'cover' | 'inline') => void;
  onDismiss: () => void;
}) {
  const ideas = plan.searchTerms.join(' · ');
  return (
    <section
      aria-label="Cat's picture idea"
      className="space-y-3 rounded-md border border-default bg-surface-raised p-3"
    >
      <h3 className="mb-0 text-sm font-semibold text-fg-primary">
        {plan.kind === 'chart' ? 'Cat suggests: a cover picture too' : 'Cat suggests: a picture'}
      </h3>
      {plan.kind === 'illustration' && plan.near && (
        <p className="mb-0 text-sm text-fg-secondary">
          An illustration would help after “
          {plan.near.length > 90 ? `${plan.near.slice(0, 90)}…` : plan.near}”
        </p>
      )}
      {ideas && (
        <p className="mb-0 text-sm text-fg-secondary">
          <span className="font-medium text-fg-primary">Look for: </span>
          {ideas}
        </p>
      )}
      {plan.kind === 'chart' ? (
        <Button type="button" variant="outline" className="w-full" onClick={() => onFind('cover')}>
          Find a cover
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={() => onFind('inline')}>
            Find one for here
          </Button>
          <Button type="button" variant="outline" onClick={() => onFind('cover')}>
            Find a cover
          </Button>
        </div>
      )}
      <button
        type="button"
        onClick={onDismiss}
        className="min-h-11 text-sm text-fg-secondary underline underline-offset-4 hover:text-fg-primary"
      >
        Not now
      </button>
    </section>
  );
}
