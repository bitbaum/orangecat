/**
 * Lossless Markdown <-> visual block model for the article composer.
 *
 * The core parser, serializer, block constructors and inline HTML renderer
 * live in `@bitbaum/writingkit` (SSOT shared across the fleet). Only the
 * browser-DOM serializer (`domNodeToInlineMarkdown`) remains local here.
 */

export {
  DEFAULT_RICH_CHART_SPEC as DEFAULT_CHART_SPEC,
  INSERT_BLOCK_OPTIONS,
  createEmptyParagraph,
  createRichBlock,
  inlineMarkdownToHtml,
  makeBlockId,
  markdownToRichBlocks,
  richBlocksToMarkdown,
  type InsertBlockKind,
  type RichBlock,
} from '@bitbaum/writingkit';

function safeHref(url: string): string | null {
  const trimmed = url.trim();
  if (/^(https?:\/\/|\/(?!\/))/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Marks go tight around the words: `**two **` is not bold to a Markdown
 * reader, and a selection or a split often ends on a space.
 */
function marked(inner: string, mark: string): string {
  const words = inner.trim();
  return words ? inner.replace(words, () => `${mark}${words}${mark}`) : inner;
}

/**
 * Serialize a contentEditable node back to inline Markdown, keeping only
 * bold, italic, code, and safe links.
 */
export function domNodeToInlineMarkdown(node: Node): string {
  if (node.nodeType === 3) {
    return (node.textContent ?? '').replace(/\u00a0/g, ' ');
  }
  if (node.nodeType !== 1) {
    return '';
  }
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    return '\n';
  }
  const inner = Array.from(el.childNodes).map(domNodeToInlineMarkdown).join('');
  if (!inner) {
    return '';
  }
  if (tag === 'strong' || tag === 'b') {
    return marked(inner, '**');
  }
  if (tag === 'em' || tag === 'i') {
    return marked(inner, '*');
  }
  if (tag === 'code') {
    return `\`${inner}\``;
  }
  if (tag === 'a') {
    const href = safeHref(el.getAttribute('href') ?? '');
    return href ? `[${inner}](${href})` : inner;
  }
  return inner;
}
