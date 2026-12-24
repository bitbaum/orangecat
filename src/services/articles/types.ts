/**
 * Article domain types. An Article is a projection over a `timeline_events` row
 * whose `metadata.is_article` is true — see `src/config/articles.ts`.
 */

export interface ArticleAuthor {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
}

export interface ArticleResponseRef {
  slug: string;
  title: string;
  author: string;
}

export interface Article {
  /** Underlying timeline_events row id. */
  id: string;
  slug: string;
  title: string;
  /** Short summary shown in the feed and as the SEO description. */
  excerpt: string;
  /** Raw markdown body. */
  body: string;
  coverImage?: string;
  readingTime: number;
  visibility: 'public' | 'followers' | 'private';
  publishedAt: string;
  author: ArticleAuthor;
  /** Profile ID from timeline_events.actor_id (FK to profiles.id).
   * This legacy column is not an ID from the actors table. */
  authorProfileId: string;
  /** When this article was written as a response to another article. */
  respondTo?: ArticleResponseRef;
}

/** An article as a list shows it: everything but the text itself. */
export type ArticleSummary = Omit<Article, 'body'>;

/** The payload persisted at `metadata.article`. */
export interface ArticleMetadataPayload {
  slug: string;
  cover_image?: string;
  reading_time: number;
  body: string;
  respond_to?: ArticleResponseRef;
  /** The secret in a draft's invite link; see `invite-key.ts`. Never sent to a reader. */
  invite_key?: string;
  /** This draft was never published: its address may still be made from the final title. */
  address_open?: true;
}

export interface CreateArticleInput {
  title: string;
  body: string;
  excerpt?: string;
  coverImage?: string;
  visibility: 'public' | 'followers' | 'private';
  /**
   * Projects whose walls the article also goes on. Only the writer's own
   * projects are kept (see `project-walls.ts`); set on publish, not on edit.
   */
  projectIds?: string[];
  /** When writing a response to an existing public article. */
  respondTo?: ArticleResponseRef;
}
