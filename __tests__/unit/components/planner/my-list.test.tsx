// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import DoneListView from '@/app/(authenticated)/dashboard/tasks/components/DoneListView';
import MyListView from '@/app/(authenticated)/dashboard/tasks/components/MyListView';
import type { ListTask } from '@/services/planner/tasks';
import { openDialogs, refusedWith, stubPlannerFetch } from '../../../../test-utils/plannerFetch';

const nav = vi.hoisted(() => ({ search: '', router: { push: vi.fn(), replace: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/dashboard/tasks',
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/app/(authenticated)/dashboard/tasks/components/TodayInCalendar', () => ({
  TodayInCalendar: () => null,
}));

const LIST = '/api/planner/tasks';
const task = (id: string, title: string, over: Partial<ListTask> = {}): ListTask => ({
  id,
  title,
  dueDay: null,
  isReminder: false,
  priority: 'normal',
  delegate: null,
  attachments: [],
  ...over,
});
let tasks: ListTask[] = [];
const list = () => ({ today: '2026-12-24', tasks, total: tasks.length, more: 0 });
const bots = () => [{ id: 'b1', title: 'Max' }];

beforeEach(() => {
  nav.search = '';
  nav.router.replace.mockClear();
  tasks = [task('t1', 'Taxes'), task('t2', 'Rent'), task('t3', 'Gym')];
  openDialogs();
  vi.mocked(toast.success).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the to-do list', () => {
  it('says it is loading, never that there is nothing; a failed read can be tried again', async () => {
    let up = false;
    stubPlannerFetch({ [`GET ${LIST}`]: () => (up ? list() : refusedWith('Down', 500)) });
    render(<MyListView />);
    expect(screen.getByText('Loading your list')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to do')).not.toBeInTheDocument();
    expect(await screen.findByText('Your list could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to do')).not.toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Taxes')).toBeInTheDocument();
  });

  it('ticks off with one tap, and Undo takes that tick back', async () => {
    const { calls } = stubPlannerFetch({
      [`GET ${LIST}`]: list,
      [`POST ${LIST}/t1/done`]: () => {
        tasks = tasks.filter(t => t.id !== 't1');
        return { todo: { id: 't1', done: true }, completion_id: 'c1' };
      },
      [`DELETE ${LIST}/t1/done`]: () => ({ todo: { id: 't1' } }),
    });
    render(<MyListView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tick off Taxes' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(screen.queryByText('Taxes')).not.toBeInTheDocument();
    const options = vi.mocked(toast.success).mock.calls[0][1] as unknown as {
      action: { onClick: () => void };
    };
    options.action.onClick();
    await waitFor(() =>
      expect(calls.find(c => c.method === 'DELETE')?.search.get('completion')).toBe('c1')
    );
  });

  it('opens the to-do an address names, and forgets the address when it is closed', async () => {
    nav.search = 'open=t2';
    const { calls } = stubPlannerFetch({ [`GET ${LIST}`]: list });
    render(<MyListView />);
    await waitFor(() => expect(calls.some(c => c.path === `${LIST}/t2`)).toBe(true));
    const sheet = screen.getByRole('dialog', { name: 'To-do' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(nav.router.replace).toHaveBeenCalledWith('/dashboard/tasks', { scroll: false });
  });

  it('hands several to one bot, one after another and in the order of the list', async () => {
    let atOnce = 0;
    let most = 0;
    const handed: string[] = [];
    const give = (id: string) => async () => {
      most = Math.max(most, ++atOnce);
      await new Promise(done => setTimeout(done, 5));
      atOnce -= 1;
      handed.push(id);
      const queued = handed.length > 1 ? { queued: true as const } : {};
      tasks = tasks.map(t =>
        t.id === id
          ? { ...t, delegate: { assistantId: 'b1', state: 'working', note: null, ...queued } }
          : t
      );
      return { state: 'working' };
    };
    stubPlannerFetch({
      [`GET ${LIST}`]: list,
      'GET /api/ai-assistants': bots,
      [`POST ${LIST}/t1/delegate`]: give('t1'),
      [`POST ${LIST}/t3/delegate`]: give('t3'),
    });
    render(<MyListView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hand several to a bot' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose Gym' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose Taxes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hand all 2 to Max' }));
    expect(await screen.findByText(/Max is working on it/)).toBeInTheDocument();
    expect(
      screen.getByText(/Waiting. Max takes it when the one before is done/)
    ).toBeInTheDocument();
    expect(handed).toEqual(['t1', 't3']);
    expect(most).toBe(1);
  });

  it('bots that could not be read are not "no bot yet"', async () => {
    let up = false;
    stubPlannerFetch({
      [`GET ${LIST}`]: list,
      'GET /api/ai-assistants': () => (up ? bots() : refusedWith('Down', 500)),
    });
    render(<MyListView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hand several to a bot' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose Gym' }));
    expect(await screen.findByText('Your bots could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(/no bot yet/)).not.toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Hand it to Max' })).toBeInTheDocument();
  });

  it('the ones a bot did not take stay chosen, with the reason', async () => {
    stubPlannerFetch({
      [`GET ${LIST}`]: list,
      'GET /api/ai-assistants': bots,
      [`POST ${LIST}/t1/delegate`]: () =>
        refusedWith('That bot is already working on this task.', 400),
      [`POST ${LIST}/t2/delegate`]: () => ({ state: 'working' }),
    });
    render(<MyListView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hand several to a bot' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose Taxes' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose Rent' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hand all 2 to Max' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'One was not handed over. That bot is already working on this task.'
      )
    );
    expect(screen.getByRole('checkbox', { name: 'Choose Taxes' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Choose Rent' })).not.toBeChecked();
  });
});

describe('what is done', () => {
  it('is its own list, and one tap puts a to-do back', async () => {
    const { calls } = stubPlannerFetch({
      [`GET ${LIST}`]: list,
      [`DELETE ${LIST}/t1/done`]: () => {
        tasks = tasks.slice(1);
        return { todo: { id: 't1' } };
      },
    });
    render(<DoneListView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Put Taxes back on your list' }));
    await waitFor(() => expect(screen.queryByText('Taxes')).not.toBeInTheDocument());
    expect(calls[0].search.get('state')).toBe('done');
  });
});
