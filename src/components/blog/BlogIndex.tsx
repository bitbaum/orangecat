'use client';

import { Search, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import type { BlogPost } from '@/lib/blog';
import { BlogNewsletter } from './BlogNewsletter';
import { BlogPostCard } from './BlogPostCard';
import { BlogTopicPicker, BlogTopicSidebar } from './BlogTopics';
import { useBlogList } from './useBlogList';

interface BlogIndexProps {
  posts: BlogPost[];
}

/**
 * The blog's list. On a desktop the topics are a vertical sidebar beside the
 * search and the posts; on a phone one "Topic" control under the search opens
 * the same list in a sheet. Nothing scrolls sideways.
 * Unfiltered, the newest post leads at full width; narrowed, every result has
 * the same card and a line says what is shown and how to undo it.
 */
export default function BlogIndex({ posts }: BlogIndexProps) {
  const list = useBlogList(posts);
  const lead = list.narrowed ? null : (list.posts[0] ?? null);
  const rest = lead ? list.posts.slice(1) : list.posts;

  const topicProps = {
    topics: list.topics,
    counts: list.topicCounts,
    total: list.searchTotal,
    selected: list.topic,
    onSelect: list.setTopic,
  };

  return (
    <div className="pb-24 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <aside className="hidden lg:block">
        <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pb-4">
          <BlogTopicSidebar {...topicProps} />
        </div>
      </aside>

      <div className="min-w-0">
        {/* Discover's field: one shape for every search box on the site. */}
        <form
          role="search"
          className="oc-discover-search mt-0 max-w-none"
          onSubmit={e => e.preventDefault()}
        >
          <Search className="h-5 w-5 flex-shrink-0 text-fg-tertiary" aria-hidden />
          <input
            type="search"
            value={list.query.q}
            onChange={e => list.setText(e.target.value)}
            placeholder="Search posts"
            aria-label="Search posts"
            autoComplete="off"
            enterKeyHint="search"
            className="oc-discover-search-input"
          />
          {list.query.q && (
            <button
              type="button"
              onClick={() => list.setText('')}
              aria-label="Clear search"
              className="flex min-h-11 min-w-11 items-center justify-center text-fg-tertiary hover:text-fg-primary"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </form>

        <div className="mt-3 lg:hidden">
          <BlogTopicPicker {...topicProps} />
        </div>

        {list.narrowed && (
          <p className="mb-0 mt-6 flex flex-wrap items-center gap-x-3 text-sm text-fg-secondary">
            <span role="status">
              {list.posts.length} {list.posts.length === 1 ? 'post' : 'posts'}
              {list.topic && (
                <>
                  {' '}
                  in <span className="font-medium text-fg-primary">{list.topic}</span>
                </>
              )}
              {list.query.q && (
                <>
                  {' '}
                  matching <span className="font-medium text-fg-primary">“{list.query.q}”</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={list.clear}
              className="min-h-11 font-medium text-fg-primary underline underline-offset-4"
            >
              Show all posts
            </button>
          </p>
        )}

        {list.posts.length > 0 ? (
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {lead && <BlogPostCard post={lead} lead />}
            {rest.map(post => (
              <BlogPostCard key={post.slug} post={post} />
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-lg border border-subtle px-6 py-16 text-center">
            <h2 className="mb-0 text-lg font-semibold text-fg-primary">No posts match</h2>
            <p className="mb-6 mt-2 text-fg-secondary">
              Try another word or topic, or see every post.
            </p>
            <Button onClick={list.clear} variant="primary">
              Show all posts
            </Button>
          </div>
        )}

        <BlogNewsletter source="blog" className="mt-16" />
      </div>
    </div>
  );
}
