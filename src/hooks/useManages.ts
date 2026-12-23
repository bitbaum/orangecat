/**
 * Whether the signed-in person runs OrangeCat, for the account menu's link to
 * the back office. False while loading and when the read fails: the menu works
 * without the link, and /manage itself decides who gets in.
 */
import { useEffect, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';

export function useManages(userId: string | undefined): boolean {
  const [managerId, setManagerId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      return;
    }
    const controller = new AbortController();
    fetch(API_ROUTES.MANAGE_ME, { signal: controller.signal })
      .then(res => (res.ok ? res.json() : null))
      .then((body: { data?: { manages?: boolean } } | null) =>
        setManagerId(body?.data?.manages ? userId : null)
      )
      .catch(() => undefined);
    return () => controller.abort();
  }, [userId]);

  return Boolean(userId) && managerId === userId;
}
