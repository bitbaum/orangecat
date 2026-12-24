// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { TodoSheet } from '@/components/planner/todo/TodoSheet';
import type { Todo } from '@/services/planner/todo-shape';
import {
  openDialogs,
  refusedWith,
  stubPlannerFetch,
  typeAndLeave,
} from '../../../../test-utils/plannerFetch';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const T = '/api/planner/tasks/t1';
const base: Todo = {
  id: 't1',
  title: 'Call Ana',
  text_from: 'me',
  notes: null,
  due: null,
  due_has_time: false,
  due_day: null,
  due_time: null,
  overdue: false,
  priority: 'normal',
  reminder: false,
  repeats: null,
  done: false,
  done_at: null,
  removed: false,
  made_by: 'me',
  editable: true,
  asked_by: null,
  bot: null,
  loki: null,
  attachments: [],
  updated_at: null,
} as Todo;

let todo = base;
/** A server that keeps what it is told. */
const server = (over: Parameters<typeof stubPlannerFetch>[0] = {}) =>
  stubPlannerFetch({
    [`GET ${T}`]: () => ({ todo }),
    [`GET ${T}/when`]: () => ({ suggestions: [] }),
    [`PATCH ${T}`]: ({ body: { zone: _zone, due, repeats, ...edit } }) => {
      const was = { title: todo.title };
      const [day, time] = typeof due === 'string' ? due.split('T') : [null, null];
      todo = {
        ...todo,
        ...edit,
        ...(repeats ? { repeats: { rule: repeats, words: 'every week' } } : {}),
        ...(due !== undefined ? { due_day: day, due_time: time ?? null } : {}),
      } as Todo;
      return { todo, undo: { do: 'todo.change', arguments: { id: 't1', ...was } } };
    },
    ...over,
  });

const show = (over: Partial<Parameters<typeof TodoSheet>[0]> = {}) => {
  const props = {
    id: 't1',
    bots: [{ id: 'b1', title: 'Max' }],
    onClose: vi.fn(),
    onChanged: vi.fn(),
    onPlan: vi.fn(),
    ...over,
  };
  return { ...render(<TodoSheet {...props} />), props };
};

beforeEach(() => {
  todo = base;
  openDialogs();
  vi.mocked(toast.success).mockClear();
});
afterEach(async () => {
  cleanup();
  // A closing sheet keeps what was typed: its last call goes out first.
  await new Promise(done => setTimeout(done));
  vi.unstubAllGlobals();
});

const lastUndo = () => {
  const options = vi.mocked(toast.success).mock.calls.at(-1)?.[1] as unknown as {
    action: { label: string; onClick: () => void };
  };
  expect(options.action.label).toBe('Undo');
  return options.action.onClick;
};

describe('a to-do in its sheet', () => {
  it('says it is loading, then shows it; a failed read offers to try again', async () => {
    let up = false;
    server({ [`GET ${T}`]: () => (up ? { todo } : refusedWith('Down', 503)) });
    show();
    expect(screen.getByText('Opening your to-do')).toBeInTheDocument();
    expect(await screen.findByText('This to-do could not be loaded.')).toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByDisplayValue('Call Ana')).toBeInTheDocument();
  });

  it('keeps the title when the field is left, says Saved, and takes it back', async () => {
    const { sent } = server();
    const { props } = show();
    const title = await screen.findByLabelText('What to do');
    typeAndLeave(title, 'Call Ana back');
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(sent('PATCH', T)).toEqual([{ title: 'Call Ana back' }]);
    expect(props.onChanged).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByDisplayValue('Call Ana')).toBeInTheDocument();
  });

  it('shows the words as they were stored, and saves them once', async () => {
    const { sent } = server({
      [`PATCH ${T}`]: () => {
        todo = { ...todo, title: 'Call Ana (kept)' };
        return { todo };
      },
    });
    const { unmount } = show();
    typeAndLeave(await screen.findByLabelText('What to do'), 'Call  Ana');
    expect(await screen.findByDisplayValue('Call Ana (kept)')).toBeInTheDocument();
    unmount();
    await new Promise(done => setTimeout(done));
    expect(sent('PATCH', T)).toHaveLength(1);
  });

  it('keeps what was typed when the sheet is closed before the field is left', async () => {
    const { sent } = server();
    const { unmount } = show();
    fireEvent.change(await screen.findByLabelText('Notes'), { target: { value: 'After six' } });
    unmount();
    await waitFor(() => expect(sent('PATCH', T)).toEqual([{ notes: 'After six' }]));
  });

  it('words that could not be saved stay, with the reason', async () => {
    server({ [`PATCH ${T}`]: () => refusedWith('Notes can be up to 5000 characters.', 400) });
    show();
    const notes = await screen.findByLabelText('Notes');
    typeAndLeave(notes, 'Long');
    expect(await screen.findByText('Notes can be up to 5000 characters.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Long')).toBeInTheDocument();
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('moving the day keeps the time; reminder and repeat are saved at once', async () => {
    todo = { ...base, due_day: '2099-01-05', due_time: '14:00' };
    const { sent } = server();
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Tomorrow/ }));
    await waitFor(() => expect(sent('PATCH', T)).toHaveLength(1));
    expect(sent('PATCH', T)[0].due).toMatch(/^\d{4}-\d{2}-\d{2}T14:00$/);
    fireEvent.click(screen.getByRole('switch', { name: 'Remind me' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Every week' }));
    await waitFor(() =>
      expect(sent('PATCH', T).slice(1)).toEqual([{ reminder: true }, { repeats: 'FREQ=WEEKLY' }])
    );
  });

  it('Done closes it and can be undone, with exactly that tick', async () => {
    const { calls } = server({
      [`POST ${T}/done`]: () => ({ todo: { ...todo, done: true }, completion_id: 'c9' }),
      [`DELETE ${T}/done`]: () => ({ todo }),
    });
    const { props } = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    lastUndo()();
    await waitFor(() =>
      expect(calls.find(c => c.method === 'DELETE')?.search.get('completion')).toBe('c9')
    );
  });

  it('Delete closes it and can be undone', async () => {
    const { sent } = server({ [`DELETE ${T}`]: () => ({ todo: { ...todo, removed: true } }) });
    const { props } = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    lastUndo()();
    await waitFor(() => expect(sent('PATCH', T)).toEqual([{ removed: false }]));
  });

  it('takes a link off and puts it back', async () => {
    const link = { kind: 'link' as const, url: 'https://a.example/', label: 'a.example' };
    todo = { ...base, attachments: [link] };
    const { sent } = server({
      [`DELETE ${T}/attachments`]: () => ({ todo: { ...todo, attachments: [] } }),
      [`POST ${T}/attachments`]: () => ({ todo }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Take a.example off' }));
    await screen.findByText(/is off this to-do/);
    expect(sent('DELETE', `${T}/attachments`)).toEqual([{ key: link.url }]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(sent('POST', `${T}/attachments`)).toEqual([{ back: link }]));
  });

  it('is handed to a bot', async () => {
    const { sent } = server({ [`POST ${T}/delegate`]: () => ({ state: 'working' }) });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Hand it to Max' }));
    await waitFor(() => expect(sent('POST', `${T}/delegate`)).toEqual([{ assistantId: 'b1' }]));
  });

  it('one somebody else made can be answered and ticked, not changed', async () => {
    todo = {
      ...base,
      editable: false,
      asked_by: { id: 'ben', name: 'Ben', message: 'Please', accepted: false },
    };
    server();
    show();
    expect(await screen.findByText('From Ben')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.queryByLabelText('What to do')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});

describe('Send to Loki', () => {
  const at = `${T}/loki`;
  it('sends it to the project that was picked and shows how it stands, with the link', async () => {
    const url = 'https://loki.orangecat.ch/runs/r1';
    const { sent } = server({
      [`GET ${at}`]: () => ({ linked: true, more: false, projects: [{ id: 'p', name: 'shop' }] }),
      [`POST ${at}`]: () => ({
        certain: true,
        todo: { ...todo, loki: { state: 'working', project: 'shop', url, note: null } },
      }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Loki' }));
    fireEvent.click(await screen.findByRole('button', { name: 'shop' }));
    expect(await screen.findByText(/Being worked on in shop/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /See it in Loki/ })).toHaveAttribute('href', url);
    expect(sent('POST', at)).toEqual([{ project: 'shop', again: false }]);
  });

  it('says what to do when there is no link to Loki, and sends nothing', async () => {
    const { sent } = server({
      [`GET ${at}`]: () => ({ linked: false, more: false, projects: [] }),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Loki' }));
    expect(await screen.findByText(/not linked to Loki yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Loki' })).toBeInTheDocument();
    expect(sent('POST', at)).toEqual([]);
  });

  it('shows why it was not sent', async () => {
    server({
      [`GET ${at}`]: () => ({ linked: true, more: false, projects: [{ id: 'p', name: 'shop' }] }),
      [`POST ${at}`]: () => refusedWith('It was not sent. shop has no code yet.'),
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Send to Loki' }));
    fireEvent.click(await screen.findByRole('button', { name: 'shop' }));
    expect(await screen.findByText('It was not sent. shop has no code yet.')).toBeInTheDocument();
  });
});
