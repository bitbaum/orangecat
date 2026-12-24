'use client';

import { Suspense, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useRequireAuth } from '@/hooks/useAuthRedirects';
import { ROUTES } from '@/config/routes';
import Button from '@/components/ui/Button';
import { bodyWithAttribution, type ImportedArticle } from '@/services/articles/import-source';
import { consumeArticleHandoff } from '@/services/articles/handoff';
import type { ArticleResponseRef } from '@/services/articles/types';
import ArticleComposer from './ArticleComposer';
import type { ArticlePrefill } from './ImportNotice';

type Import =
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'ready'; prefill: ArticlePrefill }
  | { state: 'failed'; message: string };

/**
 * `?import=<fleet article JSON url>` seeds the composer with an article from a
 * sister product (BiasLens's "Post on OrangeCat"); `?project=` chooses one of
 * the writer's projects to post it on too. The link contract is documented once,
 * in `src/services/articles/import-source.ts`. The server proxy checks the
 * host; this only waits for the answer.
 */
function useImport(url: string | null): Import {
  const [value, setValue] = useState<Import>(url ? { state: 'loading' } : { state: 'none' });
  useEffect(() => {
    if (!url) {
      return;
    }
    let cancelled = false;
    fetch(`/api/articles/import?url=${encodeURIComponent(url)}`)
      .then(async response => {
        const payload = (await response.json()) as {
          success?: boolean;
          data?: ImportedArticle;
          error?: { message?: string };
        };
        if (cancelled) {
          return;
        }
        if (!payload.success || !payload.data) {
          setValue({
            state: 'failed',
            message: payload.error?.message ?? 'That article could not be brought over.',
          });
          return;
        }
        const article = payload.data;
        setValue({
          state: 'ready',
          prefill: {
            title: article.title,
            excerpt: article.excerpt,
            body: bodyWithAttribution(article),
            host: article.host,
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setValue({ state: 'failed', message: 'That article could not be brought over.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  return value;
}

function readStudioArticleLink(params: Pick<URLSearchParams, 'get'>): ArticlePrefill | undefined {
  const body = params.get('body')?.trim();
  if (params.get('source') !== 'studio' || !body) {
    return undefined;
  }
  const cover = params.get('cover') ?? '';
  return {
    title: (params.get('title') ?? '').slice(0, 200),
    body: body.slice(0, 20_000),
    coverImage: /^https:\/\//.test(cover) ? cover : undefined,
    host: 'The Studio',
  };
}

function Spinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-page">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-subtle border-t-accent-warm" />
    </div>
  );
}

function useRespondTo(slug: string | null): ArticleResponseRef | undefined {
  const [target, setTarget] = useState<ArticleResponseRef | undefined>(undefined);
  useEffect(() => {
    if (!slug) {
      return;
    }
    let cancelled = false;
    fetch(`/api/articles/context?slug=${encodeURIComponent(slug)}`)
      .then(async res => {
        const json = (await res.json()) as { success?: boolean; data?: ArticleResponseRef };
        if (!cancelled && json.success && json.data?.slug) {
          setTarget(json.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [slug]);
  return target;
}

function NewArticle() {
  const { user, isLoading } = useRequireAuth();
  const params = useSearchParams();
  const pathname = usePathname();
  const importUrl = params.get('import');
  const projectParam = params.get('project');
  const respondToSlug = params.get('respondTo');
  const wantsHandoff = params.get('handoff') === '1';
  const imported = useImport(importUrl);
  const respondTo = useRespondTo(respondToSlug);
  const [handoffPrefill] = useState<ArticlePrefill | undefined>(() => {
    // The Studio, on its own site since 2026-12-18, links here with the work
    // in the address (?source=studio&title=&body=&cover=); it cannot write
    // this origin's sessionStorage. The page is behind sign-in, so the link
    // survives the sign-in bounce as `from`.
    const linked = readStudioArticleLink(params);
    if (linked) {
      return linked;
    }
    if (!wantsHandoff || typeof window === 'undefined') {
      return undefined;
    }
    const h = consumeArticleHandoff();
    if (!h) {
      return undefined;
    }
    return {
      title: h.title ?? '',
      body: h.body,
      coverImage: h.coverImage,
      host: h.source === 'studio' ? 'The Studio' : 'your wall post',
    };
  });
  const prefill = imported.state === 'ready' ? imported.prefill : handoffPrefill;
  // The link's context (what to import, which project) survives signing in.
  const query = params.toString();
  const signInHref = `${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(
    query ? `${pathname}?${query}` : pathname
  )}`;

  if (isLoading || imported.state === 'loading') {
    return <Spinner />;
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface-page px-6 text-center">
        <p className="text-fg-secondary">Sign in to write an article.</p>
        <Button href={signInHref} variant="accent">
          Sign in
        </Button>
      </div>
    );
  }

  return (
    <>
      {imported.state === 'failed' && (
        <p
          role="alert"
          className="mx-auto w-full max-w-[720px] px-5 pt-8 text-sm text-status-negative"
        >
          {imported.message} You can still write it here.
        </p>
      )}
      <ArticleComposer
        key={`${user.id}:${importUrl ?? (wantsHandoff ? 'handoff' : 'new')}:${projectParam ?? ''}:${respondToSlug ?? ''}`}
        user={{ id: user.id }}
        prefill={prefill}
        projectParam={projectParam}
        respondTo={respondTo}
        responding={!!respondToSlug}
      />
    </>
  );
}

export default function NewArticlePage() {
  return (
    <Suspense fallback={<Spinner />}>
      <NewArticle />
    </Suspense>
  );
}
