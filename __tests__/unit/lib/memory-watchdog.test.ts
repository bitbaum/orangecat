import { describe, expect, it, vi } from 'vitest';
import {
  EXIT_GRACE_MS,
  SAMPLE_EVERY_MS,
  describeMemory,
  makeCheck,
  type MemoryReading,
  type WatchdogDeps,
} from '@/lib/memory-watchdog';

const MIB = 1024 * 1024;
const reading = (rssMib: number): MemoryReading => ({
  rss: rssMib * MIB,
  heapUsed: 300 * MIB,
  heapTotal: 400 * MIB,
  external: 50 * MIB,
  arrayBuffers: 20 * MIB,
});

function harness(rss: number[]) {
  let i = 0;
  let clock = 0;
  const timeouts: Array<{ fn: () => void; ms: number }> = [];
  let current = rss[0];
  const deps: WatchdogDeps = {
    rss: () => (current = rss[Math.min(i++, rss.length - 1)]) * MIB,
    read: () => reading(current),
    log: vi.fn(),
    stop: vi.fn(),
    exit: vi.fn(),
    setInterval: () => ({}),
    setTimeout: (fn, ms) => {
      timeouts.push({ fn, ms });
      return {};
    },
    now: () => clock,
    limitMib: 704,
  };
  return { deps, timeouts, tick: (ms: number) => (clock += ms) };
}

describe('memory watchdog', () => {
  it('does nothing below the limit', () => {
    const { deps } = harness([300, 500, 703]);
    const check = makeCheck(deps);
    expect([check(), check(), check()]).toEqual([false, false, false]);
    expect(deps.stop).not.toHaveBeenCalled();
    expect(deps.log).not.toHaveBeenCalled();
  });

  it('logs where the memory is and stops the server once at the limit', () => {
    const { deps, timeouts } = harness([704, 900]);
    const check = makeCheck(deps);
    expect(check()).toBe(true);
    expect(check()).toBe(false);
    expect(deps.stop).toHaveBeenCalledTimes(1);
    expect(deps.log).toHaveBeenCalledWith(
      'memory-watchdog: restarting rss=704MiB heapUsed=300MiB heapTotal=400MiB external=50MiB arrayBuffers=20MiB'
    );
    expect(timeouts).toHaveLength(1);
    expect(timeouts[0].ms).toBe(EXIT_GRACE_MS);
    expect(deps.exit).not.toHaveBeenCalled();
    timeouts[0].fn();
    expect(deps.exit).toHaveBeenCalledTimes(1);
  });

  it('logs one sample line per interval', () => {
    const { deps, tick } = harness([400]);
    const check = makeCheck(deps);
    check();
    expect(deps.log).not.toHaveBeenCalled();
    tick(SAMPLE_EVERY_MS);
    check();
    check();
    expect(deps.log).toHaveBeenCalledTimes(1);
    expect(deps.log).toHaveBeenCalledWith(expect.stringMatching(/^memory-sample: rss=400MiB /));
  });

  it('prints whole MiB only', () => {
    expect(
      describeMemory({ rss: 1.6 * MIB, heapUsed: 0, heapTotal: 0, external: 0, arrayBuffers: 0 })
    ).toBe('rss=2MiB heapUsed=0MiB heapTotal=0MiB external=0MiB arrayBuffers=0MiB');
  });
});
