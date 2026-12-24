/**
 * Publishing a draft. The draft keeps its row (its earlier versions and the
 * notes people sent stay with it), and from here on it is what a newly
 * published article is: dated today, on the walls the writer chose, with an
 * address made from its final title.
 */
import supabase from '@/lib/supabase/browser';
import { fromTable } from '@/lib/supabase/untyped';
import { TIMELINE_TABLES } from '@/config/database-tables';
import { buildArticleSlug } from '@/config/articles';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { updateEvent } from '@/services/timeline/mutations/events';
import { buildTimelineContexts } from '@/services/timeline/utils/timeline-contexts';
import { logger } from '@/utils/logger';
import { ownProjects, type PublishArticleResult } from './create';
import type { DraftRef } from './drafts';
import { isInviteKey } from './invite-key';
import { readStoredArticle } from './stored';
import type { CreateArticleInput } from './types';
import { keepVersion, replacesSomething } from './versions';
import { buildArticleMetadata, validateArticleInput } from './write-shared';

const NOT_PUBLISHED = 'This was not published. Your draft is kept. Try again.';

export async function releaseDraft(
  user: { id: string },
  draft: DraftRef,
  input: CreateArticleInput
): Promise<PublishArticleResult> {
  const validation = validateArticleInput(input, 'publish');
  if (!validation.success) {
    return validation;
  }
  const { title, body, excerpt, coverImage } = validation.value;

  const stored = await readStoredArticle(draft.id);
  if ('error' in stored || !stored.article) {
    return { success: false, error: NOT_PUBLISHED };
  }
  if (stored.article.visibility !== 'private') {
    return {
      success: false,
      error: 'This draft is already published. Open the article and edit it there.',
    };
  }
  if (replacesSomething(stored.article, { title, body })) {
    await keepVersion(draft.id, user.id, stored.article);
  }
  // People were sent this draft's address. Without an invite nobody has it, and
  // it was made from the first words typed, not from the title.
  const slug = isInviteKey(stored.article.inviteKey)
    ? draft.slug
    : buildArticleSlug(title, draft.slug.split('-').pop() ?? '');

  // The walls first: they show nothing while the article is still private, and
  // a failure here leaves a draft and not an article missing from its walls.
  const projectIds = await ownProjects(user.id, input.projectIds);
  const { error: wallsError } = await fromTable(supabase, TIMELINE_TABLES.EVENT_VISIBILITY).upsert(
    buildTimelineContexts('profile', user.id, user.id, projectIds, input.visibility).map(wall => ({
      ...wall,
      event_id: draft.id,
    })),
    { onConflict: 'event_id,timeline_type,timeline_owner_id', ignoreDuplicates: true }
  );
  if (wallsError) {
    logger.error('Failed to put a draft on its walls', { error: wallsError.message }, 'Articles');
    return { success: false, error: NOT_PUBLISHED };
  }

  const result = await updateEvent(draft.id, {
    title,
    description: excerpt,
    visibility: input.visibility,
    eventTimestamp: new Date().toISOString(),
    metadata: buildArticleMetadata({
      title,
      body,
      excerpt,
      coverImage,
      slug,
      respondTo: input.respondTo,
    }),
  });
  if (!result.success) {
    logger.error('Failed to publish a draft', { error: result.error }, 'Articles');
    return { success: false, error: apiErrorMessage(result, NOT_PUBLISHED) };
  }
  return { success: true, slug };
}
