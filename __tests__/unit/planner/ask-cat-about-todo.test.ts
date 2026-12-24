import { describe, expect, it } from 'vitest';
import { catAskForTask } from '@/components/planner/task-actions';

describe('asking the Cat about a to-do', () => {
  it('the Cat is sent the task, its notes and its address, not an id', () => {
    const text = catAskForTask(
      { id: 't1', title: 'Send Scarlett a message', notes: 'Hey Scarlett!' },
      'https://orangecat.ch'
    );
    expect(text).toContain('"Send Scarlett a message"');
    expect(text).toContain('Notes: Hey Scarlett!');
    expect(text).toContain('https://orangecat.ch/dashboard/tasks/t1');
    expect(text).not.toContain('task_id');
    expect(catAskForTask({ id: 't2', title: 'Bare' }, '')).not.toContain('Notes');
  });
});
