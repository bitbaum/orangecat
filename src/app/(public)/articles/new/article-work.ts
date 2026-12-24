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
import {
  dropPendingEdit,
  savePendingEdit,
  type PendingSave,
} from '@/services/articles/pending-edits';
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
  /** Marks of the saves begun since the last one that was answered; any of them may have arrived. */
  tried: string[];
  /** The article this one answers. It belongs to the piece, not to the page it is open on. */
  respondTo?: ArticleResponseRef;
  /** Brought back from this device, and not begun on the page that is open. */
  fromDevice: boolean;
  live: WritingFields | null;
  keepEarlier: boolean;
  /** Published or thrown away: nothing may save it again. */
  over: 'published' | 'discarded' | null;
}

/** Enough for a long time without an answer, and a small part of the device's room. */
const TRIES_KEPT = 200;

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

/** Whether these words are what the page was opened with, so there is nothing to choose between. */
export const sameWriting = (
  fields: WritingFields,
  { current, live, published }: Pick<OpenedArticle, 'current' | 'live' | 'published'>,
  liveNow: WritingFields = live
) =>
  textKey(fields, published ? live : null) === textKey(current, published ? live : null) &&
  textKey(liveNow, live) === textKey(live, live);

export const newWork = (over: Partial<ArticleWork> = {}): ArticleWork => ({
  id: newDraftId(),
  ref: null,
  base: null,
  fields: BLANK,
  savedKey: textKey(BLANK, null),
  tried: [],
  fromDevice: false,
  live: null,
  keepEarlier: false,
  over: null,
  ...over,
});

/** Six letters and digits, always the same for one piece: the end of its address. */
function tokenOf(id: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(36).padStart(6, '0').slice(-6);
}

export function openedWork(article: OpenedArticle): ArticleWork {
  return newWork({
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
    // The copy is made just before the page closes, and the save sent with it
    // may have arrived although nobody was left to hear it.
    tried: [...(Array.isArray(draft.tried) ? draft.tried : []), writingMark(draft)],
    respondTo: draft.respondTo,
    fromDevice: true,
    live,
    // What the account has may be newer than this copy: keep it as a version.
    keepEarlier: !!draft.article,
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
    tried: work.tried,
    ...(work.respondTo ? { respondTo: work.respondTo } : {}),
    ...(work.ref ? { article: { ...work.ref, base: work.base, published: !!work.live } } : {}),
  });
}

/** Send one piece of writing to the account. Resolves to null when it is there. */
export async function sendToAccount(
  ownerId: string,
  work: ArticleWork
): Promise<SaveProblem | null> {
  const { fields } = work;
  let key = textKey(fields, work.live);
  const seen = [work.base, ...work.tried];
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    work.tried = [...new Set([...work.tried, writingMark(fields)])].slice(-TRIES_KEPT);
  }
  if (work.live && work.ref && !differsFromLive(fields, work.live)) {
    // Changed back to what readers have: there is nothing left to wait.
    if (!(await dropPendingEdit(ownerId, work.ref.id, seen))) {
      return 'failed';
    }
    work.base = null;
  } else {
    // A copy brought back replaces text the writer may never have seen here, so
    // for that one save nothing counts as seen and what was there is kept.
    let result: PendingSave | null =
      work.live && work.ref
        ? await savePendingEdit(ownerId, work.ref, fields, work.keepEarlier ? [] : seen)
        : null;
    if (result && 'withdrawn' in result) {
      // No longer an article with readers: these words are a draft now.
      work.base = work.live ? writingMark(work.live) : null;
      work.live = null;
      key = textKey(fields, null);
      result = null;
    }
    result ??= await saveDraft(ownerId, fields, {
      ref: work.ref,
      base: work.base,
      tried: seen.filter(mark => mark !== null),
      token: tokenOf(work.id),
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
  work.tried = [];
  return null;
}
