'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { API_ROUTES } from '@/config/api-routes';
import { unwrapApiResponse } from '@/lib/api/client-response';

type Act =
  | { do: 'start'; target: number; closesAt: string }
  | { do: 'stop' }
  | { do: 'join'; amount: number }
  | { do: 'leave'; promiseId?: string };

function requestFor(projectId: string, act: Act): [string, RequestInit] {
  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const round = API_ROUTES.PROJECTS.TOGETHER(projectId);
  const promise = API_ROUTES.PROJECTS.TOGETHER_PROMISE(projectId);
  switch (act.do) {
    case 'start':
      return [round, json('POST', { target: act.target, closes_at: act.closesAt })];
    case 'stop':
      return [round, { method: 'DELETE' }];
    case 'join':
      return [promise, json('PUT', { amount: act.amount })];
    case 'leave':
      return [
        act.promiseId ? `${promise}?promise=${act.promiseId}` : promise,
        { method: 'DELETE' },
      ];
  }
}

/** The writes on a round. The page is read again after each, so it never shows a guess. */
export function useTogether(projectId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (act: Act): Promise<boolean> => {
      setBusy(true);
      try {
        await unwrapApiResponse(
          await fetch(...requestFor(projectId, act)),
          'That did not work. Try again.'
        );
        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'That did not work. Try again.');
        return false;
      } finally {
        setBusy(false);
        // Also after a refusal: "no longer open" means what is on screen is old.
        router.refresh();
      }
    },
    [projectId, router]
  );

  return { run, busy };
}
