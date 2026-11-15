'use client';
import { useCallback, useEffect, useState } from 'react';
import { STORAGE_KEYS } from '@/config/storage-keys';
import { addStudioWork, readStoredStudioWorks, type StudioWork } from '@/domain/creative/works';

/**
 * The works made on this device, newest first, kept in localStorage so a
 * reload or a closed tab does not lose them. Nothing leaves the device.
 */
export function useStudioWorks() {
  const [works, setWorks] = useState<StudioWork[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      setWorks(readStoredStudioWorks(window.localStorage.getItem(STORAGE_KEYS.STUDIO_WORKS)));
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
    } catch {
      // Full or blocked storage: keep working in memory.
    }
  }, [works, loaded]);

  const add = useCallback((work: StudioWork) => setWorks(list => addStudioWork(list, work)), []);
  const update = useCallback(
    (id: string, patch: Partial<StudioWork>) =>
      setWorks(list => list.map(w => (w.id === id ? { ...w, ...patch } : w))),
    []
  );
  const remove = useCallback((id: string) => setWorks(list => list.filter(w => w.id !== id)), []);

  return { works, loaded, add, update, remove };
}
