import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import type { ArticleResponseRef } from '@/services/articles/types';

/** Calm context line shown when writing an article in response to another article. */
export default function RespondToBanner({ target }: { target: ArticleResponseRef }) {
  return (
    <p className="mb-4 rounded-md border border-subtle bg-surface-raised/30 px-3.5 py-2.5 text-sm text-fg-secondary">
      In response to{' '}
      <Link
        href={ROUTES.ARTICLE(target.slug)}
        className="font-medium text-fg-primary underline underline-offset-4"
      >
        {target.title}
      </Link>{' '}
      by {target.author}
    </p>
  );
}
