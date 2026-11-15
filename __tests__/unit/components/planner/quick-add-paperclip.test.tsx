// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickAdd, type QuickAddCopy } from '@/components/planner/QuickAdd';

const COPY: QuickAddCopy = {
  label: 'Add a task',
  placeholder: 'Call the landlord tomorrow',
  when: 'Due',
  time: 'Time',
  allDay: 'All day',
  length: 'How long',
  add: 'Add task',
  adding: 'Adding…',
  otherDate: 'Another date…',
  links: 'Links on this',
};

// jsdom draws nothing, so it has no scrolling; the line brings the chosen hour into view.
Element.prototype.scrollIntoView = vi.fn();

afterEach(cleanup);

describe('the to-do line takes what a task is about', () => {
  it('has the paperclip, shows a typed link as a chip, and sends it with the words', async () => {
    const onAdd = vi.fn(async () => true);
    render(<QuickAdd kind="task" today="2026-11-15" copy={COPY} busy={false} onAdd={onAdd} />);

    expect(screen.getByRole('button', { name: /attach/i })).toBeTruthy();

    const line = screen.getByLabelText('Add a task');
    fireEvent.change(line, { target: { value: 'Read https://hack.zurich/rules tomorrow' } });
    expect(screen.getByLabelText('Links on this').textContent).toContain('hack.zurich');

    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(onAdd).toHaveBeenCalled());
    const [entry, files] = onAdd.mock.calls[0] as unknown as [
      { title: string; day: string },
      unknown[],
    ];
    expect(entry.title).toBe('Read https://hack.zurich/rules');
    expect(entry.day).toBe('2026-11-16');
    expect(files).toEqual([]);
  });

  it('a calendar entry has no paperclip: it has nowhere to keep a file yet', () => {
    render(
      <QuickAdd
        kind="calendar"
        today="2026-11-15"
        copy={COPY}
        busy={false}
        onAdd={async () => true}
      />
    );
    expect(screen.queryByRole('button', { name: /attach/i })).toBeNull();
  });
});
