'use client';

import { useState, type RefObject } from 'react';
import { CHART_TEMPLATE, figureMarkdown, insertBlock } from '@bitbaum/writingkit';
import type { StockImage } from '@/services/images/types';
import type { ArticleMediaPlan } from '@/services/cat/writing-types';
import type { VisualEditorHandle } from '@/components/articles/useVisualEditor';

/**
 * Pictures and charts in the composer: which picker is open (cover or
 * inline), Cat's picture idea that seeded it, and where a chosen block lands
 * — at Cat's spot, else at the caret, always on its own paragraph.
 */
export function useArticleImages({
  body,
  setBody,
  setCoverImage,
  bodyRef,
  visualRef,
  onWrite,
}: {
  body: string;
  setBody: (value: string) => void;
  setCoverImage: (value: string) => void;
  bodyRef: RefObject<HTMLTextAreaElement | null>;
  visualRef: RefObject<VisualEditorHandle | null>;
  onWrite: () => void;
}) {
  // Which target the image picker is open for (null = closed).
  const [imagePicker, setImagePickerState] = useState<null | 'cover' | 'inline'>(null);
  // Cat's picture idea seeds the picker; an inline idea also names the spot.
  const [pictureIdea, setPictureIdea] = useState<{
    plan: ArticleMediaPlan;
    target: 'cover' | 'inline';
    /** The text Cat's spot was measured in; once it changes, the caret decides. */
    bodyThen: string;
  } | null>(null);
  const setImagePicker = (next: null | 'cover' | 'inline') => {
    setImagePickerState(next);
    setPictureIdea(null);
  };

  /** A block (picture, chart) on its own paragraph: at Cat's spot, else at the caret. */
  function insertBodyBlock(snippet: string, at?: number | null) {
    const el = bodyRef.current;
    if (!el && visualRef.current && (at === null || at === undefined)) {
      // The visual editor knows which paragraph the writer was in.
      visualRef.current.insertMarkdown(snippet);
      onWrite();
      return;
    }
    const start = at ?? el?.selectionStart ?? body.length;
    const end = at ?? el?.selectionEnd ?? body.length;
    const edit = insertBlock(body, start, end, snippet);
    setBody(edit.text);
    onWrite();
    requestAnimationFrame(() => {
      bodyRef.current?.focus({ preventScroll: true });
      bodyRef.current?.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  }

  function pickImage(img: StockImage) {
    if (imagePicker === 'cover') {
      setCoverImage(img.fullUrl);
    } else if (imagePicker === 'inline') {
      // A figure carries its credit: Openverse photos are free, not anonymous.
      // Your own upload or generation needs no credit line.
      insertBodyBlock(
        img.creator
          ? figureMarkdown({
              alt: img.title,
              src: img.fullUrl,
              credit: img.creator,
              license: img.license.toUpperCase(),
            })
          : `![${img.title.replace(/[[\]]/g, '')}](${img.fullUrl})`,
        pictureIdea?.target === 'inline' && pictureIdea.bodyThen === body
          ? pictureIdea.plan.at
          : null
      );
    }
    setImagePicker(null);
  }

  function findPicture(target: 'cover' | 'inline', plan: ArticleMediaPlan) {
    setImagePickerState(target);
    setPictureIdea({ plan, target, bodyThen: body });
  }

  return {
    imagePicker,
    setImagePicker,
    pictureIdea,
    pickImage,
    findPicture,
    insertChart: () => insertBodyBlock(CHART_TEMPLATE),
  };
}
