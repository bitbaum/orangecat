import Link from 'next/link';
import { FormattedDate } from '@/components/ui/FormattedDate';
import { ROUTES } from '@/config/routes';
import { cn } from '@/lib/utils';
import type { BlogPost } from '@/lib/blog';

interface BlogPostCardProps {
  post: BlogPost;
  /** The newest post, opening the unfiltered list: wider, larger, the full summary. */
  lead?: boolean;
}

/**
 * One anatomy for every post in the list: topic, title, summary, date and
 * length. The footer sits on the card's floor, so cards of one row end on one
 * line however long their summaries run. Topics are a word above the title,
 * not tag-shaped pills: those read as buttons that did nothing.
 */
export function BlogPostCard({ post, lead = false }: BlogPostCardProps) {
  const topic = post.tags[0];

  return (
    // The whole card is the target: the title link's ::after covers it, so a
    // tap on the summary opens the post and the link's name stays the title.
    <article
      className={cn(
        'oc-card-link relative flex h-full flex-col rounded-lg border border-subtle bg-surface-base',
        lead ? 'p-6 sm:p-10 md:col-span-2 lg:col-span-3' : 'p-6'
      )}
    >
      {topic && (
        <p className="mb-3 text-xs font-medium uppercase tracking-caps text-fg-tertiary">
          {lead ? `Latest · ${topic}` : topic}
        </p>
      )}
      <h2
        className={cn(
          'mb-0 font-heading font-semibold tracking-display text-fg-primary text-balance',
          lead ? 'max-w-3xl text-2xl leading-tight sm:text-4xl' : 'text-xl leading-snug'
        )}
      >
        <Link href={`${ROUTES.BLOG}/${post.slug}`} className="after:absolute after:inset-0">
          {post.title}
        </Link>
      </h2>
      <p
        className={cn(
          'mb-0 mt-3 text-fg-secondary text-pretty',
          lead ? 'max-w-3xl text-lg leading-relaxed' : 'line-clamp-3 text-base'
        )}
      >
        {post.excerpt}
      </p>
      <p className="mb-0 mt-auto pt-6 text-sm text-fg-tertiary">
        <time dateTime={post.date}>
          <FormattedDate value={post.date} mode="isoDay" />
        </time>
        <span aria-hidden> · </span>
        {post.readTime}
      </p>
    </article>
  );
}
