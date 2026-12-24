'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ROUTES } from '@/config/routes';
import { ARTICLE_COPY } from '@/config/articles';
import { publishArticle } from '@/services/articles/create';
import { dropPendingEdit } from '@/services/articles/pending-edits';
import { releaseDraft } from '@/services/articles/release';
import type { WritingFields } from '@/services/articles/stored';
import type { ArticleResponseRef } from '@/services/articles/types';
import { updateArticle } from '@/services/articles/update';
import type { BylinePrompt } from './BylineField';
import type { OpenedArticle } from './article-work';
import type { useArticleAutosave } from './useArticleAutosave';

/** What the button under the editor does: publish, keep for yourself, or update. */
export function useArticlePublish({
  user,
  opened,
  fields,
  respondTo,
  projectIds,
  byline,
  autosave,
}: {
  user: { id: string };
  opened?: OpenedArticle;
  fields: WritingFields;
  respondTo?: ArticleResponseRef;
  projectIds: string[];
  byline: BylinePrompt;
  autosave: ReturnType<typeof useArticleAutosave>;
}) {
  const router = useRouter();
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** The address the article is at now, or what went wrong. */
  async function run(): Promise<{ slug: string } | { error: string }> {
    const { title, body, excerpt, coverImage, visibility } = fields;
    const input = {
      title,
      body,
      excerpt: excerpt || undefined,
      coverImage: coverImage || undefined,
      visibility,
      respondTo,
    };
    // A save that is still on its way must not arrive after this one.
    const ref = await autosave.hold();

    if (opened?.published) {
      const result = await updateArticle(opened, input);
      if (!result.success) {
        return { error: result.error };
      }
      await dropPendingEdit(opened.id);
      return { slug: opened.slug };
    }

    const bylineError = await byline.save();
    if (bylineError) {
      return { error: bylineError };
    }
    if (visibility === 'private' && ref) {
      const saved = await autosave.saveNow();
      return saved
        ? { slug: autosave.savedRef()?.slug ?? ref.slug }
        : { error: ARTICLE_COPY.save.notSavedYet };
    }
    const result = ref
      ? await releaseDraft(user, ref, { ...input, projectIds })
      : await publishArticle(user, { ...input, projectIds });
    return result.success ? { slug: result.slug } : { error: result.error };
  }

  async function publish() {
    setPublishing(true);
    setError(null);
    const result = await run().catch(() => ({ error: ARTICLE_COPY.save.notSavedYet }));
    if ('error' in result) {
      setError(result.error);
      setPublishing(false);
      autosave.release();
      return;
    }
    autosave.completeDraft();
    router.push(ROUTES.ARTICLE(result.slug));
    if (opened) {
      router.refresh();
    }
  }

  return { publishing, error, publish };
}
