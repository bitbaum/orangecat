import type { Metadata } from 'next';
import Link from '@/components/ui/Link';
import { Rss } from 'lucide-react';
import { getPublishedPosts } from '@/lib/blog';
import BlogIndex from '@/components/blog/BlogIndex';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { APP_NAME } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { pageMetadata } from '@/lib/seo/metadata';

const BLOG_DESCRIPTION =
  'What we are building, what works today and what does not yet, written as it ships.';

export const metadata: Metadata = pageMetadata({
  title: 'Blog',
  shareTitle: `${APP_NAME} Blog`,
  description: BLOG_DESCRIPTION,
  path: ROUTES.BLOG,
});

export default function BlogPage() {
  return (
    <div className="min-h-screen bg-surface-page">
      <div className={PUBLIC_PAGE_WIDTH.wide}>
        <PublicPageHeader
          align="start"
          title="Blog"
          lede={BLOG_DESCRIPTION}
          meta={
            <Link
              href={ROUTES.RSS}
              className="inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 text-fg-secondary transition-colors hover:text-fg-primary"
            >
              <Rss className="h-4 w-4" aria-hidden />
              Subscribe via RSS
            </Link>
          }
        />
        <BlogIndex posts={getPublishedPosts()} />
      </div>
    </div>
  );
}
