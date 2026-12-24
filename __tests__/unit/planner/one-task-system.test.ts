/**
 * There is one form for a to-do: its sheet. The addresses the old form and
 * page had are still in notifications and bookmarks, and lead there.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const redirect = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ redirect }));

import NewTaskPage from '@/app/(authenticated)/dashboard/tasks/new/page';
import TaskPage from '@/app/(authenticated)/dashboard/tasks/[id]/page';
import EditTaskPage from '@/app/(authenticated)/dashboard/tasks/[id]/edit/page';

describe('the old addresses of a to-do', () => {
  beforeEach(() => redirect.mockClear());

  it('"new" opens the list with the line in focus', async () => {
    await NewTaskPage();
    expect(redirect).toHaveBeenCalledWith('/dashboard/tasks?add=1');
  });

  it('its page and its edit page open its sheet', async () => {
    const props = { params: Promise.resolve({ id: 't1' }) };
    await TaskPage(props);
    await EditTaskPage(props);
    expect(redirect.mock.calls).toEqual([
      ['/dashboard/tasks?open=t1'],
      ['/dashboard/tasks?open=t1'],
    ]);
  });
});
