'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { API_ROUTES } from '@/config/api-routes';
import type { SavingsView } from '@/config/savings';
import { unwrapApiResponse } from '@/lib/api/client-response';
import { SavingsCard } from './SavingsCard';
import { StartSavings } from './StartSavings';

const FAILED = 'Could not load the savings circles. Try again.';

/** A group's savings circles. Rendered for members only; the server checks it too. */
export function SavingsTab({ groupSlug }: { groupSlug: string }) {
  const [circles, setCircles] = useState<SavingsView[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(API_ROUTES.GROUPS.SAVINGS(groupSlug));
      const data = await unwrapApiResponse<{ circles: SavingsView[] }>(response, FAILED);
      setCircles(data.circles);
      setFailed(null);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : FAILED);
    }
  }, [groupSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed && !circles) {
    return (
      <div className="space-y-3">
        <p className="text-fg-secondary">{failed}</p>
        <Button variant="outline" className="min-h-11" onClick={load}>
          Try again
        </Button>
      </div>
    );
  }
  if (!circles) {
    return <Skeleton className="h-40 w-full" />;
  }
  return (
    <div className="space-y-4">
      {circles.map(circle => (
        <SavingsCard key={circle.id} circle={circle} onChanged={load} />
      ))}
      <StartSavings groupSlug={groupSlug} first={circles.length === 0} onMade={load} />
    </div>
  );
}
