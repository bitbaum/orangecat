'use client';

import { useMemo } from 'react';
import { findInternalLink } from '@/lib/unfurl/internal-link';
import { useLinkCard } from '@/hooks/useLinkCard';
import { LinkCard } from '@/components/timeline/LinkCard';

/**
 * Live internal link-card preview while composing a Wall post: the moment a
 * writer pastes an OrangeCat article, project, profile, or entity link, they
 * see the exact card readers will get before hitting Post.
 */
export default function ComposerLinkPreview({ content }: { content: string }) {
  const found = useMemo(() => (content.trim() ? findInternalLink(content) : null), [content]);
  const { card } = useLinkCard(found ? found.url : null);

  if (!card) {
    return null;
  }

  return (
    <div className="mt-3" aria-label="Link preview">
      <LinkCard card={card} />
    </div>
  );
}
