/**
 * What bots do by themselves is paid from the free daily allowance and never
 * goes past it.
 */
import { describe, expect, it, vi } from 'vitest';
import { turnAllowance } from '@/services/ai/turn-allowance';

function keys(limit: number) {
  let used = 0;
  return {
    checkPlatformUsage: vi.fn(async () => ({ can_use_platform: used < limit })),
    incrementPlatformUsage: vi.fn(async (_user: string, n: number) => {
      used += n;
    }),
    spent: () => used,
  };
}

/** As a turn does it: ask before each question to a model, count each answer. */
async function work(keysOf: ReturnType<typeof keys>, steps: number, ownKey = false) {
  const allowance = turnAllowance(keysOf as never, 'u1', ownKey);
  let asked = 0;
  for (let i = 0; i < steps && (await allowance.left()); i++) {
    asked += 1;
    await allowance.used(100);
  }
  return asked;
}

describe('the free daily allowance', () => {
  it('is the ceiling for every step of every turn together', async () => {
    const free = keys(10);
    expect(await work(free, 4)).toBe(4);
    expect(await work(free, 20)).toBe(6);
    expect(await work(free, 20)).toBe(0);
    expect(free.spent()).toBe(10);
  });

  it('is not touched on the person’s own key', async () => {
    const free = keys(0);
    expect(await work(free, 5, true)).toBe(5);
    expect(free.checkPlatformUsage).not.toHaveBeenCalled();
    expect(free.spent()).toBe(0);
  });
});
