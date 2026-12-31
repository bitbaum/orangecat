'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { API_ROUTES } from '@/config/api-routes';
import type { SourceCheck, SourceConfirmation, SourceView } from '@/config/project-source';
import { unwrapApiResponse } from '@/lib/api/client-response';

type Busy = 'reading' | 'saving' | null;

const NOT_READ = 'The source could not be read. Try again.';
const NOT_SAVED = 'Nothing was saved. Try again.';

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

/** The owner's side of a project's source: where it stands, compare, save what was accepted. */
export function useProjectSource(projectId: string) {
  const router = useRouter();
  const address = API_ROUTES.PROJECTS.SOURCE(projectId);
  const [view, setView] = useState<SourceView | null>(null);
  const [check, setCheck] = useState<SourceCheck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);

  useEffect(() => {
    let current = true;
    fetch(address)
      .then(res => unwrapApiResponse<SourceView>(res, NOT_READ))
      .then(data => current && setView(data))
      // Not theirs to compare after all: the page is complete without the panel.
      .catch(() => current && setView(null));
    return () => {
      current = false;
    };
  }, [address]);

  const compare = useCallback(
    async (again = false) => {
      setBusy('reading');
      setProblem(null);
      setCheck(null);
      try {
        const res = await fetch(API_ROUTES.PROJECTS.SOURCE_COMPARE(projectId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ again }),
        });
        setCheck(await unwrapApiResponse<SourceCheck>(res, NOT_READ));
      } catch (error) {
        setProblem(messageOf(error, NOT_READ));
      } finally {
        setBusy(null);
      }
    },
    [projectId]
  );

  const confirm = useCallback(
    async (input: SourceConfirmation) => {
      setBusy('saving');
      setProblem(null);
      try {
        const res = await fetch(address, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const { saved, at } = await unwrapApiResponse<{ saved: string[]; at: string }>(
          res,
          NOT_SAVED
        );
        setView({ state: { state: 'confirmed', at } });
        setCheck(null);
        toast.success(saved.length > 0 ? 'Saved. Your page is up to date.' : 'Page confirmed.');
        router.refresh();
      } catch (error) {
        setProblem(messageOf(error, NOT_SAVED));
      } finally {
        setBusy(null);
      }
    },
    [address, router]
  );

  const cancel = useCallback(() => {
    setCheck(null);
    setProblem(null);
  }, []);

  return { view, check, problem, busy, compare, confirm, cancel };
}
