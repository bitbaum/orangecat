/**
 * Restart the app cleanly before the kernel throttles it.
 *
 * The box runs orangecat-app in a cgroup with memory.high=768M. Over that
 * line the kernel does not kill the process, it throttles it: the main
 * thread sleeps in __mem_cgroup_handle_over_high, every request hangs, and
 * a stop needs SIGKILL. 14-15 Nov 2026 the app froze that way six times,
 * each time for an hour or more, after memory crept from ~260 MiB at start
 * to ~800 MiB over 2-3 hours — still creeping with V8's heap capped at 512M,
 * so part of it is outside the JS heap.
 *
 * This watches the process's resident memory. Past the limit (below
 * memory.high) it logs where the memory is — heap or outside it — and asks
 * the server to stop. systemd's Restart=always has it back in 3 seconds:
 * a blip instead of a freeze. Every 15 minutes it logs one sample line, so
 * the journal shows the growth curve.
 */

const MIB = 1024 * 1024;

export const RSS_LIMIT_MIB = 704;
/**
 * 11:06 on 15 Nov memory went from ~390 to 774 MiB inside one 30 s gap —
 * already past memory.high when the check saw it. RSS alone is cheap to read,
 * so check it often.
 */
export const CHECK_EVERY_MS = 5_000;
export const SAMPLE_EVERY_MS = 15 * 60_000;
/** If the server has not exited this long after SIGTERM, exit hard. */
export const EXIT_GRACE_MS = 10_000;

export interface MemoryReading {
  rss: number;
  heapUsed: number;
  heapTotal: number;
  external: number;
  arrayBuffers: number;
}

export function describeMemory(m: MemoryReading): string {
  const mib = (n: number) => `${Math.round(n / MIB)}MiB`;
  return `rss=${mib(m.rss)} heapUsed=${mib(m.heapUsed)} heapTotal=${mib(m.heapTotal)} external=${mib(m.external)} arrayBuffers=${mib(m.arrayBuffers)}`;
}

export interface WatchdogDeps {
  rss: () => number;
  read: () => MemoryReading;
  log: (line: string) => void;
  stop: () => void;
  exit: () => void;
  setInterval: (fn: () => void, ms: number) => { unref?: () => void };
  setTimeout: (fn: () => void, ms: number) => { unref?: () => void };
  now: () => number;
  limitMib?: number;
}

/** One check. Returns true when it asked the server to stop. */
export function makeCheck(deps: WatchdogDeps): () => boolean {
  const limit = (deps.limitMib ?? RSS_LIMIT_MIB) * MIB;
  let stopping = false;
  let lastSample = deps.now();
  return () => {
    if (stopping) {
      return false;
    }
    if (deps.rss() >= limit) {
      stopping = true;
      deps.log(`memory-watchdog: restarting ${describeMemory(deps.read())}`);
      deps.stop();
      deps.setTimeout(deps.exit, EXIT_GRACE_MS).unref?.();
      return true;
    }
    if (deps.now() - lastSample >= SAMPLE_EVERY_MS) {
      lastSample = deps.now();
      deps.log(`memory-sample: ${describeMemory(deps.read())}`);
    }
    return false;
  };
}

let started = false;

export function startMemoryWatchdog(overrides: Partial<WatchdogDeps> = {}): void {
  if (started) {
    return;
  }
  started = true;
  const deps: WatchdogDeps = {
    rss: () => process.memoryUsage.rss(),
    read: () => process.memoryUsage(),
    log: line => console.warn(line),
    stop: () => process.kill(process.pid, 'SIGTERM'),
    exit: () => process.exit(1),
    setInterval: (fn, ms) => setInterval(fn, ms),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    now: () => Date.now(),
    ...overrides,
  };
  const check = makeCheck(deps);
  deps.setInterval(check, CHECK_EVERY_MS).unref?.();
}
