/**
 * What a key press or a toolbar button does to the list of blocks. Each edit
 * takes the blocks and gives back new ones, with where the caret goes next.
 * No component state here, so every rule can be read and tested on its own.
 */
import {
  createEmptyParagraph,
  createRichBlock,
  makeBlockId,
  markdownToRichBlocks,
  type RichBlock,
} from './rich-blocks';
import { visibleLength, type CaretPlace } from './caret';

export type TextBlock = Extract<
  RichBlock,
  { type: 'paragraph' | 'h2' | 'h3' | 'blockquote' | 'pullquote' }
>;
export type ListBlock = Extract<RichBlock, { type: 'ul' | 'ol' }>;
/** The kinds a toolbar button turns the current block into. */
export type ConvertKind = TextBlock['type'] | ListBlock['type'];

export interface CaretTarget {
  id: string;
  /** Which line of a list. */
  item?: number;
  at: CaretPlace;
  /** Keep this horizontal position when the caret came from another line. */
  column?: number;
}

export interface BlockEdit {
  blocks: RichBlock[];
  /** Absent: the caret stays where it is. */
  caret?: CaretTarget;
}

const TEXT_KINDS: readonly string[] = ['paragraph', 'h2', 'h3', 'blockquote', 'pullquote'];

export function isTextBlock(block: RichBlock | undefined): block is TextBlock {
  return !!block && TEXT_KINDS.includes(block.type);
}

export function isListBlock(block: RichBlock | undefined): block is ListBlock {
  return block?.type === 'ul' || block?.type === 'ol';
}

const isListKind = (kind: ConvertKind): kind is ListBlock['type'] => kind === 'ul' || kind === 'ol';

const isBlank = (block: RichBlock | undefined) => block?.type === 'paragraph' && !block.text.trim();

/** A line with nothing on it, or a picture block with no picture yet: the next thing fills it. */
export function isWaiting(block: RichBlock | undefined): boolean {
  return isBlank(block) || (block?.type === 'image' && !block.src.trim());
}

function swap(blocks: RichBlock[], index: number, next: RichBlock[]): RichBlock[] {
  return [...blocks.slice(0, index), ...next, ...blocks.slice(index + 1)];
}

/** The words of a block, with the name under a pull quote, which no other kind has a place for. */
const wordsOf = (block: TextBlock, text = block.text) =>
  block.type === 'pullquote' && block.cite?.trim() ? `${text}\n— ${block.cite.trim()}` : text;

function textBlock(type: TextBlock['type'], text: string, id = makeBlockId()): TextBlock {
  return { id, type, text };
}

function listBlock(type: ListBlock['type'], items: string[], id = makeBlockId()): ListBlock {
  return { id, type, items };
}

/** Enter: the text after the caret goes to a new block below. */
export function splitBlock(
  blocks: RichBlock[],
  id: string,
  before: string,
  after: string
): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const block = blocks[index];
  if (!isTextBlock(block)) {
    return { blocks };
  }
  if (block.type !== 'paragraph' && !before && !after) {
    // Enter on an empty heading or quote leaves it.
    return {
      blocks: swap(blocks, index, [textBlock('paragraph', '', id)]),
      caret: { id, at: 'start' },
    };
  }
  if (!before && after) {
    // At the very start: room above, and the block stays what it is.
    return {
      blocks: swap(blocks, index, [createEmptyParagraph(), block]),
      caret: { id, at: 'start' },
    };
  }
  const below: RichBlock = after
    ? { ...block, id: makeBlockId(), text: after }
    : createEmptyParagraph();
  const above: TextBlock = { ...block, text: before };
  if (after && above.type === 'pullquote') {
    // The name under a pull quote goes with its last words.
    delete above.cite;
  }
  return {
    blocks: swap(blocks, index, [above, below]),
    caret: { id: below.id, at: 'start' },
  };
}

/** Backspace at the start of a block: its text joins the block above. */
export function joinWithPrevious(blocks: RichBlock[], id: string, text: string): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const block = blocks[index];
  const previous = blocks[index - 1];
  if (!isTextBlock(block)) {
    return { blocks };
  }
  if (!previous) {
    return block.type === 'paragraph'
      ? { blocks }
      : {
          blocks: swap(blocks, index, [textBlock('paragraph', wordsOf(block, text), id)]),
          caret: { id, at: 'start' },
        };
  }
  const without = blocks.filter(b => b.id !== id);
  if (isBlank(previous)) {
    return { blocks: blocks.filter(b => b.id !== previous.id), caret: { id, at: 'start' } };
  }
  if (isTextBlock(previous)) {
    return {
      blocks: swap(without, index - 1, [
        { ...previous, text: previous.text + wordsOf(block, text) },
      ]),
      caret: { id: previous.id, at: visibleLength(previous.text) },
    };
  }
  if (isListBlock(previous)) {
    const last = previous.items.length - 1;
    const kept = previous.items[last] ?? '';
    return {
      blocks: swap(without, index - 1, [
        { ...previous, items: [...previous.items.slice(0, last), kept + wordsOf(block, text)] },
      ]),
      caret: { id: previous.id, item: last, at: visibleLength(kept) },
    };
  }
  // A picture or a chart takes no text. An empty line under it goes away;
  // a written one stays, and the picture becomes the current block.
  return { blocks: text.trim() ? blocks : without, caret: { id: previous.id, at: 'end' } };
}

/** Take one line out of a list and put `block` in its place, the rest staying lists. */
function replaceItem(
  blocks: RichBlock[],
  index: number,
  list: ListBlock,
  item: number,
  block: RichBlock
): RichBlock[] {
  const above = list.items.slice(0, item);
  const below = list.items.slice(item + 1);
  return swap(blocks, index, [
    ...(above.length ? [listBlock(list.type, above, list.id)] : []),
    block,
    ...(below.length ? [listBlock(list.type, below)] : []),
  ]);
}

/** Enter in a list: the next line, or out of the list when the line is empty. */
export function splitItem(
  blocks: RichBlock[],
  id: string,
  item: number,
  before: string,
  after: string
): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const list = blocks[index];
  if (!isListBlock(list)) {
    return { blocks };
  }
  if (!before.trim() && !after.trim()) {
    const out = createEmptyParagraph();
    return {
      blocks: replaceItem(blocks, index, list, item, out),
      caret: { id: out.id, at: 'start' },
    };
  }
  const items = [...list.items.slice(0, item), before, after, ...list.items.slice(item + 1)];
  return {
    blocks: swap(blocks, index, [{ ...list, items }]),
    caret: { id, item: item + 1, at: 'start' },
  };
}

/** Backspace at the start of a list line: it joins the line above, or leaves the list. */
export function joinItem(blocks: RichBlock[], id: string, item: number, text: string): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const list = blocks[index];
  if (!isListBlock(list)) {
    return { blocks };
  }
  if (item === 0) {
    const out = createEmptyParagraph(text);
    return {
      blocks: replaceItem(blocks, index, list, 0, out),
      caret: { id: out.id, at: 'start' },
    };
  }
  const above = list.items[item - 1];
  const items = [...list.items.slice(0, item - 1), above + text, ...list.items.slice(item + 1)];
  return {
    blocks: swap(blocks, index, [{ ...list, items }]),
    caret: { id, item: item - 1, at: visibleLength(above) },
  };
}

/**
 * A toolbar button changes the block the caret is in. Pressing the kind it
 * already is turns it back into a paragraph.
 */
export function convertBlock(
  blocks: RichBlock[],
  id: string,
  kind: ConvertKind,
  { item = 0, at = 'end' }: { item?: number; at?: CaretPlace } = {}
): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const block = blocks[index];
  if (isTextBlock(block)) {
    if (isListKind(kind)) {
      return {
        blocks: swap(blocks, index, [listBlock(kind, wordsOf(block).split('\n'), id)]),
        caret: { id, item: 0, at },
      };
    }
    const next = block.type === kind ? 'paragraph' : kind;
    return {
      blocks: swap(blocks, index, [textBlock(next, wordsOf(block), id)]),
      caret: { id, at },
    };
  }
  if (isListBlock(block)) {
    if (isListKind(kind) && block.type !== kind) {
      return {
        blocks: swap(blocks, index, [listBlock(kind, block.items, id)]),
        caret: { id, item, at },
      };
    }
    if (isListKind(kind) || kind === 'paragraph') {
      const lines = block.items.map(text => createEmptyParagraph(text));
      return {
        blocks: swap(blocks, index, lines),
        caret: { id: (lines[item] ?? lines[0]).id, at },
      };
    }
    const out = textBlock(kind, block.items[item] ?? '');
    return {
      blocks: replaceItem(blocks, index, block, item, out),
      caret: { id: out.id, at },
    };
  }
  // A picture or chart cannot become a heading: start one under it.
  return insertBlocks(blocks, id, [createRichBlock(kind)]);
}

/** Put blocks where the caret is: in place of a line waiting for something, else under the current block. */
export function insertBlocks(blocks: RichBlock[], id: string, inserted: RichBlock[]): BlockEdit {
  const last = inserted[inserted.length - 1];
  if (!last) {
    return { blocks };
  }
  const found = blocks.findIndex(b => b.id === id);
  const index = found < 0 ? blocks.length - 1 : found;
  const current = blocks[index];
  const next =
    !current || isWaiting(current)
      ? swap(blocks, index, inserted)
      : swap(blocks, index, [current, ...inserted]);
  // Under a picture at the very end there has to be a line to go on writing.
  if (next[next.length - 1] === last && !isTextBlock(last) && !isListBlock(last)) {
    next.push(createEmptyParagraph());
  }
  return {
    blocks: next,
    caret: {
      id: last.id,
      ...(isListBlock(last) ? { item: last.items.length - 1 } : {}),
      at: 'end',
    },
  };
}

/** Several pasted lines or blocks, put in at the caret. What was around the caret stays. */
export function pasteBlocks(
  blocks: RichBlock[],
  id: string,
  pasted: string,
  before: string,
  after: string
): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const block = blocks[index];
  if (!isTextBlock(block)) {
    return { blocks };
  }
  const parts = markdownToRichBlocks(pasted);
  const last = parts[parts.length - 1];
  const next = [
    ...(before ? [{ ...block, text: before }] : []),
    ...parts,
    ...(after ? [{ ...block, id: makeBlockId(), text: after }] : []),
  ];
  return {
    blocks: swap(blocks, index, next),
    caret: {
      id: last.id,
      ...(isListBlock(last) ? { item: last.items.length - 1 } : {}),
      at: 'end',
    },
  };
}

/** Pasted lines become lines of the list, without the marks they came with. */
export function pasteItems(
  blocks: RichBlock[],
  id: string,
  item: number,
  pasted: string,
  before: string,
  after: string
): BlockEdit {
  const index = blocks.findIndex(b => b.id === id);
  const list = blocks[index];
  const lines = pasted
    .split('\n')
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
  if (!isListBlock(list) || lines.length === 0) {
    return { blocks };
  }
  const added = [...lines];
  added[0] = before + added[0];
  const at = visibleLength(added[added.length - 1]);
  added[added.length - 1] += after;
  return {
    blocks: swap(blocks, index, [
      { ...list, items: [...list.items.slice(0, item), ...added, ...list.items.slice(item + 1)] },
    ]),
    caret: { id, item: item + added.length - 1, at },
  };
}

/** The line above or below the caret's, for the arrow keys. Pictures are stepped over. */
export function neighbour(
  blocks: RichBlock[],
  id: string,
  item: number | undefined,
  direction: -1 | 1
): { id: string; item?: number } | null {
  let index = blocks.findIndex(b => b.id === id);
  const here = blocks[index];
  if (isListBlock(here) && item !== undefined && here.items[item + direction] !== undefined) {
    return { id, item: item + direction };
  }
  for (index += direction; index >= 0 && index < blocks.length; index += direction) {
    const block = blocks[index];
    if (isTextBlock(block)) {
      return { id: block.id };
    }
    if (isListBlock(block)) {
      return { id: block.id, item: direction === 1 ? 0 : block.items.length - 1 };
    }
  }
  return null;
}

const SHORTCUTS: ReadonlyArray<readonly [RegExp, ConvertKind | 'hr']> = [
  [/^##\s+/, 'h2'],
  [/^###\s+/, 'h3'],
  [/^>>\s+/, 'pullquote'],
  [/^>\s+/, 'blockquote'],
  [/^[-*]\s+/, 'ul'],
  [/^1\.\s+/, 'ol'],
  [/^---$/, 'hr'],
];

export type TypedShortcut = { rest: string; typed: number } & (
  { kind: 'hr' } | { kind: ConvertKind }
);

/** What a paragraph starting with `## `, `- ` and the like turns into, and the text left over. */
export function typedShortcut(markdown: string): TypedShortcut | null {
  for (const [pattern, kind] of SHORTCUTS) {
    const match = markdown.match(pattern);
    if (match) {
      return { kind, rest: markdown.slice(match[0].length), typed: match[0].length };
    }
  }
  return null;
}
