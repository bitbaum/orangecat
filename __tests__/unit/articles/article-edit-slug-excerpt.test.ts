/**
 * 2026-11-18, found by editing a live article: after retitling, the page kept
 * the summary of the FIRST version (the editor sent the old auto-derived
 * excerpt back as if typed) and the URL kept the old title forever.
 */
import {
  articleSlugToken,
  buildArticleSlug,
  deriveExcerpt,
  editableExcerpt,
  isDerivedExcerpt,
  retitledArticleSlug,
} from '@/config/articles';

describe('article slug token', () => {
  it('reads the unique token suffix', () => {
    expect(articleSlugToken('tech-fascists-read-what-they-actually-said-9paboh')).toBe('9paboh');
  });

  it('refuses slugs without a valid token', () => {
    expect(articleSlugToken('nodash')).toBeNull();
    expect(articleSlugToken('title-UPPER')).toBeNull();
    expect(articleSlugToken('title-x')).toBeNull();
  });
});

describe('retitledArticleSlug', () => {
  it('follows the new title and keeps the token', () => {
    expect(
      retitledArticleSlug('tech-fascists-read-what-they-actually-said-9paboh', 'Exit, Not Capture')
    ).toBe('exit-not-capture-9paboh');
  });

  it('is unchanged when the title is unchanged', () => {
    const slug = buildArticleSlug('Exit, Not Capture', '9paboh');
    expect(retitledArticleSlug(slug, 'Exit, Not Capture')).toBe(slug);
  });

  it('leaves a token-less legacy slug alone rather than inventing one', () => {
    expect(retitledArticleSlug('legacy', 'New title')).toBe('legacy');
  });
});

describe('isDerivedExcerpt', () => {
  const body = 'First paragraph with **bold**.\n\nSecond paragraph.';

  it('recognises an excerpt the author never wrote', () => {
    expect(isDerivedExcerpt(deriveExcerpt(body), body)).toBe(true);
  });

  it('keeps an excerpt the author wrote', () => {
    expect(isDerivedExcerpt('My own hook.', body)).toBe(false);
  });

  it('a derived excerpt from an OLD body is not derived from the new one', () => {
    const oldBody = 'Old opening.\n\nMore.';
    expect(isDerivedExcerpt(deriveExcerpt(oldBody), body)).toBe(false);
  });
});

describe('editableExcerpt', () => {
  const body = 'Opening line.\n\nMore.';
  it('shows an auto excerpt as empty so saving re-derives it', () => {
    expect(editableExcerpt({ excerpt: deriveExcerpt(body), body })).toBe('');
  });
  it('keeps a written excerpt', () => {
    expect(editableExcerpt({ excerpt: 'Hook.', body })).toBe('Hook.');
  });
  it('uses the import prefill for a new article', () => {
    expect(editableExcerpt(undefined, 'Imported.')).toBe('Imported.');
    expect(editableExcerpt(undefined)).toBe('');
  });
});
