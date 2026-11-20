import { articleCardFromPost, articleCover } from '@/lib/unfurl/link-card';

describe('articleCardFromPost', () => {
  it('is the ARTICLE card for a publish post, with its cover when it has one', () => {
    expect(
      articleCardFromPost({
        title: ' Scythia ',
        description: 'An experiment.',
        metadata: {
          is_article: true,
          article: { slug: 'scythia-o75e4v', cover_image: 'https://img.example/c.jpg' },
        },
      })
    ).toEqual({
      kind: 'article',
      label: 'Article',
      title: 'Scythia',
      line: 'An experiment.',
      byline: null,
      href: '/articles/scythia-o75e4v',
      image: 'https://img.example/c.jpg',
      round: false,
      action: 'Read article',
    });
  });

  it('is null for any other post', () => {
    expect(articleCardFromPost({ title: 'T', metadata: {} })).toBeNull();
    expect(
      articleCardFromPost({ title: 'T', metadata: { is_article: true, article: {} } })
    ).toBeNull();
    expect(articleCardFromPost({ title: 'T', metadata: null })).toBeNull();
  });
});

describe('articleCover', () => {
  it('reads either field, https only', () => {
    expect(articleCover({ cover_image_url: 'https://a/x.png' })).toBe('https://a/x.png');
    expect(articleCover({ cover_image: 'https://a/y.png' })).toBe('https://a/y.png');
    expect(articleCover({ cover_image: 'http://a/y.png' })).toBeNull();
    expect(articleCover({ cover_image: 'javascript:x' })).toBeNull();
    expect(articleCover(null)).toBeNull();
  });
});
