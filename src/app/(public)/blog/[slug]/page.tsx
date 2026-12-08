import { Metadata } from 'next';
import Link from '@/components/ui/Link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Toc, ReadingProgress } from '@bitbaum/bip-kit/react';
import '@bitbaum/bip-kit/styles.css';
import '@/lib/longform/longform.css';
import { getBlogPost, getBlogPostSlugs, getPublishedPosts } from '@/lib/blog';
import LongformBody from '@/lib/longform/LongformBody';
import { BlogNewsletter } from '@/components/blog/BlogNewsletter';
import { BLOG_TAG_PARAM } from '@/components/blog/blogList';
import { ShareRow } from '@/components/sharing/ShareRow';
import { FormattedDate } from '@/components/ui/FormattedDate';
import { metaDescription, xPostText } from '@/lib/og/share-line';
import { OG_SIZE } from '@/lib/og/branding';
import { JsonLdScript } from '@/lib/seo/structured-data';
import { APP_NAME, SITE_URL } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { shareIntentUrl } from '@/config/share';

// Filesystem-sourced markdown. Static generation with hourly revalidation
// gives the CDN cache back; force-dynamic was wasteful here.
export const revalidate = 3600;

const topicHref = (tag: string) => `${ROUTES.BLOG}?${BLOG_TAG_PARAM}=${encodeURIComponent(tag)}`;

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
}

// Generate static paths for all blog posts
export async function generateStaticParams() {
  const slugs = getBlogPostSlugs();
  return slugs.map(slug => ({ slug }));
}

// Generate metadata for each blog post
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    return {
      title: 'Post Not Found',
    };
  }

  // Dynamically rendered share card — without an image, chat apps and social
  // feeds show a bare text link.
  const ogImage = `${SITE_URL}/api/og/blog/${slug}`;
  const images = [{ url: ogImage, ...OG_SIZE, alt: post.title }];
  const description = metaDescription(post.excerpt);

  return {
    title: post.title,
    description,
    alternates: { canonical: `${SITE_URL}/blog/${slug}` },
    openGraph: {
      title: post.title,
      description,
      type: 'article',
      publishedTime: post.date,
      authors: [post.author || `${APP_NAME} Team`],
      tags: post.tags,
      url: `${SITE_URL}/blog/${slug}`,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description,
      images,
    },
  };
}

export default async function BlogPost({ params }: PageProps) {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    notFound();
  }

  // ONE long-form pipeline: bip-kit typed blocks + reference renderer — the
  // same normalization, parse and renderer the community articles use.
  const { blocks, toc } = post;

  // Newest first, so the post before this one in the list is the newer one.
  const posts = getPublishedPosts();
  const index = posts.findIndex(p => p.slug === slug);
  const newer = index > 0 ? posts[index - 1] : null;
  const older = index >= 0 && index < posts.length - 1 ? posts[index + 1] : null;

  const postUrl = `${SITE_URL}/blog/${slug}`;

  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.excerpt,
    datePublished: post.date,
    author: {
      '@type': 'Person',
      name: post.author || `${APP_NAME} Team`,
    },
    publisher: {
      '@type': 'Organization',
      name: APP_NAME,
      url: SITE_URL,
    },
    url: postUrl,
    ...(post.tags?.length && { keywords: post.tags.join(', ') }),
  };

  return (
    <>
      <JsonLdScript data={articleJsonLd} />
      <ReadingProgress />
      <div className="min-h-screen bg-surface-page pt-20 pb-24 text-fg-primary">
        {/* The same frame as a community article (/articles/[slug]): one
            680px column holds the back link, the header and the text, so the
            title, the byline and the first line share one left edge. */}
        <article className="mx-auto w-full max-w-[680px] px-5">
          <Link
            href={ROUTES.BLOG}
            className="mb-8 inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-secondary transition-colors hover:text-fg-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Blog
          </Link>

          {/* The same header anatomy as a post's card in the list: topic,
              title, summary, then one quiet line of who, when and how long. */}
          <header className="mb-10">
            {post.tags[0] && (
              <Link
                href={topicHref(post.tags[0])}
                className="mb-3 inline-flex items-center text-xs font-medium uppercase tracking-caps text-fg-tertiary transition-colors hover:text-fg-primary"
              >
                {post.tags[0]}
              </Link>
            )}
            <h1 className="mb-0 font-heading text-4xl font-semibold leading-[1.15] tracking-display text-fg-primary text-balance sm:text-5xl">
              {post.title}
            </h1>
            <p className="mb-0 mt-5 text-xl leading-relaxed text-fg-secondary text-pretty">
              {post.excerpt}
            </p>
            <p className="mb-0 mt-7 border-y border-subtle py-4 text-sm text-fg-secondary">
              <span className="font-medium text-fg-primary">{post.author}</span>
              <span aria-hidden> · </span>
              <time dateTime={post.date}>
                <FormattedDate value={post.date} mode="long" />
              </time>
              <span aria-hidden> · </span>
              {post.readTime}
            </p>
          </header>

          {/* On xl the TOC gets a rail to the right of the column; it hides
              itself under 3 headings. */}
          <div className="xl:relative">
            <div className="[&_.bp-article]:px-0 [&>.bp-article>*:first-child]:mt-0">
              <LongformBody blocks={blocks} />
            </div>
            <aside className="hidden xl:absolute xl:left-full xl:top-0 xl:ml-12 xl:block xl:h-full xl:w-[240px]">
              <Toc items={toc} />
            </aside>
          </div>

          <footer className="mt-14 border-t border-subtle pt-8">
            {post.tags.length > 0 && (
              <nav aria-label="Topics of this post" className="oc-discover-chips mt-0">
                {post.tags.map(tag => (
                  <Link key={tag} href={topicHref(tag)} className="oc-discover-chip">
                    {tag}
                  </Link>
                ))}
              </nav>
            )}

            {/* The one way anything on OrangeCat is shared — the same row as a
                community article. */}
            <ShareRow
              className="mt-6"
              labels={{ landmark: 'Share this post' }}
              url={postUrl}
              title={post.title}
              text={xPostText(post.title, post.excerpt)}
              summary={post.excerpt}
              audience="public"
              crossPost={{
                label: `Post on ${APP_NAME}`,
                href: shareIntentUrl(SITE_URL, { url: postUrl, title: post.title }),
                newTab: false,
              }}
            />

            {(newer || older) && (
              <nav aria-label="More posts" className="mt-10 grid gap-4 sm:grid-cols-2">
                {older ? (
                  <Link
                    href={`${ROUTES.BLOG}/${older.slug}`}
                    className="flex min-h-11 flex-col rounded-lg border border-subtle p-4 transition-colors hover:border-strong"
                  >
                    <span className="text-xs text-fg-tertiary">Older post</span>
                    <span className="mt-1 font-medium text-fg-primary">{older.title}</span>
                  </Link>
                ) : (
                  <span aria-hidden className="hidden sm:block" />
                )}
                {newer && (
                  <Link
                    href={`${ROUTES.BLOG}/${newer.slug}`}
                    className="flex min-h-11 flex-col rounded-lg border border-subtle p-4 text-left transition-colors hover:border-strong sm:text-right"
                  >
                    <span className="text-xs text-fg-tertiary">Newer post</span>
                    <span className="mt-1 font-medium text-fg-primary">{newer.title}</span>
                  </Link>
                )}
              </nav>
            )}

            <BlogNewsletter source="blog-post" className="mt-12" />
          </footer>
        </article>
      </div>
    </>
  );
}
