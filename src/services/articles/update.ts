/**
 * Edit / delete an article. An article is a timeline_events row, so these wrap
 * the existing timeline mutations (updateEvent / deleteEvent) — RLS enforces
 * that only the author can change or remove it. The slug is preserved on edit so
 * the article's URL never breaks.
 */

import { updateEvent, deleteEvent } from '@/services/timeline/mutations/events';
import supabase from '@/lib/supabase/browser';
import { TIMELINE_TABLES } from '@/config/database-tables';
import { isInviteKey } from './invite-key';
import { keepVersion, replacesSomething } from './versions';
import { logger } from '@/utils/logger';
import { buildArticleMetadata, validateArticleInput } from './write-shared';
import type { CreateArticleInput } from './types';
import { apiErrorMessage } from '@/lib/api/errorMessage';

type ArticleWriteResult = { success: true } | { success: false; error: string };

interface StoredArticle {
  actorId: string;
  title: string;
  excerpt: string;
  body: string;
  inviteKey: unknown;
}

/**
 * What the article says right now, read back before it is replaced: the save
 * keeps it as a version, and carries a draft's invite key over (the metadata
 * is replaced whole).
 */
async function readStored(articleId: string): Promise<StoredArticle | null> {
  const { data } = await supabase
    .from(TIMELINE_TABLES.EVENTS)
    .select('actor_id, title, description, metadata')
    .eq('id', articleId)
    .maybeSingle<{
      actor_id: string;
      title: string | null;
      description: string | null;
      metadata: { article?: { body?: unknown; invite_key?: unknown } } | null;
    }>();
  if (!data) {
    return null;
  }
  const body = data.metadata?.article?.body;
  return {
    actorId: data.actor_id,
    title: data.title ?? '',
    excerpt: data.description ?? '',
    body: typeof body === 'string' ? body : '',
    inviteKey: data.metadata?.article?.invite_key,
  };
}

export async function updateArticle(
  article: { id: string; slug: string },
  input: CreateArticleInput
): Promise<ArticleWriteResult> {
  const validation = validateArticleInput(input, 'save');
  if (!validation.success) {
    return validation;
  }
  const { title, body, excerpt, coverImage } = validation.value;

  const stored = await readStored(article.id);
  if (stored && replacesSomething(stored, { title, body })) {
    await keepVersion(article.id, stored.actorId, stored);
  }
  // A draft's invite link survives an edit; releasing the draft drops it,
  // since a released article is read by its own, public, address.
  const kept = stored?.inviteKey;
  const inviteKey = input.visibility === 'private' && isInviteKey(kept) ? kept : undefined;

  const result = await updateEvent(article.id, {
    title,
    description: excerpt,
    visibility: input.visibility,
    // slug preserved — never regenerate on edit, so the article URL stays stable.
    // respondTo is carried through: metadata is replaced whole, so leaving it
    // out silently turned a response back into a stand-alone article.
    metadata: buildArticleMetadata({
      title,
      body,
      excerpt,
      coverImage,
      slug: article.slug,
      respondTo: input.respondTo,
      inviteKey,
    }),
  });

  if (!result.success) {
    logger.error('Failed to update article', { error: result.error }, 'Articles');
    return { success: false, error: apiErrorMessage(result, 'Failed to save changes.') };
  }
  return { success: true };
}

export async function deleteArticle(articleId: string): Promise<ArticleWriteResult> {
  const ok = await deleteEvent(articleId);
  return ok ? { success: true } : { success: false, error: 'Could not delete this article.' };
}
