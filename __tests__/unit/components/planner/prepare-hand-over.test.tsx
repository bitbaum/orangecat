// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PrepareFor } from '@/components/planner/PrepareFor';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('get ready, then hand it all to a bot', () => {
  it('offers the Cat’s to-dos as they are, keeps them, and hands each to the bot picked', async () => {
    const delegated: string[] = [];
    let n = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body = (data: unknown, status = 200) =>
          new Response(JSON.stringify({ data }), { status });
        if (url.startsWith('/api/ai-assistants')) {
          return body([{ id: 'bot-1', title: 'Max' }]);
        }
        if (url === '/api/planner/tasks') {
          n += 1;
          return body({ id: `task-${n}` }, 201);
        }
        const m = url.match(/^\/api\/planner\/tasks\/(.+)\/delegate$/);
        if (m) {
          delegated.push(m[1]);
          return body({ ok: true });
        }
        if (url === '/api/planner/prepare') {
          throw new Error('the Cat’s to-dos must not be asked for again');
        }
        return new Response('{}', { status: 404 });
      })
    );
    const onAdded = vi.fn();
    render(
      <PrepareFor
        entry={{ title: 'Hackathon', day: '2026-11-21' }}
        today="2026-11-15"
        onAdded={onAdded}
        initialTodos={[
          { title: 'Pick a team', day: '2026-11-18' },
          { title: 'Charge the laptop', day: '2026-11-20' },
        ]}
      />
    );

    expect(screen.getByText('Pick a team')).toBeTruthy();
    fireEvent.click(screen.getByText('Add all'));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());

    fireEvent.click(await screen.findByRole('button', { name: 'Hand all 2 to Max' }));
    // One after another, in the order they were listed.
    await waitFor(() => expect(delegated).toEqual(['task-1', 'task-2']));
    expect(await screen.findByText('Max has all 2 and takes them one after another.')).toBeTruthy();
  });
});
