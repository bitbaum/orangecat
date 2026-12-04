/**
 * The browser Supabase client's `fetch`: one timeout per request, sized to what
 * the request is.
 *
 * It used to be a flat 20 s for everything, which is right for auth and
 * PostgREST calls and wrong for a file: a 1–3 MB photo on a phone connection
 * takes longer than that, and the abort surfaced to the person as
 * "signal is aborted without reason" (live dogfood 2026-12-03, the event cover
 * Upload tab, twice). Storage requests therefore get a longer budget, and every
 * abort now carries a reason that says what happened.
 */

export const API_TIMEOUT_MS = 20_000;
/** Enough for ~5 MB (the bucket limit) at under 0.5 Mbit/s. */
export const STORAGE_TIMEOUT_MS = 120_000;

export function timeoutFor(url: RequestInfo | URL): number {
  const href = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
  return href.includes('/storage/v1/') ? STORAGE_TIMEOUT_MS : API_TIMEOUT_MS;
}

export function timeoutFetch(url: RequestInfo | URL, options: RequestInit = {}): Promise<Response> {
  const ms = timeoutFor(url);
  const controller = new AbortController();
  const timer = setTimeout(
    () =>
      controller.abort(
        new DOMException(
          `The request took longer than ${Math.round(ms / 1000)} seconds. Check your connection and try again.`,
          'TimeoutError'
        )
      ),
    ms
  );

  // The caller's own signal still cancels the request, with the caller's reason.
  const outer = options.signal;
  const onOuterAbort = () => controller.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) {
      onOuterAbort();
    } else {
      outer.addEventListener('abort', onOuterAbort, { once: true });
    }
  }

  return fetch(url, { ...options, signal: controller.signal }).finally(() => {
    clearTimeout(timer);
    outer?.removeEventListener('abort', onOuterAbort);
  });
}
