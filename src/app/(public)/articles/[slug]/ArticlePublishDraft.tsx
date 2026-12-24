'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import { ARTICLE_COPY } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import { releaseSavedDraft } from '@/services/articles/release';

/** Publish on a draft's own page. The second press says for whom, so one slip publishes nothing. */
export default function ArticlePublishDraft({
  articleId,
  slug,
  authorId,
}: {
  articleId: string;
  slug: string;
  authorId: string;
}) {
  const router = useRouter();
  const [choosing, setChoosing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function publish(visibility: 'public' | 'followers') {
    setPublishing(true);
    setError(null);
    const result = await releaseSavedDraft({ id: authorId }, { id: articleId, slug }, visibility);
    if (!result.success) {
      setError(result.error);
      setPublishing(false);
      setChoosing(false);
      return;
    }
    // Its address is made from the title when it is published, so it may be a new one.
    router.replace(ROUTES.ARTICLE(result.slug));
    router.refresh();
    setPublishing(false);
  }

  return (
    <>
      {choosing ? (
        <span
          role="group"
          aria-label={ARTICLE_COPY.reader.publishFor}
          className="inline-flex flex-wrap items-center gap-2"
        >
          <span className="text-sm text-fg-secondary">
            {publishing ? ARTICLE_COPY.new.publishing : ARTICLE_COPY.reader.publishFor}
          </span>
          <Button size="sm" disabled={publishing} onClick={() => void publish('public')}>
            {ARTICLE_COPY.reader.everyone}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={publishing}
            onClick={() => void publish('followers')}
          >
            {ARTICLE_COPY.reader.followers}
          </Button>
          <button
            type="button"
            disabled={publishing}
            onClick={() => setChoosing(false)}
            className="min-h-11 text-sm text-fg-secondary hover:text-fg-primary"
          >
            {ARTICLE_COPY.new.cancel}
          </button>
        </span>
      ) : (
        <Button size="sm" onClick={() => setChoosing(true)}>
          {ARTICLE_COPY.new.publish}
        </Button>
      )}
      {error && (
        <span role="alert" className="text-sm text-status-negative">
          {error}
        </span>
      )}
    </>
  );
}
