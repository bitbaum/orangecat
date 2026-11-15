import { describe, expect, it } from 'vitest';
import { PREP_MAX, readReady, readyParam } from '@/services/planner/prepare-shape';

describe('the link that carries a get-ready suggestion', () => {
  it('reads back what was written, to-dos included', () => {
    const ready = {
      entry: { title: 'Hackathon', day: '2026-11-21' },
      todos: [{ title: 'Pick a team', day: '2026-11-18' }],
    };
    expect(readReady(readyParam(ready))).toEqual(ready);
  });

  it('carries an entry alone: the person asks for the to-dos with a tap', () => {
    expect(
      readReady(readyParam({ entry: { title: 'Talk', day: '2026-11-20' }, todos: [] }))
    ).toEqual({ entry: { title: 'Talk', day: '2026-11-20' }, todos: [] });
  });

  it('refuses what is not one, and trims what is too much', () => {
    expect(readReady(null)).toBeNull();
    expect(readReady('not json')).toBeNull();
    expect(readReady(JSON.stringify({ e: { t: 'X', d: 'tomorrow' } }))).toBeNull();
    const many = JSON.stringify({
      e: { t: 'X', d: '2026-11-20' },
      t: Array.from({ length: 9 }, (_, i) => [`T${i}`, '2026-11-19']).concat([['bad', 'day']]),
    });
    expect(readReady(many)?.todos).toHaveLength(PREP_MAX);
  });
});
