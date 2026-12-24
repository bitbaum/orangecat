/**
 * An article is a post, so its whole text used to travel with every feed that
 * showed its card. No list of posts may ask for the raw metadata, or for `*`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COMMUNITY_POST_COLUMNS,
  ENRICHED_POST_COLUMNS,
  STORED_POST_COLUMNS,
} from '@/services/timeline/queries/columns';
import { articleCardFromPost } from '@/lib/unfurl/link-card';

const dir = 'src/services/timeline/queries';

it.each(readdirSync(dir).filter(f => f.endsWith('.ts')))('%s names what it wants', file => {
  expect(readFileSync(join(dir, file), 'utf8')).not.toMatch(/\.select\(\s*'\*'/);
});

it.each([COMMUNITY_POST_COLUMNS, ENRICHED_POST_COLUMNS, STORED_POST_COLUMNS])(
  'asks for the metadata a card needs, and not the text',
  columns => {
    expect(columns).toContain('metadata:card_metadata');
    expect(columns.split(', ')).not.toContain('metadata');
  }
);

it('draws an article’s card from metadata without its text', () => {
  const card = articleCardFromPost({
    title: 'A title',
    description: 'A summary',
    metadata: { is_article: true, article: { slug: 'a-title-abc123' } },
  });
  expect(card).toMatchObject({ title: 'A title', href: '/articles/a-title-abc123' });
});
