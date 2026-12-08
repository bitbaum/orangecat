'use client';

import {
  BarChart3,
  Bold,
  ChevronDown,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Sparkles,
} from 'lucide-react';
import type { InsertBlockKind } from './EditableTextBlock';

interface VisualEditorToolbarProps {
  disabled?: boolean;
  onInline: (cmd: 'bold' | 'italic' | 'link') => void;
  onInsert: (kind: InsertBlockKind) => void;
  onRequestImage?: () => void;
}

const toolBtn =
  'flex min-h-11 min-w-11 items-center justify-center rounded-md text-fg-secondary transition-colors hover:bg-surface-raised hover:text-fg-primary disabled:opacity-40';

/** Responsive visual formatting & block-insertion toolbar (6-col grid on phone, single row on desktop). */
export default function VisualEditorToolbar({
  disabled,
  onInline,
  onInsert,
  onRequestImage,
}: VisualEditorToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Visual editor tools"
      className="grid grid-cols-6 gap-0.5 border-b border-subtle bg-surface-raised/30 p-1 sm:flex sm:items-center"
    >
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onMouseDown={e => {
          e.preventDefault();
          onInline('bold');
        }}
        title="Bold (⌘B)"
        aria-label="Bold"
      >
        <Bold className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onMouseDown={e => {
          e.preventDefault();
          onInline('italic');
        }}
        title="Italic (⌘I)"
        aria-label="Italic"
      >
        <Italic className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onMouseDown={e => {
          e.preventDefault();
          onInline('link');
        }}
        title="Link (⌘K)"
        aria-label="Link"
      >
        <Link2 className="h-4 w-4" />
      </button>
      <span
        className="mx-1 hidden h-5 w-px shrink-0 bg-subtle sm:inline-block"
        aria-hidden="true"
      />
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('h2')}
        title="Add section heading"
        aria-label="Add heading"
      >
        <Heading2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('h3')}
        title="Add subheading"
        aria-label="Add subheading"
      >
        <Heading3 className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('blockquote')}
        title="Add quote"
        aria-label="Add quote"
      >
        <Quote className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('ul')}
        title="Add bullet list"
        aria-label="Add bullet list"
      >
        <List className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('ol')}
        title="Add numbered list"
        aria-label="Add numbered list"
      >
        <ListOrdered className="h-4 w-4" />
      </button>
      <span
        className="mx-1 hidden h-5 w-px shrink-0 bg-subtle sm:inline-block"
        aria-hidden="true"
      />
      {onRequestImage && (
        <button
          type="button"
          className={toolBtn}
          disabled={disabled}
          onClick={onRequestImage}
          title="Add photo"
          aria-label="Add photo"
        >
          <ImagePlus className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('stats')}
        title="Add key numbers strip"
        aria-label="Add key numbers strip"
      >
        <Sparkles className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('chart')}
        title="Add live chart"
        aria-label="Add live chart"
      >
        <BarChart3 className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={toolBtn}
        disabled={disabled}
        onClick={() => onInsert('deep')}
        title="Add collapsible Under the hood section"
        aria-label="Add collapsible section"
      >
        <ChevronDown className="h-4 w-4" />
      </button>
    </div>
  );
}
