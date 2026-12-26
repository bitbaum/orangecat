// @vitest-environment jsdom
/**
 * A bot's page holds everything its owner set, in one place: no part of it is
 * a link to another page any more, and its conversations lead back to the chat.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { COMPANION_COPY } from '@/config/companions';

vi.mock('@/components/companions/LibraryList', () => ({
  LibraryList: ({ embedded }: { embedded?: boolean }) => <p>files {String(embedded)}</p>,
}));
vi.mock('@/components/companions/MemoryList', () => ({
  MemoryList: ({ embedded }: { embedded?: boolean }) => <p>memory {String(embedded)}</p>,
}));
vi.mock('@/components/companions/talk/AbilitiesRow', () => ({
  AbilitiesRow: ({ startOpen }: { startOpen?: boolean }) => <p>abilities {String(startOpen)}</p>,
}));
vi.mock('@/components/companions/talk/ConnectionsPart', () => ({
  ConnectionsPart: () => <p>connections</p>,
}));
vi.mock('@/components/companions/talk/RoutineRow', () => ({ RoutineRow: () => <p>routines</p> }));
vi.mock('@/components/companions/talk/ModelRow', () => ({ ModelRow: () => <p>model</p> }));
vi.mock('@/components/companions/talk/RulesRow', () => ({ RulesRow: () => <p>rules</p> }));
vi.mock('@/components/companions/talk/BotPictureRow', () => ({
  BotPictureRow: () => <p>picture</p>,
}));

import { BotPage } from '@/components/companions/talk/BotPage';

const copy = COMPANION_COPY.talk.page;
const row = {
  id: 'b1',
  title: 'Scout',
  description: 'Finds venues.' as string | null,
  avatarUrl: null,
  welcomeMessage: null,
  mine: true,
  lastAt: null,
  preview: null,
};

function show(bot = row) {
  const on = { onBack: vi.fn(), onSaved: vi.fn(), onNewThread: vi.fn(), onThread: vi.fn() };
  render(
    <BotPage
      row={bot}
      threads={[{ id: 't1', title: 'Venues', created_at: '2026-12-20T10:00:00Z' }]}
      activeThreadId="t1"
      {...on}
    />
  );
  return on;
}

describe('a bot’s page', () => {
  it('has every part on it, and the lists sit inside it', () => {
    show();
    for (const heading of [
      copy.job,
      copy.may,
      COMPANION_COPY.talk.connections.title,
      copy.routines,
      copy.files,
      copy.remembers,
      copy.answers,
      copy.conversations,
    ]) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(screen.getByText('files true')).toBeTruthy();
    expect(screen.getByText('memory true')).toBeTruthy();
    expect(screen.getByText('abilities true')).toBeTruthy();
    expect(screen.getByText('Finds venues.')).toBeTruthy();
  });

  it('says so when the bot has no job yet', () => {
    show({ ...row, description: null });
    expect(screen.getByText(copy.noJob)).toBeTruthy();
  });

  it('goes back to the chat, and a conversation opens there', () => {
    const on = show();
    fireEvent.click(screen.getByRole('button', { name: copy.back }));
    expect(on.onBack).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Venues/ }));
    expect(on.onThread).toHaveBeenCalledWith('t1');
    fireEvent.click(screen.getByRole('button', { name: COMPANION_COPY.room.newConversation }));
    expect(on.onNewThread).toHaveBeenCalled();
  });
});
