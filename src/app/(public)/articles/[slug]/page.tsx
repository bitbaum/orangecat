import type { Metadata } from 'next';
import Link from '@/components/ui/Link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Clock, Lock, Users } from 'lucide-react';
import { isCurrentUserArticleAuthor, listArticleResponses } from '@/services/articles/get-article';
import { ARTICLE_COPY, deriveExcerpt } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import { metaDescription } from '@/lib/og/share-line';
import { OG_SIZE } from '@/lib/og/branding';
import { JsonLdScript } from '@/lib/seo/structured-data';
import { APP_NAME, SITE_URL } from '@/config/brand';
import { Toc, ReadingProgress } from '@bitbaum/bip-kit/react';
import '@bitbaum/bip-kit/styles.css';
import '@/lib/longform/longform.css';
import { parseLongform } from '@/lib/longform/parse';
import LongformBody from '@/lib/longform/LongformBody';
import { ShareRow } from '@/components/sharing/ShareRow';
import { xPostText } from '@/lib/og/share-line';
import { shareIntentUrl } from '@/config/share';
import { getTipReceiveInfo } from '@/domain/tips/tip-service';
import { createServerClient } from '@/lib/supabase/server';
import TipButton from '@/components/tips/TipButton';
import ArticleOwnerActions from './ArticleOwnerActions';
import ArticleInvite from './ArticleInvite';
import { AuthorAvatar, profileHref } from './ArticleAuthorAvatar';
import { getReadableArticle } from '@/services/articles/invite-server';
import { INVITE_PARAM } from '@/services/articles/invite-key';
import ArticleDiscussion from './ArticleDiscussion';
import ArticleChangeDock from '@/components/articles/ArticleChangeDock';
import ArticleReaderActions from './ArticleReaderActions';
import ArticleResponses from './ArticleResponses';
import { FormattedDate } from '@/components/ui/FormattedDate';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getReadableArticle(slug, (await searchParams)?.[INVITE_PARAM]);
  if (!article) {
    // generateMetadata resolves before the page's streaming boundary, so a
    // notFound() here can still send a real 404 status — unlike the same call
    // inside the (streamed) page body, which the root loading.tsx forces to a
    // 200 + auto-noindex "soft 404". Falls back to that safe behavior if
    // metadata itself streams.
    notFound();
  }

  const isIndexable = article.visibility === 'public';
  const canonical = `${SITE_URL}/articles/${article.slug}`;
  if (!isIndexable) {
    // No referrer: a draft's invite key is in its address and must not travel to a linked site.
    return {
      title: `Article on ${APP_NAME}`,
      robots: { index: false, follow: false },
      referrer: 'no-referrer',
    };
  }
  const ogImage = `${SITE_URL}/api/og/article/${encodeURIComponent(article.slug)}`;
  const images = [{ url: ogImage, ...OG_SIZE, alt: article.title }];
  const description = metaDescription(article.excerpt);

  return {
    title: article.title,
    description,
    // Slugs are user-authored (title + random suffix) and duplicate-prone —
    // pin the canonical URL so near-duplicate titles don't split ranking.
    alternates: { canonical },
    openGraph: {
      title: article.title,
      description,
      type: 'article',
      siteName: APP_NAME,
      publishedTime: article.publishedAt,
      authors: [article.author.name],
      images,
      url: canonical,
    },
    twitter: {
      card: 'summary_large_image',
      title: article.title,
      description,
      images,
    },
  };
}

export default async function ArticlePage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const invite = (await searchParams)?.[INVITE_PARAM];
  const article = await getReadableArticle(slug, invite);
  if (!article) {
    notFound();
  }

  // ONE long-form pipeline: bip-kit typed blocks + reference renderer — the
  // same parse and renderer the studio blog uses. Typed blocks are the
  // security model for this user-authored markdown: no HTML passthrough
  // exists, so there is nothing to sanitize away.
  const { blocks, toc } = parseLongform(article.body);

  const [isOwner, responses] = await Promise.all([
    isCurrentUserArticleAuthor(article.authorProfileId),
    article.visibility === 'public' ? listArticleResponses(article.slug) : Promise.resolve([]),
  ]);

  // Offer Tip only to an author who can receive it. Asked inside the dialog,
  // the answer came after the dialog had promised "straight to their wallet".
  const canTip = article.author.username
    ? ((
        await getTipReceiveInfo(await createServerClient(), article.author.username, {
          notifyDeadEnd: false,
        }).catch(() => null)
      )?.canReceive ?? false)
    : false;

  // An excerpt the author did not write is the opening paragraph again; shown
  // above the body it reads as a duplicate. Feeds and metadata still use it.
  const showExcerpt = !!article.excerpt && article.excerpt !== deriveExcerpt(article.body);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.excerpt,
    datePublished: article.publishedAt,
    author: { '@type': 'Person', name: article.author.name },
    publisher: { '@type': 'Organization', name: APP_NAME, url: SITE_URL },
    url: `${SITE_URL}/articles/${article.slug}`,
    ...(article.coverImage ? { image: article.coverImage } : {}),
  };

  const authorHref = profileHref(article.author.username, article.author.id);
  const shareUrl = `${SITE_URL}/articles/${article.slug}`;

  return (
    <>
      {article.visibility === 'public' && <JsonLdScript data={jsonLd} />}
      <ReadingProgress />
      <div className="min-h-screen bg-surface-page pt-20 pb-24 text-fg-primary">
        <article className="mx-auto w-full max-w-[680px] px-5">
          <Link
            href={ROUTES.ARTICLES}
            className="mb-8 inline-flex items-center gap-1.5 text-sm text-fg-secondary transition-colors hover:text-fg-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            {ARTICLE_COPY.reader.back}
          </Link>

          {article.coverImage && (
            // eslint-disable-next-line @next/next/no-img-element -- cover may be an Openverse or user-pasted URL on any host; next/image would throw for hosts outside images.remotePatterns
            <img
              src={article.coverImage}
              alt=""
              className="mb-10 aspect-[2/1] w-full rounded-md border border-subtle object-cover"
            />
          )}

          <header className="mb-10">
            {article.respondTo && (
              <p className="mb-4 text-sm text-fg-secondary">
                In response to{' '}
                <Link
                  href={ROUTES.ARTICLE(article.respondTo.slug)}
                  className="font-medium text-fg-primary underline underline-offset-4"
                >
                  {article.respondTo.title}
                </Link>{' '}
                by {article.respondTo.author}
              </p>
            )}
            <h1 className="font-heading text-4xl font-semibold leading-[1.15] tracking-display text-fg-primary sm:text-5xl">
              {article.title}
            </h1>
            {showExcerpt && (
              <p className="mt-5 text-xl leading-relaxed text-fg-secondary">{article.excerpt}</p>
            )}

            <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3 border-y border-subtle py-4 text-sm text-fg-secondary">
              <Link
                href={authorHref}
                className="flex items-center gap-2.5 text-fg-primary transition-opacity hover:opacity-80"
              >
                <AuthorAvatar url={article.author.avatarUrl} name={article.author.name} size="sm" />
                <span className="font-medium">{article.author.name}</span>
              </Link>
              <span aria-hidden className="text-fg-tertiary">
                ·
              </span>
              <time dateTime={article.publishedAt}>
                <FormattedDate value={article.publishedAt} mode="long" />
              </time>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                {article.readingTime} min read
              </span>
              {article.visibility === 'private' && (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-raised px-2 py-0.5 text-xs text-fg-secondary">
                  <Lock className="h-3.5 w-3.5" />
                  {isOwner ? ARTICLE_COPY.reader.privateNotice : ARTICLE_COPY.invite.invitedNotice}
                </span>
              )}
              {article.visibility === 'followers' && (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-raised px-2 py-0.5 text-xs text-fg-secondary">
                  <Users className="h-3.5 w-3.5" />
                  {ARTICLE_COPY.reader.followersNotice}
                </span>
              )}
            </div>
          </header>

          {/* On xl the sticky, scroll-spying TOC gets a rail to the right of
              the article column; it hides itself under 3 headings, so short
              pieces render a clean single column. */}
          <div data-article-body className="xl:relative">
            <div className="[&_.bp-article]:px-0 [&>.bp-article>*:first-child]:mt-0">
              <LongformBody blocks={blocks} />
            </div>
            <aside className="hidden xl:absolute xl:left-full xl:top-0 xl:ml-12 xl:block xl:h-full xl:w-[240px]">
              <Toc items={toc} />
            </aside>
          </div>

          {/* Footer: author card + share + write-your-own CTA */}
          <footer className="mt-14 border-t border-subtle pt-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <Link
                href={authorHref}
                className="flex items-center gap-3 transition-opacity hover:opacity-80"
              >
                <AuthorAvatar url={article.author.avatarUrl} name={article.author.name} size="md" />
                <span>
                  <span className="block text-xs text-fg-tertiary">Written by</span>
                  <span className="block font-semibold text-fg-primary">{article.author.name}</span>
                </span>
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                {canTip && article.author.username && (
                  <TipButton
                    username={article.author.username}
                    recipientName={article.author.name}
                  />
                )}
                {isOwner && <ArticleOwnerActions articleId={article.id} slug={article.slug} />}
              </div>
            </div>

            {isOwner && article.visibility === 'private' && (
              <ArticleInvite articleId={article.id} slug={article.slug} />
            )}

            <ArticleReaderActions
              slug={article.slug}
              shareUrl={shareUrl}
              isPublic={article.visibility === 'public'}
            />

            {(isOwner || article.visibility !== 'private') && (
              <ShareRow
                className="mt-6"
                labels={{ landmark: 'Share this article' }}
                url={shareUrl}
                title={article.title}
                text={xPostText(article.title, article.excerpt)}
                summary={article.excerpt}
                audience={article.visibility === 'public' ? 'public' : 'restricted'}
                crossPost={{
                  label: `Post on ${APP_NAME}`,
                  href: shareIntentUrl(SITE_URL, { url: shareUrl, title: article.title }),
                  newTab: false,
                }}
              />
            )}
          </footer>

          {(article.visibility === 'public' || isOwner) && (
            <>
              <ArticleResponses responses={responses} parentSlug={article.slug} />
              <ArticleDiscussion
                articleId={article.id}
                authorName={article.author.name}
                articlePath={ROUTES.ARTICLE(article.slug)}
                isOwner={isOwner}
              />
            </>
          )}
        </article>
      </div>
      <ArticleChangeDock
        article={article}
        isOwner={isOwner}
        invite={!isOwner && typeof invite === 'string' ? invite : undefined}
      />
    </>
  );
}
