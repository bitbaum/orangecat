/**
 * "Change this" on the article reading page: which part of the article the
 * reader means, read from the page they are looking at.
 *
 * Nothing here knows React. The reading page marks the article body with
 * `data-article-body`; this finds the blocks that are selected, or on screen,
 * and hands their words to `locatePassages` to get the markdown they came from.
 */
import {
  clampRange,
  locatePassages,
  splitPassages,
  type PassageRange,
} from '@/lib/longform/passages';

/** What the model is given at most: one screen of an article, never a whole one. */
export const CHANGE_TARGET_LIMIT = 6000;

/** The window event a reader's suggestion and the comment list talk through. */
export const ARTICLE_EVENTS = {
  /** A comment or suggestion was added: the discussion reloads. */
  discussionChanged: 'oc:article-discussion-changed',
  /** The author picked a reader's suggestion to act on. */
  applySuggestion: 'oc:article-apply-suggestion',
} as const;

/** What a reader's suggestion keeps about the place it points at. */
export interface SuggestionAnchor {
  /** The start of each passage it covers, enough to find them again. */
  anchors: string[];
  /** What the reader saw, for showing next to their note. */
  quote: string;
}

export interface ApplySuggestionDetail extends SuggestionAnchor {
  note: string;
}

export interface ChangeTarget {
  range: PassageRange;
  /** The markdown in the range, as it is now. */
  before: string;
  /** The opening words, for showing which part is meant. */
  quote: string;
  /** How many passages (paragraphs, headings, lists) the range covers. */
  passages: number;
}

const BODY = '[data-article-body]';
const BLOCKS = '.bp-article > *';

function plain(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^ {0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function quoteOf(markdown: string, max = 140): string {
  const text = plain(markdown);
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

export function targetFromTexts(body: string, texts: string[]): ChangeTarget | null {
  const found = locatePassages(body, texts);
  if (!found) {
    return null;
  }
  const range = clampRange(body, found, CHANGE_TARGET_LIMIT);
  const before = body.slice(range.start, range.end);
  return { range, before, quote: quoteOf(before), passages: splitPassages(before).length };
}

/** A reader's suggestion remembers its place by the opening words of each passage. */
export function anchorOf(target: ChangeTarget): SuggestionAnchor {
  return {
    anchors: splitPassages(target.before)
      .slice(0, 12)
      .map(p => plain(p.text).slice(0, 90)),
    quote: quoteOf(target.before, 280),
  };
}

function visibleBlocks(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(BLOCKS)].filter(el => el.offsetParent !== null);
}

/** The words of the blocks the selection touches; empty when nothing in the article is selected. */
export function selectedTexts(): string[] {
  const root = document.querySelector(BODY);
  const selection = window.getSelection();
  if (!root || !selection || selection.isCollapsed || selection.rangeCount === 0) {
    return [];
  }
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer) && !range.intersectsNode(root)) {
    return [];
  }
  return visibleBlocks(root)
    .filter(el => range.intersectsNode(el))
    .map(el => el.innerText);
}

/** The words of the blocks on screen: what the reader is looking at. */
export function onScreenTexts(): string[] {
  const root = document.querySelector(BODY);
  if (!root) {
    return [];
  }
  // Anything showing counts, except what is only peeking in under the thumb.
  const top = 0;
  const bottom = window.innerHeight * 0.85;
  return visibleBlocks(root)
    .filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > top && rect.top < bottom;
    })
    .map(el => el.innerText);
}
