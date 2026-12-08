'use client';

import BottomSheet from '@/components/ui/BottomSheet';
import { ShareRow, type CrossPost } from '@/components/sharing/ShareRow';
import { APP_NAME, SITE_URL } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { useLinkCard } from '@/hooks/useLinkCard';
import { postShareTarget } from '@/lib/seo/post-share';
import { articleCardUrl, postCardUrl } from '@/lib/seo/post-metadata';
import { findInternalLink } from '@/lib/unfurl/internal-link';
import { postAuthor, postAuthorSource } from '@/utils/byline';
import type { TimelineDisplayEvent } from '@/types/timeline';

/**
 * "Share" on a wall post: repost it here, or take its link anywhere else.
 * Signed out, "Repost on OrangeCat" is the way in — it opens sign-up and
 * comes back to this post. What goes out (the article's URL for an article,
 * your own words without your name in front of them) is postShareTarget's.
 */
export function PostShareSheet({
  event,
  isOpen,
  onClose,
  signedIn,
  viewerId,
  onRepost,
}: {
  event: TimelineDisplayEvent;
  isOpen: boolean;
  onClose: () => void;
  signedIn: boolean;
  /** The signed-in person's profile id, to tell their own posts apart. */
  viewerId?: string | null;
  onRepost?: () => void;
}) {
  const isSimpleRepost = Boolean(event.metadata?.is_repost && !event.metadata?.is_quote_repost);
  const source = postAuthorSource(event.actor, event.metadata, isSimpleRepost);
  const text =
    (isSimpleRepost ? event.metadata?.original_description : event.description) ||
    event.title ||
    '';
  const found = findInternalLink(text);
  // Shared with the post's own card (useLinkCard caches per URL).
  const { card } = useLinkCard(isOpen && found ? found.url : null);
  const target = postShareTarget(
    {
      id: event.id,
      visibility: event.visibility,
      title: event.title,
      text,
      metadata: event.metadata,
      authorName: postAuthor(source).name,
      viewerIsAuthor: Boolean(viewerId && source.id === viewerId),
      linked: found ? { url: found.url, card } : null,
    },
    SITE_URL
  );

  const repostLabel = `Repost on ${APP_NAME}`;
  const crossPost: CrossPost | undefined = signedIn
    ? onRepost
      ? {
          label: repostLabel,
          onClick: () => {
            onClose();
            onRepost();
          },
        }
      : undefined
    : {
        label: repostLabel,
        href: `${ROUTES.AUTH_REGISTER}&from=${encodeURIComponent(ROUTES.POST(event.id))}`,
        // Sign-up is part of this app: stay in the tab.
        newTab: false,
      };

  const articleSlug =
    event.metadata?.is_article === true && typeof event.metadata?.article?.slug === 'string'
      ? event.metadata.article.slug
      : null;
  const shareCardPreviewUrl =
    target.audience === 'public'
      ? articleSlug
        ? articleCardUrl(SITE_URL, `/articles/${articleSlug}`)
        : postCardUrl(SITE_URL, event.id)
      : null;

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Share post">
      <div className="space-y-4 p-4">
        {shareCardPreviewUrl && (
          <div className="overflow-hidden rounded-lg border border-subtle bg-surface-raised/30">
            {/* eslint-disable-next-line @next/next/no-img-element -- dynamic /api/og share card */}
            <img
              src={shareCardPreviewUrl}
              alt="Link preview card"
              className="aspect-[1200/630] w-full object-cover"
            />
          </div>
        )}
        <ShareRow
          url={target.url}
          // Only a public post's words travel with its link (postShareTarget).
          title={target.title}
          text={target.text}
          summary={target.summary}
          audience={target.audience}
          crossPost={crossPost}
        />
      </div>
    </BottomSheet>
  );
}
