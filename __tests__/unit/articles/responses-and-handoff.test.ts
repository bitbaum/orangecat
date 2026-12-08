// @vitest-environment jsdom
import { buildArticleMetadata } from '@/services/articles/write-shared';
import { consumeArticleHandoff, saveArticleHandoff } from '@/services/articles/handoff';
import { biasLensExamineUrl } from '@/config/ecosystem';

describe('article responses, handoff, and BiasLens integration', () => {
  it('persists respond_to in metadata.article when replying article-to-article', () => {
    const meta = buildArticleMetadata({
      slug: 'my-reply-abc123',
      title: 'My reply',
      body: 'A thoughtful counter-argument.',
      excerpt: 'A thoughtful counter-argument.',
      respondTo: {
        slug: 'fee-not-tax-rz0p7o',
        title: 'Fee, not tax',
        author: 'Cato',
      },
    });
    expect(meta).toMatchObject({
      is_user_post: true,
      is_article: true,
      article: {
        slug: 'my-reply-abc123',
        respond_to: {
          slug: 'fee-not-tax-rz0p7o',
          title: 'Fee, not tax',
          author: 'Cato',
        },
      },
    });
  });

  it('hands off a draft once from Wall or Studio via sessionStorage', () => {
    saveArticleHandoff({
      title: 'Morning sketch',
      body: 'Longer reflection from Studio.',
      coverImage: 'https://orangecat.ch/cover.jpg',
      source: 'studio',
    });
    expect(consumeArticleHandoff()).toEqual({
      title: 'Morning sketch',
      body: 'Longer reflection from Studio.',
      coverImage: 'https://orangecat.ch/cover.jpg',
      source: 'studio',
    });
    expect(consumeArticleHandoff()).toBeNull();
  });

  it('builds a valid BiasLens examination URL for any public OrangeCat article', () => {
    expect(biasLensExamineUrl('https://orangecat.ch/articles/fee-not-tax-rz0p7o')).toBe(
      'https://biaslens.orangecat.ch/https://orangecat.ch/articles/fee-not-tax-rz0p7o'
    );
  });
});
