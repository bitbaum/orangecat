// @vitest-environment jsdom
/**
 * One article, one look on the timeline. The post an article was published
 * as showed an ARTICLE card; the post made by sharing the same article showed
 * its title and a bare "orangecat.ch/articles/scythia-notes-towa…" (seen on
 * orangecat.ch, 2026-11-15). Both now draw the same LinkCard.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { PostContent } from '@/components/timeline/PostContent';
import { resetLinkCardCache } from '@/hooks/useLinkCard';
import type { LinkCardData } from '@/lib/unfurl/link-card';
import type { TimelineDisplayEvent } from '@/types/timeline';

const TITLE = 'Scythia: notes toward a network state';
const DEK = 'An experiment I want to try one day.';
const URL = 'https://orangecat.ch/articles/scythia-notes-toward-a-network-state-o75e4v';

const card: LinkCardData = {
  kind: 'article',
  label: 'Article',
  title: TITLE,
  line: DEK,
  byline: 'Cato',
  href: '/articles/scythia-notes-toward-a-network-state-o75e4v',
  image: null,
  round: false,
  action: 'Read article',
};

const post = (over: Partial<TimelineDisplayEvent>) =>
  ({
    id: 'e1',
    actor: { id: 'a1', name: 'Cato', username: 'cato', type: 'user' },
    title: '',
    description: '',
    metadata: { is_user_post: true },
    ...over,
  }) as unknown as TimelineDisplayEvent;

function answer(body: unknown, ok = true) {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    ok,
    json: async () => body,
  });
}

beforeEach(() => {
  resetLinkCardCache();
  (global.fetch as ReturnType<typeof vi.fn>).mockReset();
});

describe('a post about an article', () => {
  it('the publish post draws the ARTICLE card from its own data', () => {
    render(
      <PostContent
        event={post({
          title: TITLE,
          description: DEK,
          metadata: { is_user_post: true, is_article: true, article: { slug: 'scythia-o75e4v' } },
        })}
      />
    );
    const link = screen.getByRole('link', { name: /Read article/ });
    expect(link).toHaveAttribute('href', '/articles/scythia-o75e4v');
    expect(link).toHaveAttribute('data-link-card', 'article');
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('a shared link draws the same card, without the bare URL or a repeated title', async () => {
    answer({ success: true, data: card });
    render(<PostContent event={post({ description: `${TITLE}\n\n${URL}` })} />);
    const link = await screen.findByRole('link', { name: /Read article/ });
    expect(link).toHaveAttribute('data-link-card', 'article');
    expect(link).toHaveAttribute('href', card.href);
    expect(screen.getAllByText(TITLE)).toHaveLength(1);
    expect(screen.queryByText(/orangecat\.ch\/articles/)).not.toBeInTheDocument();
    // The sharer is the author: the card does not name him twice.
    expect(screen.queryByText(/· Cato/)).not.toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(`/api/unfurl?url=${encodeURIComponent(URL)}`);
  });

  it('keeps the person’s own words above the card', async () => {
    answer({ success: true, data: { ...card, byline: 'Ada' } });
    render(<PostContent event={post({ description: `Worth an evening.\n\n${URL}` })} />);
    await screen.findByRole('link', { name: /Read article/ });
    expect(screen.getByText('Worth an evening.')).toBeInTheDocument();
    expect(screen.getByText(/· Ada/)).toBeInTheDocument();
  });

  it('with nothing public to show, renders the post as written, the link tidied', async () => {
    answer({ success: false }, false);
    render(<PostContent event={post({ description: `${TITLE}\n\n${URL}` })} />);
    const link = await screen.findByRole('link', { name: 'orangecat.ch/articles/scythia-notes…' });
    expect(link).toHaveAttribute('href', URL);
    await waitFor(() => expect(screen.queryByRole('link', { name: /Read article/ })).toBeNull());
  });
});

describe('a post that promotes a listing', () => {
  const promoting = post({
    description: 'New glaze today.',
    metadata: {
      is_user_post: true,
      linked_entity: { type: 'product', id: 'p1', href: '/products/p1' },
    } as unknown as TimelineDisplayEvent['metadata'],
  });

  it('shows the listing’s card under the words, with no link typed', async () => {
    answer({
      success: true,
      data: { ...card, kind: 'entity', label: 'Product', title: 'Clay bowl', href: '/products/p1' },
    });
    render(<PostContent event={promoting} />);
    const link = await screen.findByRole('link', { name: /Clay bowl/ });
    expect(link).toHaveAttribute('href', '/products/p1');
    expect(screen.getByText('New glaze today.')).toBeInTheDocument();
  });
});
