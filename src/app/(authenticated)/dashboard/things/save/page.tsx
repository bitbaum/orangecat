'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from '@/components/ui/Link';
import Button from '@/components/ui/Button';
import Loading from '@/components/Loading';
import { useRequireAuth } from '@/hooks/useAuthRedirects';
import { API_ROUTES } from '@/config/api-routes';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { readThingsSaveIntent } from '@/domain/creative/save-intent';

/**
 * /dashboard/things/save?title=&content=&tags=&source=studio — keep a work
 * made elsewhere in My things. The Studio (its own site since 2026-12-18)
 * links here instead of holding an OrangeCat token: the person sees what will
 * be saved and saves it themselves, signed in here. The document is the one
 * the Studio saved when it lived here (studioWorkToDocument): the Cat can
 * read it, only its owner sees it until they share it.
 */
function SaveContent() {
  const params = useSearchParams();
  const { user, isLoading, isAuthenticated } = useRequireAuth();
  const intent = useMemo(() => (params ? readThingsSaveIntent(params) : null), [params]);
  const [state, setState] = useState<
    | { kind: 'idle' }
    | { kind: 'saving' }
    | { kind: 'saved'; id: string }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' });

  if (isLoading) {
    return <Loading fullScreen contextual message="Opening…" />;
  }
  if (!isAuthenticated || !user) {
    return <Loading fullScreen contextual message="Redirecting to login..." />;
  }
  if (!intent) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-base font-normal text-fg-primary">Nothing to save.</h1>
        <Link
          href={ROUTES.DASHBOARD.THINGS}
          className="text-sm text-fg-primary underline underline-offset-4"
        >
          Go to My things
        </Link>
      </div>
    );
  }

  async function save() {
    if (!intent) {
      return;
    }
    setState({ kind: 'saving' });
    try {
      const response = await fetch(API_ROUTES.DOCUMENTS.BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(intent.document),
      });
      const result = await response.json().catch(() => null);
      const id = result?.data?.id;
      if (!response.ok || !result?.success || typeof id !== 'string') {
        throw new Error(result?.error?.message || 'Could not save this. Try again.');
      }
      setState({ kind: 'saved', id });
    } catch (e) {
      setState({
        kind: 'error',
        message: e instanceof Error ? e.message : 'Could not save this. Try again.',
      });
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-10">
      <p className="text-sm text-fg-tertiary">From {intent.sourceLabel}</p>
      <h1 className="mt-1 font-heading text-2xl font-semibold text-fg-primary">
        {intent.document.title}
      </h1>
      <pre className="mt-5 max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-lg border border-subtle bg-surface-base p-4 font-sans text-sm text-fg-secondary">
        {intent.document.content}
      </pre>
      {state.kind === 'saved' ? (
        <div role="status" className="mt-5 space-y-2">
          <p className="text-fg-primary">Saved to My things.</p>
          <Link
            href={`${ENTITY_REGISTRY['document'].basePath}/${state.id}`}
            className="text-sm text-fg-primary underline underline-offset-4"
          >
            Open it
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-2">
          <Button
            variant="primary"
            onClick={() => void save()}
            isLoading={state.kind === 'saving'}
            disabled={state.kind === 'saving'}
          >
            Save to My things
          </Button>
          <p className="text-sm text-fg-tertiary">
            Your Cat can read it. Only you see it until you share or publish.
          </p>
          {state.kind === 'error' && (
            <p role="alert" className="text-sm text-status-negative">
              {state.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function SaveToThingsPage() {
  return (
    <Suspense fallback={<Loading fullScreen contextual message="Opening…" />}>
      <SaveContent />
    </Suspense>
  );
}
