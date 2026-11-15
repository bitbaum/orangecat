/**
 * Sharing a post that is an article shares the ARTICLE, and your own words go
 * out without your name in front of them (orangecat.ch, 2026-11-15: X showed
 * `Cato: “An experiment…” orangecat.ch/post/769cbf77-…`).
 */
import { postShareTarget, type PostShareSource } from '@/lib/seo/post-share';
import type { LinkCardData } from '@/lib/unfurl/link-card';

const SITE = 'https://orangecat.ch';
const ID = '769cbf77-0435-49e3-83d4-5b0a14f70cf2';
const DEK =
  'An experiment I want to try one day. A modern network state that borrows from the ancient Scythians.';

const base: PostShareSource = {
  id: ID,
  visibility: 'public',
  text: 'Shipping the new share sheet today.\n\nEvery service in view at once.',
  authorName: 'Cato',
  viewerIsAuthor: true,
};

const articleCard: LinkCardData = {
  kind: 'article',
  label: 'Article',
  title: 'Scythia: notes toward a network state',
  line: DEK,
  byline: 'Cato',
  href: '/articles/scythia-o75e4v',
  image: null,
  round: false,
  action: 'Read article',
};

describe('postShareTarget', () => {
  it('shares the article for a publish post: its URL, title and one line', () => {
    const t = postShareTarget(
      {
        ...base,
        title: articleCard.title,
        text: DEK,
        metadata: { is_article: true, article: { slug: 'scythia-o75e4v' } },
      },
      SITE
    );
    expect(t.url).toBe(`${SITE}/articles/scythia-o75e4v`);
    expect(t.title).toBe('Scythia: notes toward a network state');
    expect(t.text).toBe(
      'Scythia: notes toward a network state\n\nAn experiment I want to try one day.'
    );
    expect(t.text).not.toMatch(/^Cato/);
    expect(t.audience).toBe('public');
  });

  it('shares the linked page when the post says nothing beside the link', () => {
    const url = `${SITE}/articles/scythia-o75e4v`;
    const t = postShareTarget(
      { ...base, text: `${articleCard.title}\n\n${url}`, linked: { url, card: articleCard } },
      SITE
    );
    expect(t.url).toBe(url);
    expect(t.title).toBe(articleCard.title);
  });

  it('shares the post itself when the post has its own words about the link', () => {
    const url = `${SITE}/articles/scythia-o75e4v`;
    const t = postShareTarget(
      { ...base, text: `Read this.\n\n${url}`, linked: { url, card: articleCard } },
      SITE
    );
    expect(t.url).toBe(`${SITE}/post/${ID}`);
  });

  it('your own post: your words, no name in front, no quotes', () => {
    const t = postShareTarget(base, SITE);
    expect(t.url).toBe(`${SITE}/post/${ID}`);
    expect(t.text).toBe('Shipping the new share sheet today. Every service in view at once.');
    expect(t.title).toBe('Shipping the new share sheet today.');
  });

  it('someone else’s post: quoted and credited', () => {
    const t = postShareTarget({ ...base, viewerIsAuthor: false }, SITE);
    expect(t.text).toBe(
      '“Shipping the new share sheet today. Every service in view at once.” — Cato'
    );
    expect(t.title).toBe('Cato: “Shipping the new share sheet today.”');
  });

  it('a post that is not public carries no words, only its link', () => {
    for (const visibility of ['followers', 'private', '']) {
      const t = postShareTarget(
        { ...base, visibility, metadata: { is_article: true, article: { slug: 's' } } },
        SITE
      );
      expect(t).toEqual({ url: `${SITE}/post/${ID}`, title: '', text: '', audience: 'restricted' });
    }
  });
});
