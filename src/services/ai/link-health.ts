/**
 * What this process remembers about the platform's links between turns.
 *
 * When a platform link (provider+model) fails, the chat walk moves on — but
 * without memory, the NEXT message pays the same dead link's round-trip
 * again. This file used to keep that memory itself: one Map and a flat 60
 * seconds for every failure. So a model whose free day was spent was asked
 * again every minute until midnight, a refusal that said "try again in 6
 * seconds" cost a whole minute, and a link that failed five times in a row
 * sat out no longer than one that failed once.
 *
 * The memory is `@bitbaum/ai-kit`'s now (`TurnMemory`, the one every product's
 * turn uses): a refusal that names its wait is held for exactly that wait, a
 * spent free day until the next UTC day, anything else 30 seconds doubling
 * with each failure in a row (a timeout 60, an empty answer ten minutes) up
 * to half an hour, and an answer forgives it all. A fix to how long a link
 * sits out goes into the package, where every product gets it.
 *
 * What stays here is OrangeCat's shape around it: links are named by
 * provider id and model, a BYOK key is never marked (the user's own capacity
 * is theirs to burn), and pruning NEVER empties a chain: with every link
 * down, retrying them all beats refusing to try.
 */
import { createTurnMemory, linkId, type Link } from '@bitbaum/ai-kit';

// The clock is read each time, so a test's fake clock is the memory's clock.
const fresh = () => createTurnMemory({ now: () => Date.now() });

let memory = fresh();

/** The package's key for a link is provider id and model; the rest is not read by the memory. */
function linkOf(provider: string, model: string): Link {
  return {
    provider: { id: provider, baseUrl: '', keyEnv: '', models: [model], dailyTokens: 0 },
    model,
  };
}

/**
 * Our vendor errors say the status as `statusCode`; the package reads
 * `status`. The message travels unchanged: it is where a vendor says how long
 * to wait and that the free day is spent.
 */
function asPackageError(error: unknown): Error {
  if (error instanceof Error) {
    const e = error as Error & { statusCode?: number; status?: number };
    if (e.status === undefined && typeof e.statusCode === 'number') {
      return Object.assign(new Error(e.message), { status: e.statusCode });
    }
    return e;
  }
  return new Error(typeof error === 'string' ? error : 'link failed');
}

/** Record a failed link so chain builders skip it for as long as the failure warrants. */
export function markLinkDown(provider: string, model: string, error?: unknown): void {
  memory.failed(linkOf(provider, model), asPackageError(error));
}

/** Record that a link answered: its failures in a row are forgiven. */
export function markLinkServed(provider: string, model: string, ms = 0): void {
  memory.served(linkOf(provider, model), ms);
}

/** Is this link sitting out right now? */
export function isLinkDown(provider: string, model: string): boolean {
  const link = linkOf(provider, model);
  const now = Date.now();
  if (memory.benchedUntil(link) > now) {
    return true;
  }
  if (memory.freeDaySpent(link)) {
    return true;
  }
  const id = linkId(link);
  return memory.cooldown.cooling().some(c => c.link === id && c.until > now);
}

/**
 * Drop known-down links from a chain — unless that would drop ALL of them,
 * in which case the original chain is returned untouched (retrying dead
 * links is strictly better than having nothing to try).
 */
export function pruneDownLinks<T>(
  links: T[],
  keyOf: (link: T) => { provider: string; model: string }
): T[] {
  const alive = links.filter(l => {
    const k = keyOf(l);
    return !isLinkDown(k.provider, k.model);
  });
  return alive.length > 0 ? alive : links;
}

/** Test hook: forget everything. */
export function resetLinkHealth(): void {
  memory = fresh();
}
