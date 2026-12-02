import { describe, expect, it } from 'vitest';
import { dedupeEventsById } from '@/utils/timeline';

describe('dedupeEventsById', () => {
  it('keeps the first of each id and the order', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'c' }, { id: 'b' }];
    expect(dedupeEventsById(rows).map(r => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('leaves a list without repeats alone', () => {
    const rows = [{ id: 'x' }, { id: 'y' }];
    expect(dedupeEventsById(rows)).toEqual(rows);
  });
});
