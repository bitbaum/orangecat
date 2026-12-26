'use client';

import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { unwrapApiResponse } from '@/lib/api/client-response';

const FAILED = 'That did not work. Try again.';

/**
 * Send one step and read the page again. `after` also runs when it was refused:
 * "something changed" means what is on screen is old.
 */
export function useStep(after: () => void | Promise<void>) {
  const [busy, setBusy] = useState(false);
  const send = useCallback(
    async <T>(url: string, body: unknown): Promise<T | null> => {
      setBusy(true);
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return (await unwrapApiResponse(response, FAILED)) as T;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : FAILED);
        return null;
      } finally {
        setBusy(false);
        await after();
      }
    },
    [after]
  );
  return { send, busy };
}
