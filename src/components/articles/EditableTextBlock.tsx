'use client';

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import {
  domNodeToInlineMarkdown,
  inlineMarkdownToHtml,
  type InsertBlockKind,
  type RichBlock,
} from './rich-blocks';

export type { InsertBlockKind };

/**
 * Inline editable surface for paragraphs, headings, quotes and pull quotes.
 * Formats visually with bold/italic/links (no raw Markdown syntax shown) and
 * transforms leading shortcuts (`## `, `> `, `- `, `1. `, `/`) cleanly.
 */
export default function EditableTextBlock({
  block,
  disabled,
  autoFocus,
  onFocus,
  onUpdate,
  onEnter,
  onBackspaceEmpty,
  onTransform,
  onSlash,
  onPasteMarkdown,
}: {
  block: Extract<RichBlock, { type: 'paragraph' | 'h2' | 'h3' | 'blockquote' | 'pullquote' }>;
  disabled?: boolean;
  autoFocus?: boolean;
  onFocus: () => void;
  onUpdate: (text: string) => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onTransform: (kind: InsertBlockKind, rest: string) => void;
  onSlash: () => void;
  onPasteMarkdown: (md: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastSynced = useRef<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || lastSynced.current === block.text) {
      return;
    }
    el.innerHTML = inlineMarkdownToHtml(block.text);
    lastSynced.current = block.text;
  }, [block.text]);

  useEffect(() => {
    if (autoFocus && ref.current) {
      ref.current.focus();
    }
  }, [autoFocus]);

  function handleInput() {
    const el = ref.current;
    if (!el) {
      return;
    }
    const rawText = el.textContent ?? '';
    if (block.type === 'paragraph') {
      if (rawText === '/') {
        el.textContent = '';
        lastSynced.current = '';
        onUpdate('');
        onSlash();
        return;
      }
      const shortcuts: Array<[RegExp, InsertBlockKind]> = [
        [/^##\s+(.*)$/, 'h2'],
        [/^###\s+(.*)$/, 'h3'],
        [/^>>\s+(.*)$/, 'pullquote'],
        [/^>\s+(.*)$/, 'blockquote'],
        [/^-\s+(.*)$/, 'ul'],
        [/^1\.\s+(.*)$/, 'ol'],
        [/^---$/, 'hr'],
      ];
      for (const [pattern, kind] of shortcuts) {
        const m = rawText.match(pattern);
        if (m) {
          onTransform(kind, m[1] ?? '');
          return;
        }
      }
    }
    const md = domNodeToInlineMarkdown(el).replace(/\n+$/, '');
    lastSynced.current = md;
    onUpdate(md);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onEnter();
      return;
    }
    if (e.key === 'Backspace' && !(ref.current?.textContent ?? '').trim()) {
      e.preventDefault();
      onBackspaceEmpty();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      document.execCommand('bold');
      handleInput();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      document.execCommand('italic');
      handleInput();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const url = window.prompt('Link URL (https://… or /path):');
      if (url && /^(https?:\/\/|\/(?!\/))/i.test(url.trim())) {
        document.execCommand('createLink', false, url.trim());
        handleInput();
      }
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLDivElement>) {
    const plain = e.clipboardData.getData('text/plain');
    if (plain.includes('\n\n') || /^(## |### |```|> |- |\d+\. )/m.test(plain)) {
      e.preventDefault();
      onPasteMarkdown(plain);
    }
  }

  const placeholder =
    block.type === 'h2'
      ? 'Section heading'
      : block.type === 'h3'
        ? 'Subheading'
        : block.type === 'blockquote'
          ? 'Quote…'
          : block.type === 'pullquote'
            ? 'Highlight one memorable line…'
            : 'Write here, or type / to add a heading, photo, chart, or numbers…';

  return (
    <div
      ref={ref}
      contentEditable={!disabled}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={block.type === 'paragraph' ? 'Paragraph' : block.type}
      data-placeholder={placeholder}
      onFocus={onFocus}
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      className={cn(
        'min-h-[1.75rem] w-full break-words bg-transparent outline-none',
        'empty:before:pointer-events-none empty:before:text-fg-tertiary empty:before:content-[attr(data-placeholder)]',
        '[&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-surface-raised [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em]',
        block.type === 'h2' &&
          'mt-4 font-heading text-2xl font-semibold leading-tight text-fg-primary',
        block.type === 'h3' &&
          'mt-3 font-heading text-xl font-semibold leading-snug text-fg-primary',
        block.type === 'paragraph' && 'text-base leading-7 text-fg-primary',
        block.type === 'blockquote' &&
          'border-l-2 border-strong pl-4 text-base italic leading-7 text-fg-secondary',
        block.type === 'pullquote' &&
          'border-y border-subtle py-4 text-center font-heading text-xl font-medium leading-snug text-fg-primary'
      )}
    />
  );
}
