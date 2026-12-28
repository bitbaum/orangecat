/**
 * One group answers one request at a time, so "Try again" pressed while a
 * member is still writing does not find that member unanswered and ask it
 * a second time.
 */
import { describe, expect, it } from 'vitest';
import { inRoomOrder, roomsInOrder } from '@/services/companions/rooms/order';

const later = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

describe('the order of a group', () => {
  it('lets the second request start only when the first has ended', async () => {
    const seen: string[] = [];
    const first = inRoomOrder('r', async () => {
      seen.push('first starts');
      await later(30);
      seen.push('first ends');
      return 1;
    });
    const second = inRoomOrder('r', async () => {
      seen.push('second starts');
      return 2;
    });
    expect(await Promise.all([first, second])).toEqual([1, 2]);
    expect(seen).toEqual(['first starts', 'first ends', 'second starts']);
  });

  it('does not make one group wait for another', async () => {
    const seen: string[] = [];
    const slow = inRoomOrder('a', async () => {
      await later(30);
      seen.push('a');
    });
    const quick = inRoomOrder('b', async () => {
      seen.push('b');
    });
    await Promise.all([slow, quick]);
    expect(seen).toEqual(['b', 'a']);
  });

  it('goes on after a request that failed, and the failure reaches its own caller', async () => {
    const failed = inRoomOrder('r', async () => {
      throw new Error('no');
    });
    const next = inRoomOrder('r', async () => 'next');
    await expect(failed).rejects.toThrow('no');
    expect(await next).toBe('next');
  });

  it('keeps nothing once a group is quiet', async () => {
    await inRoomOrder('r', async () => undefined);
    await later(0);
    expect(roomsInOrder()).toBe(0);
  });
});
