import {
  inlineMarkdownToHtml,
  markdownToRichBlocks,
  richBlocksToMarkdown,
} from '@/components/articles/rich-blocks';

describe('rich-blocks lossless Markdown round-trip', () => {
  it('parses and serializes headings, paragraphs, quotes, lists, stats, charts, deep folds and images', () => {
    const source = [
      'First paragraph with **bold**, *italic* and a [link](https://orangecat.ch).',
      '## A heading',
      '### A subheading',
      '> A normal quote.',
      '>> A pull quote.\n>> — Cato',
      '- One\n- Two',
      '1. First\n2. Second',
      '![Monaco](https://solon.orangecat.ch/photo.jpg "Monaco from La Turbie")',
      '```stats\n$288k | GDP per head\n2.08 km² | Land area\n```',
      '```chart\nkind: ranking\ntitle: Demo\nA,10\nB,20\n```',
      '```deep Under the hood: details\nTechnical explanation.\n```',
      '---',
      '| Place | Value |\n| --- | --- |\n| Monaco | 288 |',
    ].join('\n\n');

    const blocks = markdownToRichBlocks(source);
    expect(blocks.map(b => b.type)).toEqual([
      'paragraph',
      'h2',
      'h3',
      'blockquote',
      'pullquote',
      'ul',
      'ol',
      'image',
      'stats',
      'chart',
      'deep',
      'hr',
      'raw',
    ]);

    const serialized = richBlocksToMarkdown(blocks);
    expect(serialized).toBe(source);
  });

  it('escapes unsafe HTML and blocks javascript: links in inline preview conversion', () => {
    const html = inlineMarkdownToHtml(
      'Hello <script>alert(1)</script> [bad](javascript:alert(1)) [ok](https://orangecat.ch)'
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('<a href="https://orangecat.ch">ok</a>');
  });
});
