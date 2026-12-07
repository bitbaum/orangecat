'use client';

import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from '@/components/ui/Link';
import Loading from '@/components/Loading';
import PostComposerMobile from '@/components/timeline/PostComposerMobile';
import { useRequireAuth } from '@/hooks/useAuthRedirects';
import { APP_NAME } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { composeShareText, parseShareIntent } from '@/config/share';
import { TIMELINE_COPY } from '@/config/timeline';

/**
 * /share?url=&title=&text= — Share on OrangeCat.
 *
 * The composer, open and prefilled, the way x.com/intent/post opens X's.
 * Any page can link here: Loki's Thoughts, OrangeCat's own pages, a site
 * that is not ours. Signed out, useRequireAuth sends the reader to sign in
 * with this URL as `from`, so they come back to the same prefilled post.
 * Posting lands on the timeline where the post now is.
 */
function ShareContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading, isAuthenticated } = useRequireAuth();
  const intent = useMemo(
    () => (searchParams ? parseShareIntent(searchParams) : null),
    [searchParams]
  );

  if (isLoading) {
    return <Loading fullScreen contextual message="Opening the composer…" />;
  }
  if (!isAuthenticated || !user) {
    return <Loading fullScreen contextual message="Redirecting to login..." />;
  }
  if (!intent) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-base font-normal text-fg-primary">Nothing to share.</h1>
        <p className="text-sm text-fg-secondary">
          This page expects a link: <code className="text-fg-tertiary">/share?url=…</code>
        </p>
        <Link
          href={ROUTES.TIMELINE}
          className="text-sm text-fg-primary underline underline-offset-4 hover:text-fg-secondary"
        >
          Go to your timeline
        </Link>
      </div>
    );
  }

  const done = () => router.push(ROUTES.TIMELINE);
  return (
    <>
      {/* The full-screen composer has a bar, not a heading; the page still needs its h1. */}
      <h1 className="sr-only">Share on {APP_NAME}</h1>
      <PostComposerMobile
        fullScreen
        isOpen
        autoFocus
        showProjectSelection
        initialContent={composeShareText(intent)}
        placeholder={TIMELINE_COPY.composePlaceholder}
        buttonText={TIMELINE_COPY.postButton}
        onClose={done}
        onSuccess={done}
      />
    </>
  );
}

export default function SharePage() {
  return (
    <Suspense fallback={<Loading fullScreen contextual message="Opening the composer…" />}>
      <ShareContent />
    </Suspense>
  );
}
