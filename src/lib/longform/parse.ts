/**
 * The ONE long-form markdown pipeline. Both surfaces — the studio blog
 * (content/blog/*.md) and community articles (DB markdown) — parse through
 * bip-kit's typed-block parser and render through its reference renderer.
 *
 * Typed blocks are the security model: markdown becomes a discriminated
 * union, the renderer emits React elements from typed data, and there is no
 * HTML passthrough for content to hide in — which is why this is safe for
 * user-submitted article bodies too (rehype-sanitize became unnecessary by
 * construction when react-markdown left).
 *
 * Isomorphic on purpose (no fs, no server-only imports): the composer's live
 * preview runs the same parse client-side, so what an author previews is
 * what readers get. bip-kit's `normalizeMarkdown` is the lenient step in
 * front of its strict parser (`* ` bullets, nested items, a body `# h1`,
 * single-quoted figure captions that prettier writes on commit).
 */

import { extractToc, normalizeMarkdown, parseContentBlocks, readingTime } from '@bitbaum/bip-kit';
import type { ContentBlock, TocEntry } from '@bitbaum/bip-kit';

/**
 * The fence language a ```chart block is carried under through bip-kit.
 *
 * bip-kit parses ```chart itself — and THROWS on a spec it does not accept,
 * which is right for committed blog posts and wrong for an article a person
 * typed: one stray line took the whole article page (and the composer
 * preview) down. So before bip-kit sees it, the fence is renamed; bip-kit
 * keeps it as an ordinary code block, and `toSegments` hands its text to
 * writingkit's chart parser (problems in words) and chartkit's drawing — the
 * fleet's one chart, not bip-kit's own SVG.
 */
export const CHART_CODE_LANG = 'oc-chart';

export function protectChartFences(markdown: string): string {
  return markdown.replace(/^([ \t]{0,3})(```|~~~)[ \t]*chart[ \t]*$/gm, `$1$2${CHART_CODE_LANG}`);
}

export interface ParsedLongform {
  blocks: ContentBlock[];
  toc: TocEntry[];
  /** Word-count based minutes (200 wpm, min 1). */
  readingMinutes: number;
}

/** Parse a long-form markdown body into bip-kit typed blocks + TOC. */
export function parseLongform(markdown: string): ParsedLongform {
  const blocks = parseContentBlocks(normalizeMarkdown(protectChartFences(markdown)));
  return {
    blocks,
    toc: extractToc(blocks),
    readingMinutes: readingTime(blocks).minutes,
  };
}
