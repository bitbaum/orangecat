// @vitest-environment jsdom
/**
 * /blog on orangecat.ch (2026-11-15): fifty-nine topics in one sideways row,
 * so all but the first ten were off the edge of the screen, and nine time
 * pills (four of them restating the months beside them). The list is now a
 * listkit query: a search, one row of the most used topics, the full index on
 * request, and the URL in step.
 */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import BlogIndex from '@/components/blog/BlogIndex';
import { blogListSpec, readBlogQuery, topicsByUse } from '@/components/blog/blogList';
import { useBlogList } from '@/components/blog/useBlogList';
import type { BlogPost } from '@/lib/blog';

const post = (slug: string, date: string, tags: string[], title = slug): BlogPost => ({
  slug,
  date,
  tags,
  title,
  excerpt: `About ${title}`,
  readTime: '3 min read',
  featured: false,
  author: 'Cato',
});

const posts = [
  post('wallet', '2026-11-15', ['Bitcoin', 'Payments'], 'A wallet that accounts for itself'),
  post('lens', '2026-11-03', ['BiasLens', 'Media'], 'News you can talk to'),
  post('vote', '2026-10-22', ['Bitcoin', 'Governance'], 'Governing without the jargon'),
  ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((t, i) =>
    post(`p${i}`, `2026-09-0${i + 1}`, [`Topic ${t}`], `Post ${t}`)
  ),
];

// vitest.setup replaces window.location with a plain object.
const at = (search: string) => {
  window.location.search = search;
  window.location.href = `http://localhost:3000/blog${search}`;
};

describe('the blog list', () => {
  afterEach(() => at(''));

  it('offers topics most used first', () => {
    expect(topicsByUse(posts).slice(0, 3)).toEqual([
      { tag: 'Bitcoin', posts: 2 },
      { tag: 'BiasLens', posts: 1 },
      { tag: 'Governance', posts: 1 },
    ]);
  });

  it('opens filtered to the topic in the URL, matched in any case', () => {
    const spec = blogListSpec(posts);
    expect(readBlogQuery('?tag=biaslens', spec).facets.tag).toEqual(['BiasLens']);
    // A topic the blog does not have filters nothing, rather than everything.
    expect(readBlogQuery('?tag=nope', spec).facets.tag ?? []).toEqual([]);

    at('?tag=bitcoin');
    const { result } = renderHook(() => useBlogList(posts));
    expect(result.current.posts.map(p => p.slug)).toEqual(['wallet', 'vote']);
  });

  it('keeps the URL in step with the topic and the search', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const { result } = renderHook(() => useBlogList(posts));
    act(() => result.current.setTopic('Bitcoin'));
    expect(String(replace.mock.calls.at(-1)?.[2])).toBe('http://localhost:3000/blog?tag=Bitcoin');
    act(() => result.current.setText('jargon'));
    expect(result.current.posts.map(p => p.slug)).toEqual(['vote']);
    act(() => result.current.clear());
    expect(String(replace.mock.calls.at(-1)?.[2])).toBe('http://localhost:3000/blog');
    replace.mockRestore();
  });

  it('shows a few topics in the row and every topic on request', () => {
    render(<BlogIndex posts={posts} />);
    const row = screen.getByRole('group', { name: 'Topics' });
    const chips = within(row).getAllByRole('button');
    // "All posts", the "Topics" toggle where a phone sees it, six topics.
    expect(chips).toHaveLength(8);
    expect(chips[1].getAttribute('aria-expanded')).toBe('false');
    expect(chips[2].textContent).toBe('Bitcoin2');

    fireEvent.click(chips[1]);
    const index = screen.getByRole('list', { name: 'All topics' });
    expect(within(index).getAllByRole('button')).toHaveLength(topicsByUse(posts).length);

    fireEvent.click(within(index).getByRole('button', { name: /Topic G/ }));
    expect(screen.queryByRole('list', { name: 'All topics' })).toBeNull();
    // The chosen topic joins the row, so the page says what it is showing.
    expect(
      within(row)
        .getByRole('button', { name: /Topic G/ })
        .getAttribute('aria-pressed')
    ).toBe('true');
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('leads with the newest post only while nothing is narrowed', () => {
    render(<BlogIndex posts={posts} />);
    expect(screen.getAllByRole('article')[0].textContent).toMatch(/^Latest · Bitcoin/);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search posts' }), {
      target: { value: 'wallet' },
    });
    const [only] = screen.getAllByRole('article');
    expect(only.textContent).not.toMatch(/Latest/);
    expect(screen.getByRole('status').textContent).toBe('1 post matching “wallet”');
  });
});
