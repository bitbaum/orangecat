'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { API_ROUTES } from '@/config/api-routes';
import { ECOSYSTEM } from '@/config/ecosystem';
import { STORAGE_KEYS } from '@/config/storage-keys';
import { studioMoveUrl } from '@/domain/creative/move';
import {
  isStudioDocument,
  mergeSavedStudioWorks,
  studioWorkFromDocument,
  type SavedDocument,
} from '@/domain/creative/saved-works';
import { readStoredStudioWorks, type StudioWork } from '@/domain/creative/works';

const STUDIO = ECOSYSTEM.creativeStudio.siteUrl;

function readHidden(): string[] {
  try {
    const raw = JSON.parse(
      window.localStorage.getItem(STORAGE_KEYS.STUDIO_HIDDEN_DOCUMENTS) ?? '[]'
    );
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** The works this Studio list showed: this device's, plus the ones saved to My things. */
async function worksToCarry(signedIn: boolean): Promise<StudioWork[]> {
  let local: StudioWork[] = [];
  try {
    local = readStoredStudioWorks(window.localStorage.getItem(STORAGE_KEYS.STUDIO_WORKS));
  } catch {
    // Storage blocked: nothing was kept on this device.
  }
  if (!signedIn) {
    return local;
  }
  const hidden = readHidden();
  const saved = await fetch(`${API_ROUTES.DOCUMENTS.BASE}?document_type=other&limit=100`)
    .then(response => (response.ok ? response.json() : null))
    .then(result => (Array.isArray(result?.data) ? (result.data as SavedDocument[]) : []))
    .catch(() => [] as SavedDocument[]);
  const works = saved
    .filter(isStudioDocument)
    .map(studioWorkFromDocument)
    .filter((w): w is StudioWork => w !== null && !(w.documentId && hidden.includes(w.documentId)));
  return mergeSavedStudioWorks(local, works);
}

/**
 * /studio, now that the Studio is its own site: it takes the works this
 * device showed in the Studio along, then leaves. Works saved to My things
 * stay there too; nothing here is deleted.
 */
export function StudioMoved() {
  const { user, hydrated } = useAuth();
  const [target, setTarget] = useState(STUDIO);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    let cancelled = false;
    void worksToCarry(!!user?.id).then(works => {
      if (cancelled) {
        return;
      }
      const url = studioMoveUrl(STUDIO, works);
      setTarget(url);
      window.location.replace(url);
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, user?.id]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="font-heading text-2xl font-semibold text-fg-primary">
        The Studio has its own home now
      </h1>
      <p className="text-fg-secondary">
        Taking you there, with the works you made here. Saving to My things, articles and posting on
        OrangeCat work from there as before.
      </p>
      <a
        href={target}
        className="inline-flex min-h-11 items-center text-fg-primary underline underline-offset-4"
      >
        Open the Studio
      </a>
    </div>
  );
}
