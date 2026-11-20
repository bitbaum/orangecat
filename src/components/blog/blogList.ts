import { parseQuery, type ListQuery, type ListSpec } from 'listkit';
import type { BlogPost } from '@/lib/blog';

/**
 * The blog index as a listkit query: what a reader can narrow it by, how it is
 * ordered, and its round trip through the URL. The rules (empty selection
 * filters nothing, counts with a facet's own selection lifted, every search
 * word must match, folded) are the package's; this file only names the fields.
 */

/** The query parameter a post's topic links with: /blog?tag=BiasLens. */
export const BLOG_TAG_PARAM = 'tag';

/**
 * The studio blog is a few dozen static posts filtered in the browser, so
 * there is no paging: one page holds them all (listkit's ceiling).
 */
const ALL_ON_ONE_PAGE = 200;

export interface TopicUse {
  tag: string;
  /** How many published posts carry it. */
  posts: number;
}

/** Every topic, most used first, then by name — the order the filter offers them in. */
export function topicsByUse(posts: readonly BlogPost[]): TopicUse[] {
  const uses = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.tags) {
      uses.set(tag, (uses.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(uses, ([tag, count]) => ({ tag, posts: count })).sort(
    (a, b) => b.posts - a.posts || a.tag.localeCompare(b.tag)
  );
}

export function blogListSpec(posts: readonly BlogPost[]): ListSpec<BlogPost> {
  return {
    facets: [
      {
        key: BLOG_TAG_PARAM,
        kind: 'one',
        value: post => post.tags,
        options: topicsByUse(posts).map(t => t.tag),
      },
    ],
    // Most important first: a word in the title outranks the same word in a topic or the excerpt.
    search: { text: post => [post.title, ...post.tags, post.excerpt] },
    sorts: [{ key: 'newest', by: [post => post.date] }],
    defaultSort: 'newest',
    defaultDir: 'desc',
    defaultPageSize: ALL_ON_ONE_PAGE,
  };
}

/**
 * Read the query from a location's search string. A topic arrives in any case
 * (an old link, a hand-typed `?tag=bitcoin`) and is matched to the blog's own
 * spelling before listkit validates it against the known topics.
 */
export function readBlogQuery(search: string, spec: ListSpec<BlogPost>): ListQuery {
  const params = new URLSearchParams(search);
  const wanted = params.get(BLOG_TAG_PARAM)?.toLowerCase();
  if (wanted) {
    const options = spec.facets.find(f => f.key === BLOG_TAG_PARAM)?.options ?? [];
    const match = options.find(tag => tag.toLowerCase() === wanted);
    if (match) {
      params.set(BLOG_TAG_PARAM, match);
    }
  }
  return parseQuery(params, spec);
}

export function selectedTopic(query: ListQuery): string | null {
  return query.facets[BLOG_TAG_PARAM]?.[0] ?? null;
}

export function withTopic(query: ListQuery, tag: string | null): ListQuery {
  return { ...query, facets: { ...query.facets, [BLOG_TAG_PARAM]: tag ? [tag] : [] } };
}
