import { renderToStaticMarkup } from 'react-dom/server';
import { CHART_TEMPLATE } from '@bitbaum/writingkit';
import { parseLongform } from '@/lib/longform/parse';
import { toSegments } from '@/lib/longform/DeepBlock';
import { ArticleChartBlock } from '@bitbaum/writingkit/react/chart';
import { deriveExcerpt } from '@/config/articles';

/**
 * Charts and pictures inside an article: a ```chart block reaches the page as
 * a chart (not as its JSON), and neither a chart nor a lone picture becomes
 * the excerpt that travels with a share.
 */
describe('article charts', () => {
  it('lifts a ```chart fence out of the prose, in order', () => {
    const { blocks } = parseLongform(`Intro.\n\n${CHART_TEMPLATE}\n\nAfter.`);
    const segments = toSegments(blocks);
    expect(segments.map(s => s.kind)).toEqual(['article', 'chart', 'article']);
    const chart = segments[1];
    expect(chart.kind === 'chart' && chart.source).toContain('"kind": "bar"');
  });

  it('draws the block with chartkit, captioned, with a table behind it', () => {
    const html = renderToStaticMarkup(
      <ArticleChartBlock
        source={'title: Boxes sold\nunit: boxes\nyear,Boxes\n2024,120\n2025,340'}
      />
    );
    expect(html).toContain('ck-chart');
    expect(html).toContain('Boxes sold');
    expect(html).toContain('boxes');
    expect(html).toContain('<table');
  });

  it('shows a reader nothing broken, and tells the writer what is wrong', () => {
    expect(renderToStaticMarkup(<ArticleChartBlock source="{ oops" />)).toBe('');
    expect(renderToStaticMarkup(<ArticleChartBlock source="{ oops" showProblem />)).toMatch(
      /cannot be drawn yet.*JSON/
    );
  });
});

describe('deriveExcerpt', () => {
  it('skips a chart and a lone picture to find the first sentence', () => {
    const body = `${CHART_TEMPLATE}\n\n![A dam](https://example.org/dam.jpg)\n\nThe river rose.`;
    expect(deriveExcerpt(body)).toBe('The river rose.');
  });

  it('still reads an ordinary opening paragraph', () => {
    expect(deriveExcerpt('**Bold** opening.\n\nSecond.')).toBe('Bold opening.');
  });
});

describe('a chart a person typed never takes the page down', () => {
  it('parses a block bip-kit would reject, and lifts it as a chart', () => {
    const md = 'Text.\n\n```chart\ntitle: a\nyear,n\n2024,1\n```\n\n```chart\nnonsense\n```';
    const segments = toSegments(parseLongform(md).blocks);
    expect(segments.map(s => s.kind)).toEqual(['article', 'chart', 'chart']);
  });

  it('inside a deep section too', () => {
    const md = '```deep Under the hood: data\n```chart\nnonsense\n```\n```';
    expect(() => toSegments(parseLongform(md).blocks)).not.toThrow();
  });
});
