/**
 * Which public objects this process knows to be in the public media bucket,
 * by key, with their size. A picture is given its direct address only when its
 * key is here; anything else keeps the Supabase address. Filled from a listing
 * of the bucket at start and every few minutes (schedule.ts), and by every
 * copy this process makes. Empty or a few minutes stale, it is only slower,
 * never wrong: a key is added only once the object exists, and a listing
 * drops what the bucket no longer holds.
 *
 * Kept on globalThis: instrumentation and the routes are bundled apart and
 * must share one index.
 */

interface Entry {
  size: number;
  /** When this process wrote it; 0 for what a listing found. */
  notedAt: number;
}

interface MediaIndex {
  keys: Map<string, Entry>;
  listedAt: number | null;
}

const store = globalThis as unknown as { orangecatMediaIndex?: MediaIndex };
const index = (): MediaIndex => (store.orangecatMediaIndex ??= { keys: new Map(), listedAt: null });

export const mediaIndexHas = (key: string) => index().keys.has(key);

/** The size the bucket holds for `key`, or undefined when it holds nothing. */
export const mediaIndexSize = (key: string) => index().keys.get(key)?.size;

/** Record an object this process has just written. */
export const noteMediaObject = (key: string, size: number, now = Date.now()) =>
  void index().keys.set(key, { size, notedAt: now });

/**
 * Replace the index with a listing that began at `startedAt`. What this
 * process wrote since then is kept: the listing may have missed it.
 */
export function replaceMediaIndex(
  listed: Iterable<[string, number]>,
  startedAt: number,
  now = Date.now()
) {
  const old = index().keys;
  const keys = new Map<string, Entry>();
  for (const [key, size] of listed) {
    keys.set(key, { size, notedAt: 0 });
  }
  for (const [key, entry] of old) {
    if (entry.notedAt >= startedAt) {
      keys.set(key, entry);
    }
  }
  store.orangecatMediaIndex = { keys, listedAt: now };
}

/** Forget objects that were removed from the bucket. */
export const forgetMediaObjects = (keys: Iterable<string>) => {
  for (const key of keys) {
    index().keys.delete(key);
  }
};

export const mediaIndexStats = () => ({ keys: index().keys.size, listedAt: index().listedAt });

/** For tests. */
export const resetMediaIndex = () => void (store.orangecatMediaIndex = undefined);
