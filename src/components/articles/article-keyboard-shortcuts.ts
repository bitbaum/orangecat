import type { KeyboardEvent } from 'react';
import type { MarkdownActions } from './useMarkdownTextarea';

/** Bold, italic and link in the Markdown text area; the visual editor has its own. */
export function handleArticleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>, md: MarkdownActions) {
  if (!(e.metaKey || e.ctrlKey)) {
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'b') {
    e.preventDefault();
    md.wrap('**', '**', 'bold');
  } else if (k === 'i') {
    e.preventDefault();
    md.wrap('*', '*', 'italic');
  } else if (k === 'k') {
    e.preventDefault();
    md.insertLink();
  }
}
