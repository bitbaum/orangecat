'use client';

import EditableText, { type CaretRequest, type EditableTextHandlers } from './EditableText';
import { isListBlock, type ListBlock, type TextBlock } from './block-edits';

const TEXT_LOOK: Record<TextBlock['type'], { label: string; hint: string; className: string }> = {
  paragraph: {
    label: 'Paragraph',
    hint: 'Write here, or type / to add a heading, photo, chart, or numbers…',
    className: 'text-base leading-7 text-fg-primary',
  },
  h2: {
    label: 'Heading',
    hint: 'Section heading',
    className: 'mt-4 font-heading text-2xl font-semibold leading-tight text-fg-primary',
  },
  h3: {
    label: 'Subheading',
    hint: 'Subheading',
    className: 'mt-3 font-heading text-xl font-semibold leading-snug text-fg-primary',
  },
  blockquote: {
    label: 'Quote',
    hint: 'Quote…',
    className: 'border-l-2 border-strong pl-4 text-base italic leading-7 text-fg-secondary',
  },
  pullquote: {
    label: 'Pull quote',
    hint: 'Highlight one memorable line…',
    className:
      'border-y border-subtle py-4 text-center font-heading text-xl font-medium leading-snug text-fg-primary',
  },
};

/** A block made of text: one editable line, or one for each line of a list. */
export default function WrittenBlock({
  block,
  disabled,
  caretFor,
  handlersFor,
}: {
  block: TextBlock | ListBlock;
  disabled?: boolean;
  caretFor: (id: string, item?: number) => CaretRequest | null;
  handlersFor: (id: string, item?: number) => EditableTextHandlers;
}) {
  if (!isListBlock(block)) {
    const look = TEXT_LOOK[block.type];
    return (
      <EditableText
        text={block.text}
        blockId={block.id}
        label={look.label}
        placeholder={look.hint}
        className={look.className}
        disabled={disabled}
        caret={caretFor(block.id)}
        handlers={handlersFor(block.id)}
      />
    );
  }
  return (
    <div className="space-y-1.5 pl-2">
      {block.items.map((text, item) => (
        <div key={item} className="flex items-start gap-2">
          <span
            aria-hidden="true"
            className="w-5 shrink-0 text-right text-sm leading-7 text-fg-tertiary"
          >
            {block.type === 'ol' ? `${item + 1}.` : '•'}
          </span>
          <EditableText
            text={text}
            blockId={block.id}
            item={item}
            label={`List item ${item + 1}`}
            placeholder="List item…"
            className="text-base leading-7 text-fg-primary"
            disabled={disabled}
            caret={caretFor(block.id, item)}
            handlers={handlersFor(block.id, item)}
          />
        </div>
      ))}
    </div>
  );
}
