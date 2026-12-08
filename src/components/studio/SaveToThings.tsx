'use client';
import Link from '@/components/ui/Link';
import { Check, FolderPlus, Share2, Sparkles } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { shareIntentUrl } from '@/config/share';
import { SITE_ORIGIN } from '@/config/site-origin';
import { CREATIVE_FORMS } from '@/domain/creative/brief';
import type { StudioWork } from '@/domain/creative/works';
import { useSaveToThings } from './useSaveToThings';

function studioShareHref(work: StudioWork): string {
  const snippet = work.draft.text.trim().slice(0, 220);
  return shareIntentUrl('', {
    url: `${SITE_ORIGIN}${ROUTES.STUDIO}`,
    title: work.draft.title,
    text: snippet ? `${work.draft.title}\n\n${snippet}` : work.draft.title,
  });
}

function studioPublishWithCatHref(work: StudioWork): string {
  const formLabel = CREATIVE_FORMS[work.form].label.toLowerCase();
  const prompt = `Help me publish or sell my Studio ${formLabel} titled "${work.draft.title}" on OrangeCat.`;
  return `${ROUTES.DASHBOARD.CAT}?prompt=${encodeURIComponent(prompt)}`;
}

/** Keep a work beyond this device, share it to your feed, or turn it into an offer with Cat. */
export function SaveToThings({
  work,
  onSaved,
}: {
  work: StudioWork;
  onSaved: (documentId: string) => void;
}) {
  const { save, saving, saveError, needsSignIn } = useSaveToThings(work, onSaved);
  const documentHref = work.documentId
    ? `${ENTITY_REGISTRY.document.basePath}/${work.documentId}`
    : null;

  const publishRow = (
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
      <Button href={studioShareHref(work)} variant="outline" size="sm" className="w-full">
        <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
        Share to feed
      </Button>
      <Button href={studioPublishWithCatHref(work)} variant="outline" size="sm" className="w-full">
        <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
        Publish or sell with Cat
      </Button>
    </div>
  );

  if (documentHref) {
    return (
      <div className="mt-3">
        <p className="mb-0 flex flex-wrap items-center gap-x-2 text-sm text-fg-secondary">
          <Check className="h-4 w-4" aria-hidden="true" />
          Saved to My things.
          <Link href={documentHref} className="inline-flex min-h-11 items-center underline">
            Open it
          </Link>
        </p>
        {publishRow}
      </div>
    );
  }
  return (
    <div className="mt-3">
      <Button
        type="button"
        variant="primary"
        className="w-full"
        onClick={() => void save()}
        isLoading={saving}
        disabled={saving}
      >
        <FolderPlus className="mr-2 h-4 w-4" aria-hidden="true" />
        Save to My things
      </Button>
      <p className="mt-2 mb-0 text-sm text-fg-tertiary">
        On all your devices, and your Cat can read it. Only you see it until you share or publish.
      </p>
      {publishRow}
      {needsSignIn && (
        <div role="alert" className="mt-3 rounded-lg border border-default bg-surface-overlay p-3">
          <p className="mb-0 text-sm text-fg-secondary">
            Sign in to keep it. Your work stays here while you do.
          </p>
          <Button
            href={`${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(ROUTES.STUDIO)}`}
            variant="outline"
            className="mt-3 w-full"
          >
            Sign in
          </Button>
        </div>
      )}
      {saveError && (
        <p role="alert" className="mt-2 mb-0 text-sm text-status-negative">
          {saveError}
        </p>
      )}
    </div>
  );
}
