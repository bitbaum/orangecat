'use client';
import { useCallback, useEffect, useState } from 'react';
import { STORAGE_KEYS } from '@/config/storage-keys';
import { mergeSavedStudioWorks } from '@/domain/creative/saved-works';
import { addStudioWork, readStoredStudioWorks, type StudioWork } from '@/domain/creative/works';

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

/**
 * The works made on this device, newest first, kept in localStorage so a
 * reload or a closed tab does not lose them, plus the ones saved to My things
 * from any device. Removing a saved work here hides it on this device only:
 * the document stays in My things.
 */
export function useStudioWorks() {
  const [works, setWorks] = useState<StudioWork[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      setWorks(readStoredStudioWorks(window.localStorage.getItem(STORAGE_KEYS.STUDIO_WORKS)));
      setHidden(readHidden());
    } catch {
      // Storage blocked (private mode): the works live for this visit only.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEYS.STUDIO_WORKS, JSON.stringify(works));
      window.localStorage.setItem(STORAGE_KEYS.STUDIO_HIDDEN_DOCUMENTS, JSON.stringify(hidden));
    } catch {
      // Full or blocked storage: keep working in memory.
    }
  }, [works, hidden, loaded]);

  const add = useCallback((work: StudioWork) => setWorks(list => addStudioWork(list, work)), []);
  const update = useCallback(
    (id: string, patch: Partial<StudioWork>) =>
      setWorks(list => list.map(w => (w.id === id ? { ...w, ...patch } : w))),
    []
  );
  const remove = useCallback((id: string) => {
    setWorks(list => {
      const documentId = list.find(w => w.id === id)?.documentId;
      if (documentId) {
        setHidden(h => (h.includes(documentId) ? h : [...h, documentId].slice(-200)));
      }
      return list.filter(w => w.id !== id);
    });
  }, []);
  const mergeSaved = useCallback(
    (saved: StudioWork[]) =>
      setWorks(list =>
        mergeSavedStudioWorks(
          list,
          saved.filter(w => !w.documentId || !hidden.includes(w.documentId))
        )
      ),
    [hidden]
  );

  return { works, loaded, add, update, remove, mergeSaved };
}
