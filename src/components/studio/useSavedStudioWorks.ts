'use client';
import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { API_ROUTES } from '@/config/api-routes';
import {
  isStudioDocument,
  studioWorkFromDocument,
  type SavedDocument,
} from '@/domain/creative/saved-works';
import type { StudioWork } from '@/domain/creative/works';

/** Saved works are documents of this type (studioWorkToDocument). */
const QUERY = '?document_type=other&limit=100';

/**
 * When the person is signed in, the works they saved to My things on any
 * device join the Studio's list. Signed out, nothing is asked.
 */
export function useSavedStudioWorks(ready: boolean, onSaved: (works: StudioWork[]) => void) {
  const { user, hydrated } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!ready || !hydrated || !userId) {
      return;
    }
    const controller = new AbortController();
    fetch(`${API_ROUTES.DOCUMENTS.BASE}${QUERY}`, { signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then(result => {
        const docs: SavedDocument[] = Array.isArray(result?.data) ? result.data : [];
        const works = docs
          .filter(isStudioDocument)
          .map(studioWorkFromDocument)
          .filter((w): w is StudioWork => w !== null);
        if (works.length) {
          onSaved(works);
        }
      })
      .catch(() => {
        // Offline or aborted: the device's own works are still here.
      });
    return () => controller.abort();
    // onSaved is stable for a given hidden list; re-run only when the person changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hydrated, userId]);
}
