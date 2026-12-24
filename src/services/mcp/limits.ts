/**
 * How often a program may ask, on top of what the whole server allows a person
 * (rateLimitMcp). The answer is an HTTP 429 with Retry-After, which a program
 * understands without a model reading it, so the call is looked at before the
 * tools run.
 *
 *   - the agenda: a panel polls it. ask_again_after says five minutes; this
 *     leaves room for a person paging through their weeks.
 *   - planner writes: held to the same limit as writing on the pages. The
 *     other tools' writes are counted by the /api/v1 handlers they run.
 */
import {
  rateLimitAgenda,
  rateLimitWriteAsync,
  retryAfterSeconds,
  type RateLimitResult,
} from '@/lib/rate-limit';
import { PLANNER_TOOLS } from './planner';

const AGENDA = 'orangecat_agenda';
const WRITES = new Set(PLANNER_TOOLS.filter(t => !t.readOnly).map(t => t.name));

/** The names of the tools a JSON-RPC body calls, one message or several. Pure. */
export function toolsCalled(body: unknown): string[] {
  return (Array.isArray(body) ? body : [body]).flatMap(message => {
    const call = message as { method?: unknown; params?: { name?: unknown } } | null;
    return call?.method === 'tools/call' && typeof call.params?.name === 'string'
      ? [call.params.name]
      : [];
  });
}

/** The limit this request ran into, or null when it may go on. */
export async function plannerLimit(
  request: Request,
  userId: string
): Promise<RateLimitResult | null> {
  // A body that cannot be read is for the MCP server to refuse, in its own words.
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  for (const name of toolsCalled(body)) {
    const checked =
      name === AGENDA
        ? await rateLimitAgenda(userId)
        : WRITES.has(name)
          ? await rateLimitWriteAsync(userId)
          : null;
    if (checked && !checked.success) {
      return checked;
    }
  }
  return null;
}

/** Pure but for the clock. */
export const slowDown = (result: RateLimitResult): string =>
  `Too many requests. Ask again in ${Math.max(1, retryAfterSeconds(result))} seconds.`;
