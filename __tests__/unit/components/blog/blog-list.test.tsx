// @vitest-environment jsdom
/**
 * /blog on orangecat.ch (2026-11-15): fifty-nine topics in one sideways row,
 * so all but the first ten were off the edge of the screen, and nine time
 * pills (four of them restating the months beside them). The list is now a
 * listkit query with the URL in step, and the topics are a vertical list: a
 * sidebar on a desktop, a sheet on a phone. Nothing scrolls sideways.
 */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import BlogIndex from '@/components/blog/BlogIndex';
import { BlogTopicSidebar } from '@/components/blog/BlogTopics';
import { blogListSpec, readBlogQuery, topicsByUse } from '@/components/blog/blogList';
import { useBlogList } from '@/components/blog/useBlogList';
import type { BlogPost } from '@/lib/blog';

// jsdom has no layout, so focus-trap finds nothing tabbable; the sheet's focus
// behaviour is the BottomSheet's own, checked in a browser.
vi.mock('focus-trap-react', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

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

  it('lists topics vertically beside the posts, the long tail on request', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ tag: `T${i}`, posts: 20 - i }));
    const counts = Object.fromEntries(many.map(t => [t.tag, t.posts]));
    const onSelect = vi.fn();
    render(
      <BlogTopicSidebar
        topics={many}
        counts={counts}
        total={42}
        selected={null}
        onSelect={onSelect}
      />
    );
    const list = screen.getByRole('list', { name: 'Topics' });
    // "All posts" and the twelve most used, one per row: no sideways scroller.
    expect(within(list).getAllByRole('button')).toHaveLength(13);
    expect(within(list).getAllByRole('button')[0].textContent).toBe('All posts42');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 20 topics' }));
    expect(within(list).getAllByRole('button')).toHaveLength(21);
    fireEvent.click(within(list).getByRole('button', { name: /^T19/ }));
    expect(onSelect).toHaveBeenCalledWith('T19');
  });

  it('on a phone, one control says the topic and opens the same list in a sheet', () => {
    render(<BlogIndex posts={posts} />);
    const picker = screen.getByRole('button', { name: /Topic:\s*All posts/ });
    fireEvent.click(picker);
    const sheet = screen.getByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Topic G/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: /Topic:\s*Topic G/ })).toBeTruthy();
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
