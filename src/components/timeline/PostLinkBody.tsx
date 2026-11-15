'use client';

import { LinkCard, LinkCardSkeleton } from '@/components/timeline/LinkCard';
import { useLinkCard } from '@/hooks/useLinkCard';
import { wordsBesideCard } from '@/lib/unfurl/internal-link';
import { renderMarkdownToReact } from '@/utils/markdown';

/**
 * A post that links to one of our pages: the person's own words, then the
 * page's card in place of the bare URL — the same card a publish post shows.
 * While the card loads its frame holds the space; if there is nothing public
 * to show, the post renders as written, with the link tidied.
 */
export function PostLinkBody({
  text,
  url,
  authorName,
}: {
  text: string;
  url: string;
  /** The post's author: a card for their own page does not name them twice. */
  authorName?: string | null;
}) {
  const { card, isLoading } = useLinkCard(url);

  if (!isLoading && !card) {
    return (
      <div className="text-fg-primary text-post whitespace-pre-line break-words">
        {renderMarkdownToReact(text)}
      </div>
    );
  }

  const words = wordsBesideCard(text, url, card?.title);
  const shown =
    card && card.byline && authorName && card.byline === authorName
      ? { ...card, byline: null }
      : card;

  return (
    <div className="space-y-2">
      {words && (
        <div className="text-fg-primary text-post whitespace-pre-line break-words">
          {renderMarkdownToReact(words)}
        </div>
      )}
      {shown ? <LinkCard card={shown} /> : <LinkCardSkeleton />}
    </div>
  );
}
