'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  deleteLocalDraft,
  hasOlderDeviceDrafts,
  listLocalDrafts,
  recoverOlderDeviceDrafts,
  type LocalArticleDraft,
} from '@/services/articles/local-drafts';
import { dropPendingEdit } from '@/services/articles/pending-edits';
import type { SaveProblem } from '@/services/articles/save-problem';
import { writingMark, type WritingFields } from '@/services/articles/stored';
import type { ArticleResponseRef } from '@/services/articles/types';
import { deleteArticle } from '@/services/articles/update';
import { readLatestWriting } from '@/services/articles/latest';
import {
  deviceWork,
  differsFromLive,
  isUnsaved,
  keepOnDevice,
  newWork,
  openedWork,
  sameWriting,
  sendToAccount,
  type ArticleWork,
  type OpenedArticle,
} from './article-work';

const AUTOSAVE_AFTER_MS = 1200;
/** Somebody who types without a pause is saved this often all the same. */
const AUTOSAVE_AT_LEAST_MS = 15_000;
const RETRY_AFTER_MS = 15_000;

/** What the editor says about the writing in it. `onDevice`: a copy is kept here meanwhile. */
export type SaveStatus =
  { state: 'idle' | 'saving' | 'saved' } | { state: SaveProblem; onDevice: boolean };

/**
 * Everything written is saved by itself. On the account, as a draft only the
 * writer can read, or, for a published article, as changes that wait for
 * Update. On this device only when the account cannot be reached, and from
 * there it goes to the account as soon as it can.
 */
export function useArticleAutosave({
  ownerId,
  opened,
  fields,
  setFields,
  respondTo,
  restoreLatest = true,
}: {
  ownerId: string;
  opened?: OpenedArticle;
  fields: WritingFields;
  setFields: (fields: WritingFields) => void;
  respondTo?: ArticleResponseRef;
  /** Off when the composer opens with an article brought over from elsewhere. */
  restoreLatest?: boolean;
}) {
  const { title, excerpt, coverImage, body, visibility } = fields;
  const [first] = useState(() => (opened ? openedWork(opened) : newWork()));
  const work = useRef<ArticleWork>(first);
  const mounted = useRef(true);
  const paused = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const unsavedSince = useRef<number | null>(null);
  /** The piece on the screen, for what is drawn; `work` is the same one for what runs later. */
  const [current, setCurrent] = useState(first);
  const [status, setStatus] = useState<SaveStatus>({ state: 'idle' });
  /** Raised when a save arrives and the words have changed meanwhile, to look again. */
  const [recheck, setRecheck] = useState(0);
  const [deviceDrafts, setDeviceDrafts] = useState<LocalArticleDraft[]>([]);
  const [otherCopy, setOtherCopy] = useState<LocalArticleDraft | null>(null);
  const [hasOlderDrafts, setHasOlderDrafts] = useState(false);

  const listDevice = useCallback(
    () => setDeviceDrafts(listLocalDrafts(ownerId).filter(d => d.id !== work.current.id)),
    [ownerId]
  );

  /** Save this piece after whatever is being saved now. True when the account has it. */
  const send = useCallback(
    (piece: ArticleWork): Promise<boolean> => {
      const report = (next: SaveStatus) => {
        if (mounted.current && work.current === piece) {
          setStatus(next);
        }
      };
      const run = async () => {
        if (!isUnsaved(piece)) {
          return true;
        }
        const problem = await sendToAccount(ownerId, piece);
        if (piece.over === 'discarded') {
          // Thrown away while it was on its way: take it back.
          if (piece.ref && !piece.live) {
            await deleteArticle(piece.ref.id);
          }
          return false;
        }
        if (problem) {
          report({ state: problem, onDevice: keepOnDevice(ownerId, piece) });
          return false;
        }
        deleteLocalDraft(ownerId, piece.id);
        if (mounted.current) {
          listDevice();
        }
        // Words typed while it was being saved are not saved yet.
        const more = isUnsaved(piece);
        report({ state: more ? 'saving' : 'saved' });
        if (more && mounted.current) {
          setRecheck(count => count + 1);
        }
        return true;
      };
      const next = queue.current.then(run, run);
      queue.current = next.catch(() => undefined);
      return next;
    },
    [ownerId, listDevice]
  );

  const show = useCallback(
    (piece: ArticleWork) => {
      work.current = piece;
      unsavedSince.current = null;
      setCurrent(piece);
      setStatus({ state: 'idle' });
      setFields(piece.fields);
      listDevice();
    },
    [setFields, listDevice]
  );

  // Offer back, once, what this device could not send before.
  useEffect(() => {
    const kept = listLocalDrafts(ownerId);
    if (!opened) {
      setHasOlderDrafts(hasOlderDeviceDrafts());
      const drafts = kept.filter(d => !d.article?.published);
      const latest = restoreLatest ? drafts.shift() : undefined;
      if (latest) {
        show(deviceWork(latest));
      } else {
        listDevice();
      }
      // The others go to the account too, without waiting to be opened.
      drafts
        .map(draft => deviceWork(draft))
        .filter(isUnsaved)
        .forEach(piece => void send(piece));
      return;
    }
    const copies = kept.filter(d => d.article?.id === opened.id);
    const newer = copies.filter(copy => !sameWriting(copy, opened));
    copies
      .filter(copy => !newer.includes(copy))
      .forEach(copy => deleteLocalDraft(ownerId, copy.id));
    const { base, live } = work.current;
    const next = newer.find(
      ({ article, tried }) => article?.base === base || (!!base && !!tried?.includes(base))
    );
    if (next) {
      show(deviceWork(next, live));
      return;
    }
    if (newer[0]) {
      setOtherCopy(newer[0]);
    }
    // The browser's Back button brings this page as it was before the last saves.
    const piece = work.current;
    void readLatestWriting(opened.id, opened.published).then(latest => {
      const now = latest && openedWork({ ...opened, ...latest });
      const untouched = work.current === piece && !isUnsaved(piece) && !paused.current;
      if (now && mounted.current && untouched && !sameWriting(now.fields, opened, latest.live)) {
        show(now);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the article it opened on
  }, []);

  // Keep the latest edit at hand for a page that closes before the next save.
  useLayoutEffect(() => {
    work.current.fields = { title, excerpt, coverImage, body, visibility };
    if (opened || !work.current.fromDevice) {
      work.current.respondTo = respondTo;
    }
  }, [title, excerpt, coverImage, body, visibility, respondTo, opened, current]);

  const saveNow = useCallback(() => {
    const piece = work.current;
    if (!isUnsaved(piece)) {
      return queue.current.then(() => !isUnsaved(piece));
    }
    unsavedSince.current = null;
    return send(piece);
  }, [send]);

  useEffect(() => {
    if (paused.current) {
      return;
    }
    if (!isUnsaved(work.current)) {
      // Typed and taken back: what is on the account is what is on the screen.
      const state = work.current.ref ? 'saved' : 'idle';
      setStatus(now => (now.state === 'idle' ? now : { state }));
      return;
    }
    // A failure stays in sight until a save goes through.
    setStatus(now => ('onDevice' in now ? now : { state: 'saving' }));
    unsavedSince.current ??= Date.now();
    const longest = unsavedSince.current + AUTOSAVE_AT_LEAST_MS - Date.now();
    const timer = setTimeout(
      () => {
        // Publishing may have begun since; a draft saved now would come after it.
        if (!paused.current) {
          void saveNow();
        }
      },
      Math.min(AUTOSAVE_AFTER_MS, Math.max(0, longest))
    );
    return () => clearTimeout(timer);
  }, [title, excerpt, coverImage, body, visibility, current, recheck, saveNow]);

  const failing = 'onDevice' in status;
  const live = current.live;
  useEffect(() => {
    if (!failing) {
      return;
    }
    const retry = () => {
      if (!paused.current) {
        void saveNow();
      }
    };
    const timer = setInterval(retry, RETRY_AFTER_MS);
    window.addEventListener('online', retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [failing, saveNow]);

  // Closing, reloading or leaving the page: a save may not finish in time, so
  // the device keeps a copy first. The copy goes away when the save arrives.
  useEffect(() => {
    mounted.current = true;
    const secure = () => {
      if (!isUnsaved(work.current)) {
        return false;
      }
      keepOnDevice(ownerId, work.current);
      if (!paused.current) {
        void saveNow();
      }
      return true;
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        secure();
      }
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (secure()) {
        event.preventDefault();
      }
    };
    window.addEventListener('pagehide', secure);
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      mounted.current = false;
      secure();
      window.removeEventListener('pagehide', secure);
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [ownerId, saveNow]);

  /** Make sure the writing on the screen is kept before something takes its place. */
  function setAside(): boolean {
    const piece = work.current;
    if (!isUnsaved(piece)) {
      return true;
    }
    if (!keepOnDevice(ownerId, piece)) {
      setStatus({ state: 'failed', onDevice: false });
      return false;
    }
    void send(piece);
    return true;
  }

  function startNewDraft() {
    if (!setAside()) {
      return false;
    }
    show(newWork());
    return true;
  }

  function loadDraft(draft: LocalArticleDraft) {
    if (!listLocalDrafts(ownerId).some(kept => kept.id === draft.id)) {
      // It reached the account since the list was drawn, and is listed there.
      listDevice();
      return false;
    }
    if (!setAside()) {
      return false;
    }
    show(deviceWork(draft));
    return true;
  }

  function deleteDeviceDraft(id: string) {
    const deleted = deleteLocalDraft(ownerId, id);
    listDevice();
    return deleted;
  }

  /** Throw the current draft away, here and on the account. */
  function discardCurrentDraft(): boolean | Promise<boolean> {
    const piece = work.current;
    if (!deleteLocalDraft(ownerId, piece.id)) {
      setStatus({ state: 'failed', onDevice: false });
      return false;
    }
    piece.over = 'discarded';
    if (!piece.ref) {
      show(newWork());
      return true;
    }
    return deleteArticle(piece.ref.id).then(result => {
      if (result.success) {
        show(newWork());
      } else {
        piece.over = null;
      }
      return result.success;
    });
  }

  function recoverOlderDrafts() {
    if (!recoverOlderDeviceDrafts(ownerId)) {
      setStatus({ state: 'failed', onDevice: false });
      return;
    }
    setHasOlderDrafts(hasOlderDeviceDrafts());
    listDevice();
  }

  return {
    draftId: current.id,
    status,
    /** The article this piece answers. */
    respondTo: !opened && current.fromDevice ? current.respondTo : respondTo,
    /** Leaving now would leave words behind that the account does not have, and saving fails. */
    warnsBeforeLeaving: () => failing && isUnsaved(work.current),
    saveNow,
    /** A published article with changes its readers do not have yet. */
    pending: !!live && differsFromLive(fields, live),
    /** Back to what readers have; the next save forgets the changes. */
    dropChanges: () => live && setFields(live),
    /** The draft's row on the account, once it has one. */
    savedRef: () => work.current.ref,
    /** Forget the changes that waited for Update: readers have them now. */
    settlePending: (articleId: string) => {
      const { base, tried, fields: published } = work.current;
      return dropPendingEdit(ownerId, articleId, [base, ...tried, writingMark(published)]);
    },
    /** Hold autosave and let a running save finish, before publishing. */
    hold: async () => {
      paused.current = true;
      await queue.current;
      return work.current.ref;
    },
    release: () => {
      paused.current = false;
      void saveNow();
    },
    /** It is published: no copy of it may come back as a draft. */
    completeDraft: () => {
      work.current.over = 'published';
      deleteLocalDraft(ownerId, work.current.id);
    },
    startNewDraft,
    loadDraft,
    discardCurrentDraft,
    deviceDrafts,
    deleteDeviceDraft,
    hasOlderDrafts,
    recoverOlderDrafts,
    /** A copy on this device that does not follow from the text that was opened. */
    otherCopy,
    takeOtherCopy: () => {
      if (otherCopy && setAside()) {
        const { ref, base } = work.current;
        show({ ...deviceWork(otherCopy, live), ref, base, keepEarlier: true });
        setOtherCopy(null);
      }
    },
    deleteOtherCopy: () => {
      if (otherCopy && deleteLocalDraft(ownerId, otherCopy.id)) {
        setOtherCopy(null);
      }
    },
  };
}
