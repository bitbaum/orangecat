/**
 * "Write an article about X", "change the ending", "publish it". The Cat uses
 * the article service the editor uses, so a draft it writes opens in the
 * editor, and what it publishes is an article like any other.
 */
import { deriveExcerpt, UNTITLED_ARTICLE } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import {
  changeArticle,
  createArticle,
  releaseArticle,
  type ArticleStore,
} from '@/services/articles/article-service';
import {
  writingMark,
  type StoredArticle,
  type WritingFields,
} from '@/services/articles/article-row';
import { findOwnArticle, type OwnArticle } from '@/services/articles/find-own';
import { pickPassage } from '@/services/articles/passage';
import {
  pendingAsVersion,
  readPendingEdit,
  settlePendingEdit,
  writePendingEdit,
} from '@/services/articles/pending-edit-store';
import { serverArticles } from '@/services/articles/server-store';
import type { CreateArticleInput } from '@/services/articles/types';
import { validateArticleInput } from '@/services/articles/write-shared';
import { draftArticle } from '../writing-engine';
import { instructEdit } from '../writing-revise';
import type { ActionHandler } from './types';

type Failure = { success: false; error: string };
const failed = (error: string): Failure => ({ success: false, error });
const words = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const NOT_WRITTEN = 'Nothing was saved: the writing help did not answer. Try again in a minute.';

const CHANGED_MEANWHILE =
  'Nothing was saved: the article changed while I was working on it. Ask me again.';

interface Opened {
  article: OwnArticle;
  store: ArticleStore;
  stored: StoredArticle;
  /** Changes that readers of the published article do not have yet. */
  waiting: WritingFields | null;
}

/** The article they mean, as it is now, or why it cannot be worked on. */
async function open(
  supabase: AnySupabaseClient,
  userId: string,
  wanted: unknown
): Promise<Opened | Failure> {
  const found = await findOwnArticle(supabase, userId, words(wanted));
  if ('error' in found) {
    return failed(found.error);
  }
  const store = serverArticles(supabase, userId);
  const read = await store.read(found.article.id);
  if ('error' in read || !read.article) {
    return failed('The article could not be read. Try again.');
  }
  if (read.article.visibility === 'private') {
    return { article: found.article, store, stored: read.article, waiting: null };
  }
  const pending = await readPendingEdit(supabase, found.article.id);
  if ('error' in pending) {
    return failed('The article could not be read. Try again.');
  }
  return { article: found.article, store, stored: read.article, waiting: pending.edit };
}

/** The text with the asked change made in the right place, or why it was not. */
async function rework(
  supabase: AnySupabaseClient,
  userId: string,
  text: { title: string; body: string },
  change: string,
  where: string
): Promise<{ body: string; passage: string } | Failure> {
  const place = pickPassage(text.body, where || undefined);
  if ('error' in place) {
    return failed(place.error);
  }
  const instruction = where ? `${change} (where: ${where})` : change;
  const passage = await instructEdit(supabase, userId, {
    text: text.body.slice(place.start, place.end),
    instruction,
    title: text.title,
  });
  if (!passage) {
    return failed(NOT_WRITTEN);
  }
  const after = text.body.slice(place.end);
  const body = `${text.body.slice(0, place.start)}${passage}${after && !after.startsWith('\n') ? '\n\n' : ''}${after}`;
  return { body, passage };
}

export const articleHandlers: Record<string, ActionHandler> = {
  create_article: async (supabase, userId, _actorId, params) => {
    const title = words(params.title);
    const text = words(params.text);
    const about = words(params.about) || title;
    if (!text && !about) {
      return failed('Say what the article is about.');
    }
    const written = text
      ? { title: title || about, body: text, excerpt: '' }
      : await draftArticle(supabase, userId, {
          topic: title ? `${about}\nTitle: ${title}` : about,
        });
    if (!written) {
      return failed(NOT_WRITTEN);
    }
    const input = { ...written, title: title || written.title, visibility: 'private' as const };
    const result = await createArticle(serverArticles(supabase, userId), { id: userId }, input);
    if (!result.success) {
      return failed(result.error);
    }
    return {
      success: true,
      data: {
        id: result.id,
        url: ROUTES.ARTICLE_EDIT(result.slug),
        displayMessage: `Wrote "${input.title}" as a draft. Only you can read it until you publish it.`,
        modelContext: `It opens: ${input.body.slice(0, 400)}`,
      },
    };
  },

  update_article: async (supabase, userId, _actorId, params) => {
    const change = words(params.change);
    const title = words(params.title);
    const summary = words(params.summary);
    if (!change && !title && !summary) {
      return failed('Say what to change.');
    }
    const opened = await open(supabase, userId, params.article);
    if ('success' in opened) {
      return opened;
    }
    const { article, store, stored, waiting } = opened;
    const now: WritingFields = waiting ?? stored;

    const reworked = change
      ? await rework(supabase, userId, now, change, words(params.where))
      : { body: now.body, passage: '' };
    if ('success' in reworked) {
      return reworked;
    }
    if (change) {
      // The writing help takes a while, and the person may be typing meanwhile.
      const again = await open(supabase, userId, article.id);
      if (
        'success' in again ||
        again.stored.visibility !== stored.visibility ||
        writingMark(again.waiting ?? again.stored) !== writingMark(now)
      ) {
        return failed(CHANGED_MEANWHILE);
      }
    }
    // A summary taken from the text follows the text; one they wrote is theirs.
    const ownSummary = now.excerpt && now.excerpt !== deriveExcerpt(now.body) ? now.excerpt : '';
    const input = {
      title: title || now.title,
      body: reworked.body,
      excerpt: summary || ownSummary,
      coverImage: now.coverImage,
      visibility: now.visibility,
      respondTo: stored.respondTo,
    };

    const isDraft = stored.visibility === 'private';
    if (isDraft) {
      const saved = await changeArticle(store, article, input);
      if (!saved.success) {
        return failed(saved.error);
      }
    } else {
      const valid = validateArticleInput(input, 'save');
      if (!valid.success) {
        return failed(valid.error);
      }
      if (waiting && !(await store.keepVersion(article.id, userId, pendingAsVersion(waiting)))) {
        return failed('The change was not saved. Try again.');
      }
      const { error } = await writePendingEdit(supabase, userId, article.id, {
        ...valid.value,
        coverImage: input.coverImage,
        visibility: input.visibility,
      });
      if (error) {
        return failed('The change was not saved. Try again.');
      }
    }
    return {
      success: true,
      data: {
        id: article.id,
        url: ROUTES.ARTICLE_EDIT(article.slug),
        displayMessage: isDraft
          ? `Changed "${input.title}". It is still a draft only you can read.`
          : `Changed "${input.title}". Readers see the earlier text until you publish the change.`,
        ...(reworked.passage
          ? { modelContext: `The passage now ends: ${reworked.passage.slice(-600)}` }
          : {}),
      },
    };
  },

  publish_article: async (supabase, userId, _actorId, params) => {
    const audience = words(params.visibility);
    if (audience && audience !== 'public' && audience !== 'followers') {
      return failed('An article is published for everyone (public) or for followers.');
    }
    const opened = await open(supabase, userId, params.article);
    if ('success' in opened) {
      return opened;
    }
    const { article, store, stored, waiting } = opened;
    const text: WritingFields = waiting ?? stored;
    if (!text.title.trim() || text.title === UNTITLED_ARTICLE) {
      return failed('The article has no title yet. Give it one, then publish it.');
    }
    const isDraft = stored.visibility === 'private';
    const visibility = audience || (isDraft ? 'public' : text.visibility);
    if (visibility !== 'public' && visibility !== 'followers') {
      return failed(
        'The waiting change would make this article a draft again. Do that in the editor, or say who should read it.'
      );
    }
    if (!isDraft && !waiting && visibility === stored.visibility) {
      return failed('This article is already published, and no change is waiting.');
    }
    const input: CreateArticleInput = {
      title: text.title,
      body: text.body,
      excerpt: text.excerpt,
      coverImage: text.coverImage,
      visibility,
      respondTo: stored.respondTo,
      projectIds: Array.isArray(params.project_ids) ? params.project_ids.map(String) : [],
    };

    let slug = article.slug;
    if (isDraft) {
      const released = await releaseArticle(store, { id: userId }, article, input);
      if (!released.success) {
        return failed(released.error);
      }
      slug = released.slug;
    } else {
      const saved = await changeArticle(store, article, input);
      if (!saved.success) {
        return failed(saved.error);
      }
      if (waiting) {
        await settlePendingEdit(supabase, userId, article.id, [writingMark(waiting)]);
      }
    }
    const readers = visibility === 'public' ? 'Everyone' : 'Your followers';
    return {
      success: true,
      data: {
        id: article.id,
        url: ROUTES.ARTICLE(slug),
        displayMessage: isDraft
          ? `Published "${text.title}". ${readers} can read it.`
          : `Published the change to "${text.title}". ${readers} can read it.`,
      },
    };
  },
};
