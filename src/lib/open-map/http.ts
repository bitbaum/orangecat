/**
 * Fetching from a shared public service politely: say who is calling, stop
 * when it says it is busy, and wait as long as it asks.
 */

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Seconds the service asked us to wait, when it said. */
    readonly retryAfterSeconds: number | null = null
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface PoliteFetchOptions {
  userAgent: string;
  fetchImpl?: FetchLike;
  /** Extra attempts after a 429 or 503. Default 2. */
  retries?: number;
  /** Never wait longer than this for one retry. Default 30 s. */
  maxWaitMs?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  init?: RequestInit;
}

/** Seconds from a Retry-After header: a number, or an HTTP date. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds);
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - now) / 1000));
}

const BUSY = new Set([429, 503, 504]);
const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * One request with an identifying User-Agent. On 429/503/504 it waits what
 * Retry-After asks (or 2 s, 4 s, …) and tries again, a bounded number of
 * times. A wait longer than `maxWaitMs` is not sat out: it throws, so the
 * caller keeps serving what it already has and comes back on its next run.
 */
export async function politeFetch(url: string, options: PoliteFetchOptions): Promise<Response> {
  const {
    userAgent,
    fetchImpl = fetch,
    retries = 2,
    maxWaitMs = 30_000,
    timeoutMs = 60_000,
    sleep = defaultSleep,
    init,
  } = options;
  for (let attempt = 0; ; attempt++) {
    const response = await fetchImpl(url, {
      ...init,
      headers: { 'User-Agent': userAgent, Accept: 'application/json', ...init?.headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok || response.status === 304) {
      return response;
    }
    const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
    if (!BUSY.has(response.status)) {
      throw new UpstreamError(`HTTP ${response.status} from ${new URL(url).host}`, response.status);
    }
    const waitMs = retryAfter !== null ? retryAfter * 1000 : 2000 * 2 ** attempt;
    if (attempt >= retries || waitMs > maxWaitMs) {
      throw new UpstreamError(
        `${new URL(url).host} is busy (HTTP ${response.status})`,
        response.status,
        retryAfter
      );
    }
    await sleep(waitMs);
  }
}
