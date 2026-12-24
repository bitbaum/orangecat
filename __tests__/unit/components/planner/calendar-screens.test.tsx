// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { AddSheet } from '@/components/planner/calendar/AddSheet';
import { EventSheet } from '@/components/planner/calendar/EventSheet';
import { ShareOut } from '@/components/planner/calendar/ShareOut';
import { CalendarView } from '@/components/planner/CalendarView';
import type { CalendarPageRow } from '@/services/planner/calendar-page';
import {
  openDialogs,
  refusedWith,
  stubPlannerFetch,
  typeAndLeave,
} from '../../../../test-utils/plannerFetch';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/dashboard/calendar',
  useSearchParams: () => new URLSearchParams(),
}));

const E1 = '/api/calendar/e1';
const DAY = '2099-01-05';
const row: CalendarPageRow = {
  source: 'calendar',
  entryId: 'e1',
  title: 'Dentist',
  time: '09:00 to 10:00',
  location: 'Chur',
  startMinute: 540,
  endMinute: 600,
};
const first = {
  id: 'e1',
  source: 'calendar',
  title: 'Dentist',
  start: `${DAY}T09:00:00+01:00`,
  end: `${DAY}T10:00:00+01:00`,
  all_day: false,
  where: 'Chur',
  notes: null,
  repeats: null as { rule: string; words: string } | null,
};
let entry = first;

beforeEach(() => {
  entry = first;
  openDialogs();
  vi.mocked(toast.success).mockClear();
});
afterEach(async () => {
  cleanup();
  // A closing sheet keeps what was typed: its last call goes out first.
  await new Promise(done => setTimeout(done));
  vi.unstubAllGlobals();
});

const show = (over: Partial<CalendarPageRow> = {}) => {
  const props = { day: DAY, today: DAY, onClose: vi.fn(), onChanged: vi.fn() };
  render(<EventSheet row={{ ...row, ...over }} {...props} />);
  return props;
};

describe('an entry of your own', () => {
  const server = () =>
    stubPlannerFetch({
      [`GET ${E1}`]: () => ({ entry }),
      [`PATCH ${E1}`]: () => ({ entry, undo: { arguments: { id: 'e1', start: first.start } } }),
      [`DELETE ${E1}`]: () => ({
        entry,
        undo: { arguments: { title: 'Dentist', start: first.start, zone: 'Asia/Tokyo' } },
      }),
      'POST /api/calendar': () => ({ entry }),
    });

  it('place, time and length are changed where they stand, and the last change taken back', async () => {
    const { sent } = server();
    const props = show();
    typeAndLeave(await screen.findByLabelText('Where'), 'Zurich');
    fireEvent.click(screen.getByRole('radio', { name: /11:00/ }));
    fireEvent.click(screen.getAllByRole('radio', { name: /30\s*min/ })[0]);
    await waitFor(() =>
      expect(sent('PATCH', E1)).toEqual([
        { where: 'Zurich' },
        { start: `${DAY}T11:00` },
        { start: `${DAY}T09:00`, minutes: 30 },
      ])
    );
    expect(props.onChanged).toHaveBeenCalledTimes(3);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(sent('PATCH', E1)[3]).toMatchObject({ start: first.start }));
  });

  it('is removed, and Undo puts the whole entry back on its own clock', async () => {
    const { calls } = server();
    const props = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from calendar' }));
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
    const options = vi.mocked(toast.success).mock.calls[0][1] as unknown as {
      action: { onClick: () => void };
    };
    options.action.onClick();
    await waitFor(() =>
      expect(calls.find(c => c.method === 'POST')?.body).toEqual({
        title: 'Dentist',
        start: first.start,
        zone: 'Asia/Tokyo',
      })
    );
  });

  it('one that repeats can lose the day it was opened on', async () => {
    entry = { ...first, repeats: { rule: 'FREQ=WEEKLY;BYDAY=MO', words: 'every Monday' } };
    const { sent } = server();
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^Remove only / }));
    await waitFor(() => expect(sent('PATCH', E1)).toEqual([{ skip: DAY }]));
  });

  it('one that repeats says that a change is for all of its days', async () => {
    entry = { ...first, repeats: { rule: 'FREQ=WEEKLY;BYDAY=MO', words: 'every Monday' } };
    const { sent } = server();
    show();
    expect(await screen.findByText(/changes all of its days/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Every week' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Remove all of its days' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Once' }));
    await waitFor(() =>
      expect(sent('PATCH', E1)).toEqual([{ start: `${DAY}T09:00`, repeats: null }])
    );
  });
});

describe('an entry that is kept somewhere else', () => {
  it('says where it is changed, with the link, and offers no fields', () => {
    stubPlannerFetch({});
    show({ entryId: undefined, source: 'linked', calendarName: 'Work', provider: 'outlook' });
    expect(screen.getByText(/in your Work calendar. Change it there/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Outlook' })).toHaveAttribute(
      'href',
      'https://outlook.live.com/calendar/'
    );
    expect(screen.queryByLabelText('Where')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
  });

  it('a booking is changed on its own page', () => {
    stubPlannerFetch({});
    show({ entryId: undefined, source: 'booking', href: '/dashboard/bookings/b' });
    expect(screen.getByRole('link', { name: 'Open the booking' })).toHaveAttribute(
      'href',
      '/dashboard/bookings/b'
    );
  });
});

describe('the calendar page', () => {
  it('an empty slot starts an entry there with the title in focus', () => {
    stubPlannerFetch({});
    render(
      <AddSheet
        open
        today={DAY}
        day={DAY}
        time="11:00"
        busy={false}
        onClose={vi.fn()}
        onAdd={vi.fn()}
        onAddTask={vi.fn()}
      />
    );
    expect(screen.getByRole('textbox', { name: 'Add to your calendar' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: /11:00/ })).toBeChecked();
  });

  it('says it is loading, never "nothing planned"; a failed read can be tried again', async () => {
    let up = false;
    stubPlannerFetch({
      'GET /api/calendar/linked': () => ({ calendars: [] }),
      'GET /api/planner/tasks': () => ({ today: DAY, tasks: [], total: 0, more: 0 }),
      'GET /api/calendar': ({ search }) =>
        up
          ? { today: search.get('from'), days: 42, zone: null, googleNote: null, byDay: [] }
          : refusedWith('Down', 500),
    });
    render(<CalendarView />);
    expect(screen.getByText('Loading your calendar')).toBeInTheDocument();
    expect(screen.queryByText('Nothing planned.')).not.toBeInTheDocument();
    expect(await screen.findByText('Your calendar could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing planned.')).not.toBeInTheDocument();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Nothing planned.')).toBeInTheDocument();
  });
});

describe('your calendar on your phone', () => {
  const links = { https: 'https://app.test/feed.ics', webcal: 'webcal://app.test/feed.ics' };
  it('to-dos are in it when switched on, and the switch goes back when that failed', async () => {
    let works = true;
    const { sent } = stubPlannerFetch({
      'GET /api/calendar/share': () => ({ links, todos: false }),
      'PATCH /api/calendar/share': ({ body }) =>
        works ? { links, todos: body.todos } : refusedWith('Not now', 500),
    });
    render(<ShareOut />);
    const todos = await screen.findByRole('switch', { name: 'Show to-dos in it' });
    fireEvent.click(todos);
    await waitFor(() => expect(sent('PATCH', '/api/calendar/share')).toEqual([{ todos: true }]));
    await waitFor(() => expect(todos).toBeEnabled());
    expect(todos).toBeChecked();
    works = false;
    fireEvent.click(todos);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Not now'));
    expect(todos).toBeChecked();
  });
});
