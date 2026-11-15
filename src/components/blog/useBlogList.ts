'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { applyQuery, emptyQuery, isNarrowed, matches, writeQuery, type ListQuery } from 'listkit';
import type { BlogPost } from '@/lib/blog';
import {
  BLOG_TAG_PARAM,
  blogListSpec,
  readBlogQuery,
  selectedTopic,
  topicsByUse,
  withTopic,
} from './blogList';

/**
 * The blog index's state: the query, the posts it leaves, and the URL kept in
 * step so a filtered view can be shared and reloaded. The page is prerendered
 * as the full list; the URL is read after mount.
 */
export function useBlogList(posts: BlogPost[]) {
  const spec = useMemo(() => blogListSpec(posts), [posts]);
  const topics = useMemo(() => topicsByUse(posts), [posts]);
  const [query, setQuery] = useState<ListQuery>(() => emptyQuery(spec));

  useEffect(() => {
    setQuery(readBlogQuery(window.location.search, spec));
  }, [spec]);

  const update = useCallback(
    (next: ListQuery) => {
      // replace, not push: typing a search must not leave one history entry per letter.
      const params = writeQuery(new URLSearchParams(window.location.search), next, spec, query);
      const url = new URL(window.location.href);
      url.search = params.toString();
      window.history.replaceState(window.history.state, '', url);
      setQuery(next);
    },
    [spec, query]
  );

  const result = useMemo(() => applyQuery(posts, spec, query), [posts, spec, query]);
  // The "All posts" count: what the search leaves before a topic narrows it.
  const searchTotal = useMemo(
    () => matches(posts, spec, withTopic(query, null)).length,
    [posts, spec, query]
  );

  return {
    query,
    posts: result.rows,
    narrowed: isNarrowed(query),
    topics,
    /** Posts each topic would leave, given the current search. */
    topicCounts: result.counts[BLOG_TAG_PARAM] ?? {},
    searchTotal,
    topic: selectedTopic(query),
    setTopic: (tag: string | null) => update(withTopic(query, tag)),
    setText: (q: string) => update({ ...query, q }),
    clear: () => update(emptyQuery(spec)),
  };
}
