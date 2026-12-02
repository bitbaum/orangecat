// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TodayInCalendar } from '@/app/(authenticated)/dashboard/tasks/components/TodayInCalendar';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const page = {
  today: '2026-11-15',
  days: 15,
  zone: 'Europe/Zurich',
  googleNote: null,
  byDay: [
    {
      day: '2026-11-21',
      rows: [
        {
          source: 'linked',
          title: 'Hackathon',
          time: '09:00 to 18:00',
          location: 'Zurich',
          calendarName: 'Work',
          startMinute: 540,
          endMinute: 1080,
        },
      ],
    },
  ],
};

function mockFetch(posted: unknown[]) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const body = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });
    if (url.startsWith('/api/calendar/linked')) {
      return body({
        calendars: [
          {
            id: 'c1',
            name: 'Work',
            provider: 'google',
            hint: 'calendar.google.com/…a1b2',
            lastOkAt: null,
            lastError: null,
          },
        ],
      });
    }
    if (url.startsWith('/api/calendar')) {
      return body(page);
    }
    if (url === '/api/planner/prepare') {
      return body({
        todos: [
          { title: 'Pick a team', day: '2026-11-18' },
          { title: 'Charge the laptop', day: '2026-11-20' },
        ],
      });
    }
    if (url === '/api/planner/tasks') {
      posted.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ data: { id: `task-${posted.length}` } }), {
        status: 201,
      });
    }
    return new Response('{}', { status: 404 });
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the to-do list prepares for what is in the calendar', () => {
  it('names the linked calendar, shows what is coming, and keeps the suggested to-dos', async () => {
    const posted: unknown[] = [];
    vi.stubGlobal('fetch', mockFetch(posted));
    const onTaskAdded = vi.fn();
    render(<TodayInCalendar today="2026-11-15" onTaskAdded={onTaskAdded} />);

    expect(await screen.findByText('Hackathon')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByLabelText('Calendars shown').textContent).toContain('Work')
    );
    expect(screen.getByText('Manage')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Get ready for Hackathon'));
    fireEvent.click(screen.getByText('What should I prepare?'));
    expect(await screen.findByText('Pick a team')).toBeTruthy();

    fireEvent.click(screen.getByText('Add all'));
    await waitFor(() => expect(onTaskAdded).toHaveBeenCalled());
    expect(posted).toEqual([
      expect.objectContaining({ title: 'Pick a team', day: '2026-11-18' }),
      expect.objectContaining({ title: 'Charge the laptop', day: '2026-11-20' }),
    ]);
    expect(screen.getAllByLabelText('On your list')).toHaveLength(2);
  });
});
