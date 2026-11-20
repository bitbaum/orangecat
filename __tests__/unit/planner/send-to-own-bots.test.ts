import { describe, expect, it } from 'vitest';
import { botsMatching, catAskForTask, queryNamesCat } from '@/components/planner/SendToOwnBots';

// G, 2026-11-19: sending a task offered the Cat (as the person @cato) and
// people, never his own bots such as Hendlar.
describe('sending a task to the Cat or one of your bots', () => {
  const bots = [
    { id: 'h', title: 'Hendlar' },
    { id: 'q', title: 'QA Bot (test)' },
  ];

  it('lists every own bot until something is typed, then the ones it names', () => {
    expect(botsMatching(bots, '')).toEqual(bots);
    expect(botsMatching(bots, 'hend')).toEqual([bots[0]]);
    expect(botsMatching(bots, '@qa')).toEqual([bots[1]]);
    expect(botsMatching(bots, 'alisa')).toEqual([]);
  });

  it('typing Cat offers the Cat itself', () => {
    expect(queryNamesCat('')).toBe(true);
    expect(queryNamesCat('Cat')).toBe(true);
    expect(queryNamesCat('@cat')).toBe(true);
    expect(queryNamesCat('the c')).toBe(true);
    expect(queryNamesCat('Hendlar')).toBe(false);
  });

  it('the Cat is sent the task, its notes and its address, not an id', () => {
    const text = catAskForTask(
      { id: 't1', title: 'Send Scarlett a message', description: 'Hey Scarlett!' },
      'https://orangecat.ch'
    );
    expect(text).toContain('"Send Scarlett a message"');
    expect(text).toContain('Notes: Hey Scarlett!');
    expect(text).toContain('https://orangecat.ch/dashboard/tasks/t1');
    expect(text).not.toContain('task_id');
    expect(catAskForTask({ id: 't2', title: 'Bare' }, '')).not.toContain('Notes');
  });
});
