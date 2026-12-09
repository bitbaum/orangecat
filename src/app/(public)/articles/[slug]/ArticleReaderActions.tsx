import Link from '@/components/ui/Link';
import { ExternalLink, MessageSquarePlus } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { biasLensExamineUrl } from '@/config/ecosystem';

interface ArticleReaderActionsProps {
  slug: string;
  shareUrl: string;
  isPublic: boolean;
}

/**
 * Equal-cell reader actions on a public article (fleet "One shape per kind"):
 * respond with a full article on OrangeCat, or examine and rewrite the piece
 * through BiasLens without leaving the ecosystem.
 */
export default function ArticleReaderActions({
  slug,
  shareUrl,
  isPublic,
}: ArticleReaderActionsProps) {
  if (!isPublic) {
    return null;
  }

  return (
    <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
      <Link
        href={`${ROUTES.ARTICLES_NEW}?respondTo=${encodeURIComponent(slug)}`}
        className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-default bg-surface-page px-4 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised"
      >
        <MessageSquarePlus className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
        Respond with an article
      </Link>
      <a
        href={biasLensExamineUrl(shareUrl)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-default bg-surface-page px-4 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised"
      >
        <ExternalLink className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
        Examine &amp; rewrite on BiasLens
      </a>
    </div>
  );
}
