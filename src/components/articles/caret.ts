/**
 * Where the caret is in one editable block, in terms the block model
 * understands: the Markdown on either side of it, and whether the next key
 * press would leave the block. Browser DOM only.
 */
import { domNodeToInlineMarkdown, inlineMarkdownToHtml } from './rich-blocks';

/** Characters a reader sees from the start of the text, or one of its ends. */
export type CaretPlace = number | 'start' | 'end';

function rangeWithin(el: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return null;
  }
  const range = selection.getRangeAt(0);
  return el.contains(range.startContainer) && el.contains(range.endContainer) ? range : null;
}

function rangeToMarkdown(range: Range): string {
  const holder = document.createElement('div');
  holder.append(range.cloneContents());
  return domNodeToInlineMarkdown(holder);
}

/** The whole block as Markdown. An emptied block keeps a line break the writer did not type. */
export function blockMarkdown(el: HTMLElement): string {
  return domNodeToInlineMarkdown(el).replace(/\n+$/, '');
}

function sides(el: HTMLElement, range: Range): { before: Range; after: Range } {
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  const after = document.createRange();
  after.selectNodeContents(el);
  after.setStart(range.endContainer, range.endOffset);
  return { before, after };
}

/** The Markdown before and after the caret; selected text belongs to neither. */
export function splitAtCaret(el: HTMLElement): { before: string; after: string } {
  const range = rangeWithin(el);
  if (!range) {
    return { before: blockMarkdown(el), after: '' };
  }
  const { before, after } = sides(el, range);
  return {
    before: rangeToMarkdown(before),
    after: rangeToMarkdown(after).replace(/\n+$/, ''),
  };
}

/** The selected words of this block, with the Markdown that comes before them. */
export function selectionWithin(el: HTMLElement): { before: string; selected: string } | null {
  const range = rangeWithin(el);
  if (!range) {
    return null;
  }
  return {
    before: rangeToMarkdown(sides(el, range).before),
    selected: rangeToMarkdown(range),
  };
}

export function caretOffset(el: HTMLElement): number {
  const range = rangeWithin(el);
  return range ? sides(el, range).before.toString().length : 0;
}

/** Nothing is selected and there is nothing on that side of the caret. */
export function caretAtEdge(el: HTMLElement, edge: 'start' | 'end'): boolean {
  const range = rangeWithin(el);
  if (!range?.collapsed) {
    return false;
  }
  const { before, after } = splitAtCaret(el);
  return edge === 'start' ? before === '' : after === '';
}

function lineRects(range: Range): DOMRect[] {
  // Not every engine that runs the tests can measure a range.
  return typeof range.getClientRects === 'function' ? Array.from(range.getClientRects()) : [];
}

/** The caret is on the first (or last) line, so the up (or down) arrow leaves the block. */
export function caretOnEdgeLine(el: HTMLElement, direction: 'up' | 'down'): boolean {
  const range = rangeWithin(el);
  if (!range?.collapsed) {
    return false;
  }
  const whole = document.createRange();
  whole.selectNodeContents(el);
  const lines = lineRects(whole);
  const caret = lineRects(range)[0];
  if (!caret || lines.length === 0) {
    return caretAtEdge(el, direction === 'up' ? 'start' : 'end');
  }
  return direction === 'up'
    ? caret.top < lines[0].bottom - 1
    : caret.bottom > lines[lines.length - 1].top + 1;
}

/** How far across the screen the caret is, so moving up or down keeps its column. */
export function caretColumn(el: HTMLElement): number | undefined {
  const range = rangeWithin(el);
  return range ? lineRects(range)[0]?.left : undefined;
}

type PointToRange = { caretRangeFromPoint?: (x: number, y: number) => Range | null };

function rangeAtColumn(el: HTMLElement, place: CaretPlace, column: number): Range | null {
  const whole = document.createRange();
  whole.selectNodeContents(el);
  const lines = lineRects(whole);
  const line = place === 'start' ? lines[0] : lines[lines.length - 1];
  if (!line) {
    return null;
  }
  const at = (document as unknown as PointToRange).caretRangeFromPoint?.(
    column,
    (line.top + line.bottom) / 2
  );
  return at && el.contains(at.startContainer) ? at : null;
}

function rangeAtOffset(el: HTMLElement, offset: number): Range {
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (left <= length) {
      range.setStart(node, left);
      range.collapse(true);
      return range;
    }
    left -= length;
  }
  range.selectNodeContents(el);
  range.collapse(false);
  return range;
}

/** Focus the block and put the caret there; with a column, as near to it as the line allows. */
export function placeCaret(el: HTMLElement, place: CaretPlace, column?: number): void {
  el.focus();
  let range = column === undefined ? null : rangeAtColumn(el, place, column);
  if (!range && typeof place === 'number') {
    range = rangeAtOffset(el, place);
  }
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(place === 'start');
  }
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** How many characters a reader sees in this inline Markdown. */
export function visibleLength(markdown: string): number {
  const holder = document.createElement('div');
  holder.innerHTML = inlineMarkdownToHtml(markdown);
  return holder.textContent?.length ?? 0;
}
