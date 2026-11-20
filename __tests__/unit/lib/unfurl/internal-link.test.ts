/**
 * A link in a post to one of our pages is read as that page, so the timeline
 * draws its card instead of "orangecat.ch/articles/scythia-notes-towa…".
 */
import {
  displayUrl,
  findInternalLink,
  parseInternalLink,
  wordsBesideCard,
} from '@/lib/unfurl/internal-link';

const SITE = 'https://orangecat.ch';
const ID = '769cbf77-0435-49e3-83d4-5b0a14f70cf2';

describe('parseInternalLink', () => {
  it('reads every page kind that has a card', () => {
    expect(parseInternalLink(`${SITE}/articles/scythia-o75e4v`, SITE)).toEqual({
      kind: 'article',
      slug: 'scythia-o75e4v',
    });
    expect(parseInternalLink(`${SITE}/post/${ID}`, SITE)).toEqual({ kind: 'post', id: ID });
    expect(parseInternalLink(`${SITE}/profiles/cato`, SITE)).toEqual({
      kind: 'profile',
      username: 'cato',
    });
    expect(parseInternalLink(`${SITE}/pay/cato`, SITE)).toEqual({ kind: 'pay', username: 'cato' });
    expect(parseInternalLink(`${SITE}/projects/${ID}`, SITE)).toEqual({ kind: 'project', id: ID });
    expect(parseInternalLink(`${SITE}/groups/zurich-builders`, SITE)).toEqual({
      kind: 'group',
      slug: 'zurich-builders',
    });
    expect(parseInternalLink(`${SITE}/products/${ID}`, SITE)).toEqual({
      kind: 'entity',
      type: 'product',
      id: ID,
    });
    expect(parseInternalLink(`${SITE}/companions/${ID}`, SITE)).toEqual({
      kind: 'entity',
      type: 'ai_assistant',
      id: ID,
    });
  });

  it('accepts www., a trailing slash, a query and the configured site host', () => {
    expect(parseInternalLink(`https://www.orangecat.ch/articles/a-b/?x=1#h`, SITE)).toEqual({
      kind: 'article',
      slug: 'a-b',
    });
    expect(parseInternalLink('http://localhost:3020/articles/a', 'http://localhost:3020')).toEqual({
      kind: 'article',
      slug: 'a',
    });
  });

  it('ignores other sites, pages without a card, and malformed ids', () => {
    for (const url of [
      'https://example.com/articles/a',
      'https://orangecat.ch.evil.com/articles/a',
      `${SITE}/articles/new`,
      `${SITE}/articles/a/edit`,
      `${SITE}/profiles/me`,
      `${SITE}/post/769cbf77`,
      `${SITE}/products/not-a-uuid`,
      `${SITE}/wallets/${ID}`,
      `${SITE}/timeline`,
      'not a url',
      'javascript:alert(1)',
    ]) {
      expect(parseInternalLink(url, SITE)).toBeNull();
    }
  });
});

describe('findInternalLink', () => {
  it('finds the first link to our pages, without the sentence’s punctuation', () => {
    const text = `See https://example.com/x and ${SITE}/articles/a-b. Also ${SITE}/pay/cato`;
    expect(findInternalLink(text, SITE)).toEqual({
      url: `${SITE}/articles/a-b`,
      link: { kind: 'article', slug: 'a-b' },
    });
    expect(findInternalLink('no links here', SITE)).toBeNull();
    expect(findInternalLink('https://example.com/only', SITE)).toBeNull();
  });
});

describe('wordsBesideCard', () => {
  const url = `${SITE}/articles/scythia-o75e4v`;
  it('drops a post that only restates the card title (the old share prefill)', () => {
    expect(
      wordsBesideCard(
        `Scythia: notes toward a network state\n\n${url}`,
        url,
        'Scythia: notes toward a network state'
      )
    ).toBe('');
  });
  it('keeps the person’s own words, minus the link and its blank lines', () => {
    expect(wordsBesideCard(`Worth your time.\n\n${url}`, url, 'Scythia')).toBe('Worth your time.');
    expect(wordsBesideCard(`Read ${url} tonight`, url, 'X')).toBe('Read  tonight');
  });
});

describe('displayUrl', () => {
  it('prints the host and path, cut at a boundary with an ellipsis', () => {
    expect(displayUrl('https://www.example.com/')).toBe('example.com');
    expect(displayUrl('https://example.com/a/b?utm=1')).toBe('example.com/a/b');
    const shown = displayUrl(
      'https://orangecat.ch/articles/scythia-notes-toward-a-network-state-o75e4v'
    );
    expect(shown).toBe('orangecat.ch/articles/scythia-notes…');
    expect(shown.length).toBeLessThanOrEqual(38);
  });
  it('never throws on text that is not a URL', () => {
    expect(displayUrl('x'.repeat(50))).toHaveLength(38);
  });
});
