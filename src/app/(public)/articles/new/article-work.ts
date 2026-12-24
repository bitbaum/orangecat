/**
 * One piece of writing on its way from the screen to the account: what is in
 * it, what is saved, and where the next save goes. No React in here; the hook
 * `useArticleAutosave` decides when.
 */
import {
  newDraftId,
  saveLocalDraft,
  type LocalArticleDraft,
} from '@/services/articles/local-drafts';
import { saveDraft, type DraftRef } from '@/services/articles/drafts';
import { dropPendingEdit, savePendingEdit } from '@/services/articles/pending-edits';
import type { SaveProblem } from '@/services/articles/save-problem';
import { writingMark, type WritingFields } from '@/services/articles/stored';
import type { ArticleResponseRef } from '@/services/articles/types';

/** The article the composer was opened on, when it was opened on one. */
export interface OpenedArticle extends DraftRef {
  published: boolean;
  /** What is stored for the author now: the draft, or the changes that wait for Update. */
  current: WritingFields;
  /** What readers are shown, for a published article. */
  live: WritingFields;
}

/** One piece of writing and where it has got to. It outlives the fields on the screen. */
export interface ArticleWork {
  /** Its name on this device. */
  id: string;
  ref: DraftRef | null;
  /** The mark of the text last seen on the account; null when there is none. */
  base: string | null;
  fields: WritingFields;
  /** The text as it was last saved, or as it was opened; see `textKey`. */
  savedKey: string;
  respondTo?: ArticleResponseRef;
  live: WritingFields | null;
  keepEarlier: boolean;
  /** Published or thrown away: nothing may save it again. */
  over: 'published' | 'discarded' | null;
}

const BLANK: WritingFields = {
  title: '',
  excerpt: '',
  coverImage: '',
  body: '',
  visibility: 'public',
};

const hasText = (f: WritingFields) =>
  [f.title, f.excerpt, f.coverImage, f.body].some(value => value.trim());

/** Who can read it counts as a change only once somebody else can: a draft is private whatever is chosen for later. */
const textKey = (fields: WritingFields, live: WritingFields | null) =>
  live ? `${fields.visibility}:${writingMark(fields)}` : writingMark(fields);

/** Whether readers of a published article would see something else after Update. */
export const differsFromLive = (fields: WritingFields, live: WritingFields) =>
  textKey(fields, live) !== textKey(live, live);

export const newWork = (over: Partial<ArticleWork> = {}): ArticleWork => ({
  id: newDraftId(),
  ref: null,
  base: null,
  fields: BLANK,
  savedKey: textKey(BLANK, null),
  live: null,
  keepEarlier: false,
  over: null,
  ...over,
});

export function openedWork(article: OpenedArticle): ArticleWork {
  return newWork({
    id: `article:${article.id}`,
    ref: { id: article.id, slug: article.slug },
    base: writingMark(article.current),
    fields: article.current,
    savedKey: textKey(article.current, article.published ? article.live : null),
    live: article.published ? article.live : null,
    keepEarlier: !article.published,
  });
}

export const deviceWork = (
  draft: LocalArticleDraft,
  live: WritingFields | null = null
): ArticleWork =>
  newWork({
    id: draft.id,
    ref: draft.article ? { id: draft.article.id, slug: draft.article.slug } : null,
    base: draft.article?.base ?? null,
    fields: draft,
    // Nothing on this device has reached the account yet, so it is due a save.
    savedKey: '',
    live,
  });

export function isUnsaved(work: ArticleWork): boolean {
  if (work.over || textKey(work.fields, work.live) === work.savedKey) {
    return false;
  }
  return !!work.ref || hasText(work.fields);
}

export function keepOnDevice(ownerId: string, work: ArticleWork): boolean {
  const { title, excerpt, coverImage, body, visibility } = work.fields;
  return saveLocalDraft(ownerId, {
    id: work.id,
    title,
    excerpt,
    coverImage,
    body,
    visibility,
    updatedAt: Date.now(),
    ...(work.ref ? { article: { ...work.ref, base: work.base, published: !!work.live } } : {}),
  });
}

/** Send one piece of writing to the account. Resolves to null when it is there. */
export async function sendToAccount(
  ownerId: string,
  work: ArticleWork
): Promise<SaveProblem | null> {
  const { fields } = work;
  const key = textKey(fields, work.live);
  if (work.live && work.ref && !differsFromLive(fields, work.live)) {
    // Changed back to what readers have: there is nothing left to wait.
    if (!(await dropPendingEdit(work.ref.id))) {
      return 'failed';
    }
    work.base = null;
  } else {
    const result =
      work.live && work.ref
        ? await savePendingEdit(ownerId, work.ref, fields, work.base)
        : await saveDraft(ownerId, fields, {
            ref: work.ref,
            base: work.base,
            respondTo: work.respondTo,
            keepEarlier: work.keepEarlier,
          });
    if (!result.success) {
      return result.problem;
    }
    work.ref = result.ref;
    work.base = result.mark;
    work.keepEarlier = false;
  }
  work.savedKey = key;
  return null;
}
