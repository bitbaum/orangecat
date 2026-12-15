'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { ARTICLE_COPY } from '@/config/articles';
import { narrowChange, replaceRange, type NarrowedChange } from '@/lib/longform/passages';
import { instructArticleEdit } from '@/services/articles/ai-client';
import { updateArticle } from '@/services/articles/update';
import { timelineService } from '@/services/timeline';
import type { Article } from '@/services/articles/types';
import {
  ARTICLE_EVENTS,
  anchorOf,
  onScreenTexts,
  selectedTexts,
  targetFromTexts,
  type ApplySuggestionDetail,
  type ChangeTarget,
  type SuggestionAnchor,
} from './article-change';
import { API_ROUTES } from '@/config/api-routes';

/** An invited reader cannot write to a draft themselves; the server does it once the key matches. */
async function sendInviteNote(
  slug: string,
  invite: string,
  note: string,
  anchor: SuggestionAnchor
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch(API_ROUTES.ARTICLES.INVITE_NOTES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, invite, note, ...anchor }),
    });
    const json = await res.json().catch(() => null);
    return res.ok && json?.success
      ? { success: true }
      : { success: false, error: json?.error?.message };
  } catch {
    return { success: false };
  }
}

export type ChangeArticle = Pick<
  Article,
  'id' | 'slug' | 'title' | 'body' | 'excerpt' | 'coverImage' | 'visibility' | 'respondTo'
>;

export type ChangePhase =
  | { at: 'ask' }
  | { at: 'working' }
  | { at: 'proposal'; change: NarrowedChange }
  | { at: 'done'; undo: string | null; note: string };

/** A selection made just before the button was pressed still counts: pressing can clear it. */
const SELECTION_GRACE_MS = 5000;

/**
 * What "Change this" on the reading page does, without what it looks like:
 * which part is meant, asking Cat or sending the suggestion, saving and undoing.
 */
export function useArticleChange(
  article: ChangeArticle,
  mode: 'author' | 'reader',
  /** The key of the invite link an invited reader of a draft came through. */
  invite?: string
) {
  const copy = ARTICLE_COPY.change;
  const words = copy[mode];
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<ChangeTarget | null>(null);
  const [instruction, setInstruction] = useState('');
  const [phase, setPhase] = useState<ChangePhase>({ at: 'ask' });
  const [error, setError] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const lastSelection = useRef<{ texts: string[]; at: number } | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const onSelection = () => {
      const texts = selectedTexts();
      if (texts.length > 0) {
        lastSelection.current = { texts, at: Date.now() };
      }
      setHasSelection(texts.length > 0);
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const start = useCallback(
    (preset?: { target: ChangeTarget | null; instruction: string }) => {
      const recent = lastSelection.current;
      const texts =
        recent && Date.now() - recent.at < SELECTION_GRACE_MS ? recent.texts : onScreenTexts();
      setTarget(preset ? preset.target : targetFromTexts(article.body, texts));
      setInstruction(preset?.instruction ?? '');
      setPhase({ at: 'ask' });
      setError(preset && !preset.target ? copy.gone : null);
      setOpen(true);
    },
    [article.body, copy.gone]
  );

  // The author picked a reader's suggestion in the discussion: same panel,
  // aimed at the part the reader chose, with their note as the instruction.
  useEffect(() => {
    if (mode !== 'author') {
      return;
    }
    const onApply = (event: Event) => {
      const detail = (event as CustomEvent<ApplySuggestionDetail>).detail;
      start({
        target: targetFromTexts(article.body, detail.anchors),
        instruction: detail.note,
      });
    };
    window.addEventListener(ARTICLE_EVENTS.applySuggestion, onApply);
    return () => window.removeEventListener(ARTICLE_EVENTS.applySuggestion, onApply);
  }, [article.body, mode, start]);

  const close = useCallback(() => {
    request.current?.abort();
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  async function save(body: string) {
    return updateArticle(
      { id: article.id, slug: article.slug },
      {
        title: article.title,
        body,
        excerpt: article.excerpt,
        coverImage: article.coverImage,
        visibility: article.visibility,
        respondTo: article.respondTo,
      }
    );
  }

  async function ask() {
    if (!target || !instruction.trim()) {
      return;
    }
    setError(null);
    setPhase({ at: 'working' });
    if (mode === 'reader') {
      if (!user) {
        return;
      }
      const result = invite
        ? await sendInviteNote(article.slug, invite, instruction.trim(), anchorOf(target))
        : await timelineService.createEvent({
            eventType: 'status_update',
            actorId: user.id,
            subjectType: 'profile',
            subjectId: user.id,
            title: instruction.trim().slice(0, 140),
            description: instruction.trim(),
            visibility: 'public',
            metadata: { is_user_post: true, is_reply: true, article_suggestion: anchorOf(target) },
            parentEventId: article.id,
          });
      if (!result.success) {
        setError(result.error ?? 'Your suggestion could not be sent. Try again.');
        setPhase({ at: 'ask' });
        return;
      }
      window.dispatchEvent(new Event(ARTICLE_EVENTS.discussionChanged));
      setPhase({ at: 'done', undo: null, note: invite ? copy.reader.sentDraft : copy.reader.sent });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    try {
      const after = await instructArticleEdit(
        { text: target.before, instruction: instruction.trim(), title: article.title },
        controller.signal
      );
      if (controller.signal.aborted) {
        return;
      }
      const change = narrowChange(target.before, after);
      if (!change) {
        setError(copy.nothing);
        setPhase({ at: 'ask' });
        return;
      }
      setPhase({ at: 'proposal', change });
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Cat could not do that. Try again.');
        setPhase({ at: 'ask' });
      }
    }
  }

  async function accept(change: NarrowedChange, after: string) {
    if (!target) {
      return;
    }
    const range = {
      start: target.range.start + change.start,
      end: target.range.start + change.end,
    };
    const next = replaceRange(article.body, range, change.before, after);
    if (next === null) {
      setError(copy.moved);
      setPhase({ at: 'ask' });
      return;
    }
    setPhase({ at: 'working' });
    const result = await save(next);
    if (!result.success) {
      setError(result.error);
      setPhase({ at: 'proposal', change });
      return;
    }
    setPhase({ at: 'done', undo: article.body, note: copy.author.saved });
    router.refresh();
  }

  async function undo(previous: string) {
    setPhase({ at: 'working' });
    const result = await save(previous);
    if (!result.success) {
      setError(result.error);
      setPhase({ at: 'done', undo: previous, note: copy.author.saved });
      return;
    }
    setPhase({ at: 'done', undo: null, note: copy.author.undone });
    router.refresh();
  }

  return {
    copy,
    words,
    user,
    open,
    target,
    instruction,
    setInstruction,
    phase,
    setPhase,
    error,
    hasSelection,
    start,
    close,
    ask,
    accept,
    undo,
    cancel: () => {
      request.current?.abort();
      setPhase({ at: 'ask' });
    },
  };
}
