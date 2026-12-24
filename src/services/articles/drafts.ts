/**
 * Drafts on the account. There is one kind: an article only its writer can
 * read, saved by itself from the first words, title or no title, and so there
 * on the phone as well as on the laptop.
 */
import supabase from '@/lib/supabase/browser';
import { fromTable } from '@/lib/supabase/untyped';
import { TIMELINE_TABLES } from '@/config/database-tables';
import {
  ARTICLE_EVENT_TYPE,
  ARTICLE_LIMITS,
  ARTICLE_METADATA_FLAG,
  UNTITLED_ARTICLE,
  buildArticleSlug,
  shortToken,
} from '@/config/articles';
import { timelineService } from '@/services/timeline';
import { updateEvent } from '@/services/timeline/mutations/events';
import { buildTimelineContexts } from '@/services/timeline/utils/timeline-contexts';
import { logger } from '@/utils/logger';
import { isInviteKey } from './invite-key';
import { problemBeforeSaving, problemFrom, type SaveProblem } from './save-problem';
import { readStoredArticle, writingMark, type WritingFields } from './stored';
import type { ArticleResponseRef } from './types';
import { keepVersion, replacesSomething } from './versions';
import { buildArticleMetadata } from './write-shared';

export interface DraftRef {
  id: string;
  slug: string;
}

/** `mark` is of the text as it was stored: the `base` for the next save. */
export type DraftSave =
  { success: true; ref: DraftRef; mark: string } | { success: false; problem: SaveProblem };

interface SaveDraftOptions {
  /** The draft's row, once it has one. */
  ref: DraftRef | null;
  /** The mark of the text this device last saw in that row. */
  base: string | null;
  respondTo?: ArticleResponseRef;
  /** Keep what the row says now as an earlier version: once for each sitting, not each pause. */
  keepEarlier?: boolean;
}

/**
 * Save a draft to the account. A row that was published, deleted or changed
 * somewhere else since this device last saw it is left alone, and this text
 * becomes a draft of its own: two copies can be sorted out, a lost one cannot.
 */
export async function saveDraft(
  userId: string,
  fields: WritingFields,
  { ref, base, respondTo, keepEarlier }: SaveDraftOptions
): Promise<DraftSave> {
  const failed = (message?: string): DraftSave => {
    logger.warn('A draft was not saved', { message }, 'Articles');
    return { success: false, problem: problemFrom(message) };
  };
  try {
    const problem = await problemBeforeSaving(userId);
    if (problem) {
      return { success: false, problem };
    }
    const row = {
      title: (fields.title.trim() || UNTITLED_ARTICLE).slice(0, ARTICLE_LIMITS.title),
      // Only what the writer wrote as a summary. The one taken from the text is
      // made when the article is published.
      excerpt: fields.excerpt.trim(),
      body: fields.body,
      coverImage: fields.coverImage.trim() || undefined,
      respondTo,
    };
    const mark = writingMark({ ...row, coverImage: row.coverImage ?? '' });

    if (ref) {
      const stored = await readStoredArticle(ref.id);
      if ('error' in stored) {
        return failed(stored.error);
      }
      const { article } = stored;
      if (article?.visibility === 'private' && writingMark(article) === base) {
        if (keepEarlier && replacesSomething(article, row)) {
          await keepVersion(ref.id, userId, article);
        }
        const result = await updateEvent(ref.id, {
          title: row.title,
          description: row.excerpt,
          metadata: buildArticleMetadata({
            ...row,
            slug: ref.slug,
            inviteKey: isInviteKey(article.inviteKey) ? article.inviteKey : undefined,
          }),
        });
        return result.success ? { success: true, ref, mark } : failed(result.error);
      }
    }

    const slug = buildArticleSlug(row.title, shortToken());
    const result = await timelineService.createEventWithVisibility({
      eventType: ARTICLE_EVENT_TYPE,
      actorId: userId,
      subjectType: 'profile',
      subjectId: userId,
      title: row.title,
      description: row.excerpt,
      visibility: 'private',
      metadata: buildArticleMetadata({ ...row, slug }),
      timelineContexts: buildTimelineContexts('profile', userId, userId, [], 'private'),
    });
    return result.success && result.event
      ? { success: true, ref: { id: result.event.id, slug }, mark }
      : failed(result.error);
  } catch (cause) {
    return failed(cause instanceof Error ? cause.message : undefined);
  }
}

/** One line of the drafts list. */
export interface AccountDraft extends DraftRef {
  title: string;
  updatedAt: string;
}

/** The writer's drafts, last changed first; null when they could not be read. */
export async function listAccountDrafts(userId: string): Promise<AccountDraft[] | null> {
  const { data, error } = await fromTable(supabase, TIMELINE_TABLES.EVENTS)
    .select('id, title, updated_at, slug:metadata->article->>slug')
    .eq('actor_id', userId)
    .eq('visibility', 'private')
    .eq(`metadata->>${ARTICLE_METADATA_FLAG}`, 'true')
    .eq('is_deleted', false)
    .order('updated_at', { ascending: false })
    .limit(50);
  if (error) {
    logger.error('Failed to list drafts', { error: error.message }, 'Articles');
    return null;
  }
  const rows = (data ?? []) as {
    id: string;
    title: string | null;
    updated_at: string;
    slug: string | null;
  }[];
  return rows.flatMap(row =>
    row.slug
      ? [
          {
            id: row.id,
            slug: row.slug,
            title: row.title ?? UNTITLED_ARTICLE,
            updatedAt: row.updated_at,
          },
        ]
      : []
  );
}
