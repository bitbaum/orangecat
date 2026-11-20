import { cn } from '@/lib/utils';
import NewsletterSignup from './NewsletterSignup';

interface BlogNewsletterProps {
  /** Which page captured the signup, for attribution. */
  source: string;
  className?: string;
}

/**
 * The one way to follow the blog, at the foot of the index and of every post:
 * what a reader who liked the piece can do next. The mailing list only
 * collects addresses today, so the copy promises no mail.
 */
export function BlogNewsletter({ source, className }: BlogNewsletterProps) {
  return (
    <section
      aria-labelledby="blog-follow"
      className={cn(
        '@container rounded-lg border border-subtle bg-surface-raised p-6 sm:p-8',
        className
      )}
    >
      {/* Side by side only when the box itself is wide: in a post's 680px
          column the form was squeezed to half of it. */}
      <div className="grid gap-6 @3xl:grid-cols-2 @3xl:items-center">
        <div>
          <h2
            id="blog-follow"
            className="mb-0 font-heading text-xl font-semibold text-fg-primary sm:text-2xl"
          >
            Follow the blog
          </h2>
          <p className="mb-0 mt-2 text-fg-secondary">
            Leave your email for the mailing list. Every post is also in the RSS feed the day it is
            published.
          </p>
        </div>
        <NewsletterSignup source={source} />
      </div>
    </section>
  );
}
