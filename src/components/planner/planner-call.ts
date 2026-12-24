/**
 * One call to the planner from a page: what came back, or the sentence that
 * says why not. The planner writes its refusals for people ("What repeats
 * needs a day to start on."), so a screen shows them as they are.
 */
import { browserTimeZone } from '@/utils/timezone';

export const CALL_FAILED = 'That did not work. Check your connection and try again.';

export type PlannerAnswer<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      /** It is not there any more, which trying again will not change. */
      gone: boolean;
    };

export async function plannerCall<T>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
  body?: Record<string, unknown>
): Promise<PlannerAnswer<T>> {
  // A body that names its own clock (an entry being put back) keeps it.
  const zone = browserTimeZone();
  const at = `${url}${url.includes('?') ? '&' : '?'}zone=${encodeURIComponent(zone)}`;
  const res = await fetch(at, {
    method,
    cache: 'no-store',
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zone, ...body }) }
      : {}),
  }).catch(() => null);
  const json = (await res?.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string };
  } | null;
  return res?.ok && json?.data
    ? { ok: true, data: json.data }
    : { ok: false, error: json?.error?.message ?? CALL_FAILED, gone: res?.status === 404 };
}
