/**
 * From a place in the visual editor to a place in the article's Markdown, so
 * Cat's text and a picture land where the writer was and not at the top.
 */
import { richBlocksToMarkdown, type RichBlock } from './rich-blocks';
import { isListBlock, isTextBlock } from './block-edits';
import type { EditorSelection } from './useMarkdownTextarea';

/** The words selected in one block, as `selectionWithin` reads them. */
export interface RememberedSelection {
  id: string;
  item?: number;
  before: string;
  selected: string;
}

const MARK_LENGTH = { paragraph: 0, h2: 3, h3: 4, blockquote: 2, pullquote: 3 } as const;

/** Where the block sits in the Markdown, or null when it is empty or cannot be found. */
function blockSpan(
  markdown: string,
  blocks: RichBlock[],
  index: number
): { start: number; end: number } | null {
  const own = richBlocksToMarkdown([blocks[index]]);
  if (!own) {
    return null;
  }
  const end = richBlocksToMarkdown(blocks.slice(0, index + 1)).length;
  if (markdown.slice(end - own.length, end) === own) {
    return { start: end - own.length, end };
  }
  // Text written elsewhere may be spaced differently from how the editor would
  // write it, until the first edit. Then look the block up by its words.
  const found = markdown.indexOf(own);
  return found < 0 ? null : { start: found, end: found + own.length };
}

/** Where the text of the block (or of one list line) starts and ends. */
function textSpan(
  markdown: string,
  blocks: RichBlock[],
  index: number,
  item?: number
): { start: number; text: string } | null {
  const block = blocks[index];
  const span = blockSpan(markdown, blocks, index);
  if (!span) {
    return null;
  }
  if (isTextBlock(block)) {
    // A quote of several lines carries a mark on each of them.
    return block.text.includes('\n')
      ? null
      : { start: span.start + MARK_LENGTH[block.type], text: block.text.trim() };
  }
  if (isListBlock(block) && item !== undefined && block.items[item]?.trim()) {
    const lines = richBlocksToMarkdown([block]).split('\n');
    const line = block.items.slice(0, item).filter(text => text.trim()).length;
    const text = block.items[item].trim();
    const before = lines.slice(0, line).reduce((sum, each) => sum + each.length + 1, 0);
    return { start: span.start + before + lines[line].length - text.length, text };
  }
  return null;
}

/**
 * The writer's selection in the Markdown. With nothing selected it is the end
 * of the block they were in, and the end of the article when they were in none.
 */
export function selectionInMarkdown(
  markdown: string,
  blocks: RichBlock[],
  activeId: string,
  remembered: RememberedSelection | null
): EditorSelection {
  if (remembered?.selected.trim()) {
    const index = blocks.findIndex(b => b.id === remembered.id);
    const span = index < 0 ? null : textSpan(markdown, blocks, index, remembered.item);
    if (span) {
      const start = span.start + remembered.before.length;
      const end = start + remembered.selected.length;
      return markdown.slice(start, end) === remembered.selected
        ? { start, end, text: remembered.selected }
        : // Half of a bold word is not a piece of the Markdown: take the whole line.
          { start: span.start, end: span.start + span.text.length, text: span.text };
    }
  }
  let index = blocks.findIndex(b => b.id === activeId);
  let end = index < 0 ? markdown.length : 0;
  // An empty line is not in the Markdown: the place is the end of what is above it.
  for (; index >= 0; index -= 1) {
    const span = blockSpan(markdown, blocks, index);
    if (span) {
      end = span.end;
      break;
    }
  }
  return { start: end, end, text: '' };
}
