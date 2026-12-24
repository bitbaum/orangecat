/**
 * Writing, publishing and changing an article: the rules, once.
 *
 * The editor in the browser and the Cat on the server both come here, each with
 * its own `ArticleStore` (what this person may read and write, and how). So an
 * article the Cat writes gets the same checks, the same address, the same walls
 * and the same earlier versions as one typed into the editor.
 */
import { ARTICLE_EVENT_TYPE, buildArticleSlug, shortToken } from '@/config/articles';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import type { PostChanges, PostRequest } from '@/services/timeline/post-writer';
import {
  buildTimelineContexts,
  type TimelineContext,
} from '@/services/timeline/utils/timeline-contexts';
import type { ServiceResult } from '@/types/common';
import type { TimelineEventResponse } from '@/types/timeline';
import { logger } from '@/utils/logger';
import type { StoredArticle } from './article-row';
import { isInviteKey } from './invite-key';
import { ownedProjectIds } from './project-walls';
import type { CreateArticleInput } from './types';
import { replacesSomething, type ArticleText } from './version-keep';
import { buildArticleMetadata, validateArticleInput } from './write-shared';

/** One person's desk: reads and writes only what is theirs. */
export interface ArticleStore {
  create(request: PostRequest & { actorId: string }): Promise<TimelineEventResponse>;
  change(articleId: string, changes: PostChanges): Promise<ServiceResult>;
  /** Null when this person has no such article. */
  read(articleId: string): Promise<{ article: StoredArticle | null } | { error: string }>;
  keepVersion(articleId: string, authorId: string, text: ArticleText): Promise<boolean>;
  /** The projects this person can also put an article on. */
  projects(userId: string): Promise<{ id: string }[]>;
  addWalls(articleId: string, walls: TimelineContext[]): Promise<{ error?: string }>;
}

export type ArticleWriteResult = { success: true } | { success: false; error: string };

export type PublishArticleResult =
  { success: true; slug: string } | { success: false; error: string };

const NOT_PUBLISHED = 'This was not published. Your draft is kept. Try again.';

/** Keep only the requested projects the writer owns; ask only when some were requested. */
async function wallsFor(
  store: ArticleStore,
  userId: string,
  input: Pick<CreateArticleInput, 'projectIds' | 'visibility'>
): Promise<TimelineContext[]> {
  const projectIds = input.projectIds?.length
    ? ownedProjectIds(input.projectIds, await store.projects(userId))
    : [];
  // The writer's profile, each of their own projects they chose, and the
  // community feed when public: the same walls a short post gets.
  return buildTimelineContexts('profile', userId, userId, projectIds, input.visibility);
}

/** A new article, published at once or, when it is private, begun as a draft. */
export async function createArticle(
  store: ArticleStore,
  user: { id: string },
  input: CreateArticleInput
): Promise<{ success: true; slug: string; id?: string } | { success: false; error: string }> {
  const isDraft = input.visibility === 'private';
  const validation = validateArticleInput(input, isDraft ? 'save' : 'publish');
  if (!validation.success) {
    return validation;
  }
  const { title, body, excerpt, coverImage } = validation.value;
  const slug = buildArticleSlug(title, shortToken());

  const result = await store.create({
    eventType: ARTICLE_EVENT_TYPE,
    actorId: user.id,
    subjectType: 'profile',
    subjectId: user.id,
    title,
    description: excerpt,
    visibility: input.visibility,
    metadata: buildArticleMetadata({
      title,
      body,
      excerpt,
      coverImage,
      slug,
      respondTo: input.respondTo,
      addressOpen: isDraft,
    }),
    timelineContexts: await wallsFor(store, user.id, input),
  });

  if (!result.success) {
    logger.error('Failed to save a new article', { error: result.error }, 'Articles');
    return {
      success: false,
      error: apiErrorMessage(
        result,
        isDraft ? 'The draft was not saved. Try again.' : 'Failed to publish article.'
      ),
    };
  }
  return { success: true, slug, id: result.event?.id };
}

/**
 * Publish a draft. It keeps its row (its earlier versions and the notes people
 * sent stay with it), and from here on it is what a newly published article is:
 * dated today, on the walls the writer chose, at an address made from its
 * final title.
 */
export async function releaseArticle(
  store: ArticleStore,
  user: { id: string },
  draft: { id: string; slug: string },
  input: CreateArticleInput
): Promise<PublishArticleResult> {
  const validation = validateArticleInput(input, 'publish');
  if (!validation.success) {
    return validation;
  }
  const { title, body, excerpt, coverImage } = validation.value;

  const stored = await store.read(draft.id);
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
    await store.keepVersion(draft.id, user.id, stored.article);
  }
  // A new draft's address was made from the first words typed, and nobody has
  // it. People do have the address of a draft they were invited to, and of an
  // article that was published once and taken back: those stay as they are.
  const slug =
    stored.article.addressOpen && !isInviteKey(stored.article.inviteKey)
      ? buildArticleSlug(title, draft.slug.split('-').pop() ?? '')
      : draft.slug;

  // The walls first: they show nothing while the article is still private, and
  // a failure here leaves a draft and not an article missing from its walls.
  const walls = await store.addWalls(draft.id, await wallsFor(store, user.id, input));
  if (walls.error) {
    logger.error('Failed to put a draft on its walls', { error: walls.error }, 'Articles');
    return { success: false, error: NOT_PUBLISHED };
  }

  const result = await store.change(draft.id, {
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
      respondTo: input.respondTo ?? stored.article.respondTo,
    }),
  });
  if (!result.success) {
    logger.error('Failed to publish a draft', { error: result.error }, 'Articles');
    return { success: false, error: apiErrorMessage(result, NOT_PUBLISHED) };
  }
  return { success: true, slug };
}

/** Change an article that exists. Its address never changes, so no link to it breaks. */
export async function changeArticle(
  store: ArticleStore,
  article: { id: string; slug: string },
  input: CreateArticleInput
): Promise<ArticleWriteResult> {
  const validation = validateArticleInput(input, 'save');
  if (!validation.success) {
    return validation;
  }
  const { title, body, excerpt, coverImage } = validation.value;

  const read = await store.read(article.id);
  if ('error' in read) {
    // Saving without knowing what is there would lose it, and a draft's invite key.
    logger.error('Failed to read an article before saving', { error: read.error }, 'Articles');
    return { success: false, error: 'Nothing was saved. Check your connection and try again.' };
  }
  const stored = read.article;
  if (!stored) {
    return {
      success: false,
      error: 'This article was deleted, so nothing was saved. Copy your text to a new article.',
    };
  }
  if (replacesSomething(stored, { title, body })) {
    await store.keepVersion(article.id, stored.actorId, stored);
  }
  // A draft's invite link survives an edit; releasing the draft drops it,
  // since a released article is read by its own, public, address.
  const kept = stored.inviteKey;
  const isDraft = input.visibility === 'private';
  const inviteKey = isDraft && isInviteKey(kept) ? kept : undefined;

  const result = await store.change(article.id, {
    title,
    description: excerpt,
    visibility: input.visibility,
    // respondTo is carried through: metadata is replaced whole, so leaving it
    // out silently turned a response back into a stand-alone article.
    metadata: buildArticleMetadata({
      title,
      body,
      excerpt,
      coverImage,
      slug: article.slug,
      respondTo: input.respondTo ?? stored.respondTo,
      inviteKey,
      addressOpen: isDraft && stored.addressOpen,
    }),
  });

  if (!result.success) {
    logger.error('Failed to update article', { error: result.error }, 'Articles');
    return { success: false, error: apiErrorMessage(result, 'Failed to save changes.') };
  }
  return { success: true };
}
