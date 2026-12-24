'use client';

import { Fragment } from 'react';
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
  Pilcrow,
  Quote,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ConvertKind } from './block-edits';
import type { InsertBlockKind, RichBlock } from './rich-blocks';

interface Tool {
  label: string;
  title?: string;
  Icon: LucideIcon;
  onPress: () => void;
  /** Only the buttons that say what the current block is are on or off. */
  pressed?: boolean;
}

const CONVERT: ReadonlyArray<readonly [ConvertKind, string, LucideIcon]> = [
  ['paragraph', 'Paragraph', Pilcrow],
  ['h2', 'Heading', Heading2],
  ['h3', 'Subheading', Heading3],
  ['blockquote', 'Quote', Quote],
  ['ul', 'Bullet list', List],
  ['ol', 'Numbered list', ListOrdered],
];

const INSERT: ReadonlyArray<readonly [InsertBlockKind, string, LucideIcon]> = [
  ['stats', 'Add key numbers', Sparkles],
  ['chart', 'Add a chart', BarChart3],
  ['deep', 'Add a section that opens', ChevronDown],
];

/**
 * The visual editor's buttons: the look of the selected words, what the
 * current block is, and what can be added under it.
 */
export default function VisualEditorToolbar({
  disabled,
  current,
  onFormat,
  onLink,
  onConvert,
  onInsert,
  onRequestImage,
}: {
  disabled?: boolean;
  current?: RichBlock['type'];
  onFormat: (command: 'bold' | 'italic') => void;
  onLink: () => void;
  onConvert: (kind: ConvertKind) => void;
  onInsert: (kind: InsertBlockKind) => void;
  onRequestImage?: () => void;
}) {
  const groups: Tool[][] = [
    [
      { label: 'Bold', title: 'Bold (Ctrl or ⌘ B)', Icon: Bold, onPress: () => onFormat('bold') },
      {
        label: 'Italic',
        title: 'Italic (Ctrl or ⌘ I)',
        Icon: Italic,
        onPress: () => onFormat('italic'),
      },
      { label: 'Link', title: 'Link (Ctrl or ⌘ K)', Icon: Link2, onPress: onLink },
    ],
    CONVERT.map(([kind, label, Icon]) => ({
      label,
      Icon,
      onPress: () => onConvert(kind),
      pressed: current === kind,
    })),
    [
      ...(onRequestImage ? [{ label: 'Add photo', Icon: ImagePlus, onPress: onRequestImage }] : []),
      ...INSERT.map(([kind, label, Icon]) => ({ label, Icon, onPress: () => onInsert(kind) })),
    ],
  ];

  return (
    <div
      role="toolbar"
      aria-label="Visual editor tools"
      className="grid grid-cols-6 gap-0.5 border-b border-subtle bg-surface-raised/30 p-1 sm:flex sm:flex-wrap sm:items-center"
    >
      {groups.map((tools, group) => (
        <Fragment key={group}>
          {group > 0 && (
            <span
              className="mx-1 hidden h-5 w-px shrink-0 bg-subtle sm:inline-block"
              aria-hidden="true"
            />
          )}
          {tools.map(({ label, title, Icon, onPress, pressed }) => (
            <button
              key={label}
              type="button"
              disabled={disabled}
              // Pressing must not take the caret and the selection out of the text.
              onMouseDown={e => e.preventDefault()}
              onClick={onPress}
              title={title ?? label}
              aria-label={label}
              aria-pressed={pressed}
              className={cn(
                'flex min-h-11 min-w-11 items-center justify-center rounded-md transition-colors hover:bg-surface-raised hover:text-fg-primary disabled:opacity-40',
                pressed ? 'bg-surface-raised text-fg-primary' : 'text-fg-secondary'
              )}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </Fragment>
      ))}
    </div>
  );
}
