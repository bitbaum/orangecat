import Link from '@/components/ui/Link';
import { FormattedDate } from '@/components/ui/FormattedDate';
import { ROUTES } from '@/config/routes';
import { ARTICLE_COPY } from '@/config/articles';
import type { Article } from '@/services/articles/types';

/**
 * The writer's own drafts: every article saved "Only me", from their account,
 * so the same shelf is there on the phone and the laptop. Each opens on the
 * reading page, where it is changed by saying what to change.
 */
export default function ArticleDrafts({ drafts }: { drafts: Article[] }) {
  const copy = ARTICLE_COPY.drafts;
  if (drafts.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="your-drafts" className="mb-10">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="your-drafts" className="mb-0 text-lg font-semibold text-fg-primary">
          {copy.heading(drafts.length)}
        </h2>
        <span className="text-xs text-fg-tertiary">{copy.onlyYou}</span>
      </div>
      <ul className="divide-y divide-subtle rounded-lg border border-subtle">
        {drafts.map(draft => (
          <li key={draft.id}>
            <Link
              href={ROUTES.ARTICLE(draft.slug)}
              className="flex min-h-14 flex-col justify-center gap-0.5 px-4 py-3 transition-colors hover:bg-surface-raised"
            >
              <span className="font-medium text-fg-primary">{draft.title}</span>
              <span className="text-xs text-fg-tertiary">
                <FormattedDate value={draft.publishedAt} mode="long" /> · {draft.readingTime}{' '}
                {copy.minutes}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
