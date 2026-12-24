import Link from '@/components/ui/Link';
import { Clock } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { FormattedDate } from '@/components/ui/FormattedDate';
import type { ArticleSummary } from '@/services/articles/types';

/** Articles published in response to the current piece. */
export default function ArticleResponses({
  responses,
  parentSlug,
}: {
  responses: ArticleSummary[];
  parentSlug: string;
}) {
  if (responses.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="responses-heading" className="mt-12 border-t border-subtle pt-8">
      <div className="flex items-center justify-between gap-3">
        <h2 id="responses-heading" className="text-xl font-semibold text-fg-primary">
          {responses.length === 1 ? '1 article response' : `${responses.length} article responses`}
        </h2>
        <Link
          href={`${ROUTES.ARTICLES_NEW}?respondTo=${encodeURIComponent(parentSlug)}`}
          className="inline-flex min-h-11 items-center text-sm font-medium text-fg-secondary underline underline-offset-4 hover:text-fg-primary"
        >
          Write a response
        </Link>
      </div>
      <ul className="mt-4 divide-y divide-subtle">
        {responses.map(item => (
          <li key={item.id} className="py-4 first:pt-0">
            <Link href={ROUTES.ARTICLE(item.slug)} className="group block">
              <p className="font-heading text-lg font-semibold text-fg-primary group-hover:underline">
                {item.title}
              </p>
              {item.excerpt && (
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-fg-secondary">
                  {item.excerpt}
                </p>
              )}
              <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-fg-tertiary">
                <span className="font-medium text-fg-secondary">{item.author.name}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={item.publishedAt}>
                  <FormattedDate value={item.publishedAt} mode="long" />
                </time>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.readingTime} min read
                </span>
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
