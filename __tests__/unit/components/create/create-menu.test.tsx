// @vitest-environment jsdom
/**
 * Making something starts in one place: words go to the Cat as something to
 * make, and a to-do or a calendar entry is saved without leaving the page.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CreateMenu } from '@/components/create/CreateMenu';
import { createAskFor } from '@/config/create-options';

const { push, door, auth } = vi.hoisted(() => ({
  push: vi.fn(),
  door: vi.fn(),
  auth: { user: null as { id: string } | null },
}));

vi.mock('@/stores/auth', () => ({
  useAuthStore: (select: (state: typeof auth) => unknown) => select(auth),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/components/map/TheDoor', () => ({
  TheDoor: (props: { sentenceFor: (words: string) => string; onSent: () => void }) => {
    door(props.sentenceFor('a bot that teaches Spanish'));
    return <button onClick={props.onSent}>send</button>;
  },
}));
vi.mock('@/components/planner/QuickAdd', () => ({
  QuickAdd: ({
    kind,
    onAdd,
  }: {
    kind: string;
    onAdd: (entry: object, files: unknown[]) => Promise<boolean>;
  }) => (
    <button
      onClick={() =>
        void onAdd(
          { title: 'Dentist', links: [], day: null, time: null, minutes: null, place: null },
          []
        )
      }
    >
      add {kind}
    </button>
  ),
}));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  auth.user = { id: 'user-1' };
});

describe('the create menu', () => {
  it('hands the words to the Cat as something to make', () => {
    const onDone = vi.fn();
    render(<CreateMenu onDone={onDone} />);
    expect(door).toHaveBeenCalledWith(createAskFor('a bot that teaches Spanish'));
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(onDone).toHaveBeenCalled();
  });

  it('saves a to-do in place, without giving it a day it does not have', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: { id: 't1' } }) });
    const onDone = vi.fn();
    render(<CreateMenu onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /^To-do/ }));
    fireEvent.click(screen.getByRole('button', { name: 'add task' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/planner/tasks');
    expect(JSON.parse(init.body)).toMatchObject({ title: 'Dentist', day: null });
    expect(push).not.toHaveBeenCalled();
  });

  it('saves a calendar entry in place', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: { id: 'e1' } }) });
    const onDone = vi.fn();
    // The calendar page under the sheet reads itself again on this.
    const pageReads = vi.fn();
    window.addEventListener('focus', pageReads);
    render(<CreateMenu onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /^Calendar entry/ }));
    fireEvent.click(screen.getByRole('button', { name: 'add calendar' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe('/api/calendar');
    expect(pageReads).toHaveBeenCalled();
    window.removeEventListener('focus', pageReads);
  });

  it('stays open when it was not saved, and Back returns to the list', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    const onDone = vi.fn();
    render(<CreateMenu onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /^To-do/ }));
    fireEvent.click(screen.getByRole('button', { name: 'add task' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('link', { name: /^Post/ })).toBeInTheDocument();
    // Back removed itself: without this a keyboard starts again from the top.
    expect(screen.getByRole('button', { name: /^To-do/ })).toHaveFocus();
  });

  it('sends a visitor to the pages, which ask them to sign in', () => {
    auth.user = null;
    render(<CreateMenu />);
    expect(screen.getByRole('link', { name: /^To-do/ })).toHaveAttribute(
      'href',
      '/dashboard/tasks'
    );
  });
});
