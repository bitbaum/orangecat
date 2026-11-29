'use client';
import Link from '@/components/ui/Link';
import { Check, FolderPlus } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import type { StudioWork } from '@/domain/creative/works';
import { useSaveToThings } from './useSaveToThings';

/** Keep a work beyond this device: it becomes a document in My things. */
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

  if (documentHref) {
    return (
      <p className="mt-3 mb-0 flex flex-wrap items-center gap-x-2 text-sm text-fg-secondary">
        <Check className="h-4 w-4" aria-hidden="true" />
        Saved to My things.
        <Link href={documentHref} className="inline-flex min-h-11 items-center underline">
          Open it
        </Link>
      </p>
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
        On all your devices, and your Cat can read it. Only you see it.
      </p>
      {needsSignIn && (
        <div role="alert" className="mt-3 rounded-lg border border-default bg-surface-raised p-3">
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
        <p role="alert" className="mt-2 mb-0 text-sm text-fg-secondary">
          {saveError}
        </p>
      )}
    </div>
  );
}
