// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TaskBot, madeByWords } from '@/components/planner/TaskBot';
import { HAND_OVER_STOPPED } from '@/services/planner/hand-over-shape';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const bots = [{ id: 'b1', title: 'Scout' }];
const task = (more: Record<string, unknown> = {}) =>
  ({ id: 't1', title: 'Renew the domain', ...more }) as never;
const calls: string[] = [];
function answers() {
  calls.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      const data = url.endsWith('/hands')
        ? { hands: [], planner: true, summary: 'On its own it may change your to-dos.' }
        : { ok: true };
      return new Response(JSON.stringify({ data }), { status: 200 });
    })
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a to-do and its bot', () => {
  it('has a button that says what the bot may do before it is handed over', async () => {
    answers();
    const changed = vi.fn();
    render(<TaskBot task={task()} bots={bots} onChanged={changed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hand to a bot' }));
    expect(await screen.findByText('On its own it may change your to-dos.')).toBeTruthy();
    expect(calls.some(c => c.includes('/delegate'))).toBe(false);
    // The test page has no dialogs, so the open sheet counts as hidden there.
    fireEvent.click(screen.getByRole('button', { name: 'Hand it to Scout', hidden: true }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(calls).toContain('POST /api/planner/tasks/t1/delegate');
  });

  it('hands a stopped one over again with one tap', async () => {
    answers();
    const delegate = { assistantId: 'b1', state: 'failed', note: HAND_OVER_STOPPED };
    render(<TaskBot task={task({ delegate })} bots={bots} onChanged={vi.fn()} />);
    expect(screen.getByText(/The bot stopped before it finished/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hand it over again' }));
    await waitFor(() => expect(calls).toContain('POST /api/planner/tasks/t1/delegate'));
  });

  it('asks for the yes on the to-do, with what the yes does', () => {
    answers();
    const delegate = {
      assistantId: 'b1',
      state: 'needs_you',
      note: null,
      ask: { id: 'a1', sentence: 'Send the letter to Ana' },
    };
    render(<TaskBot task={task({ delegate })} bots={bots} onChanged={vi.fn()} />);
    expect(screen.getByText('Scout needs your yes')).toBeTruthy();
    expect(screen.getByText(/Send the letter to Ana/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hand to a bot' })).toBeNull();
  });
});

describe('who put it on the list', () => {
  it('names a bot, the Cat or a program, and nobody for the person', () => {
    expect(madeByWords('me', bots)).toBeNull();
    expect(madeByWords('cat', null)).toBe('Added by your Cat');
    expect(madeByWords('b1', bots)).toBe('Added by Scout');
    expect(madeByWords('other', bots)).toBe('Added by a program you connected');
    expect(madeByWords('dcr_1', null, 'Desk panel')).toBe('Added by Desk panel');
    expect(madeByWords('b1', null)).toBeNull();
  });
});
