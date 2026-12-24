/**
 * What an article's own row says right now, read back before it is replaced:
 * a save keeps what it replaces, carries a draft's invite key over (the
 * metadata is replaced whole), and notices text saved from somewhere else.
 * The caller brings the client, so the editor and the server read it the same way.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { TIMELINE_TABLES } from '@/config/database-tables';
import { UNTITLED_ARTICLE } from '@/config/articles';
import type { TimelineVisibility } from '@/types/timeline';
import type { ArticleResponseRef } from './types';

/** Everything a writer types into the composer. */
export interface WritingFields {
  title: string;
  excerpt: string;
  coverImage: string;
  body: string;
  visibility: TimelineVisibility;
}

export interface StoredArticle extends WritingFields {
  actorId: string;
  slug: string;
  inviteKey: unknown;
  /** Never published, so nobody has its address yet; see `address_open`. */
  addressOpen?: boolean;
  /** The article this one answers, when it is a response. */
  respondTo?: ArticleResponseRef;
}

const responseRef = (value: unknown): ArticleResponseRef | undefined => {
  const ref = value as Partial<ArticleResponseRef> | null | undefined;
  return ref?.slug && ref.title && ref.author
    ? { slug: ref.slug, title: ref.title, author: ref.author }
    : undefined;
};

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** The row, null when there is none this person can read, or the reason it could not be asked. */
export async function readArticleRow(
  client: AnySupabaseClient,
  articleId: string
): Promise<{ article: StoredArticle | null } | { error: string }> {
  const { data, error } = await client
    .from(TIMELINE_TABLES.EVENTS)
    .select('actor_id, title, description, visibility, metadata')
    .eq('id', articleId)
    // Deleted rows stay in the table; writing into one would be writing into nothing.
    .eq('is_deleted', false)
    .maybeSingle<{
      actor_id: string;
      title: string | null;
      description: string | null;
      visibility: TimelineVisibility;
      metadata: { article?: Record<string, unknown> } | null;
    }>();
  if (error) {
    return { error: error.message };
  }
  if (!data) {
    return { article: null };
  }
  const payload = data.metadata?.article;
  return {
    article: {
      actorId: data.actor_id,
      title: data.title ?? '',
      excerpt: data.description ?? '',
      visibility: data.visibility,
      body: text(payload?.body),
      coverImage: text(payload?.cover_image),
      slug: text(payload?.slug),
      inviteKey: payload?.invite_key,
      addressOpen: payload?.address_open === true,
      respondTo: responseRef(payload?.respond_to),
    },
  };
}

/**
 * A short mark of the text, the same for the same text: enough to notice that
 * a row was changed on another device since this one last saved it. Who can
 * read it is left out, because a draft's row is always private while its
 * writer may already have chosen "Public" for later.
 */
export function writingMark(fields: Omit<WritingFields, 'visibility'>): string {
  const whole = JSON.stringify([
    fields.title.trim() || UNTITLED_ARTICLE,
    fields.excerpt.trim(),
    fields.coverImage.trim(),
    fields.body,
  ]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < whole.length; i += 1) {
    hash = Math.imul(hash ^ whole.charCodeAt(i), 0x01000193);
  }
  return `${whole.length}:${(hash >>> 0).toString(36)}`;
}
