// @vitest-environment jsdom
/**
 * A fleet bot's row in the list says what was said last, also when its chat
 * is not open: the list reads the chats kept in this browser. And the "+"
 * menu opens inside the screen on a phone.
 */
import { act, render, renderHook, screen, waitFor, fireEvent } from '@testing-library/react';
import { fleetConversationStore } from '@/components/companions/talk/fleet-chat';
import { NewMenu } from '@/components/companions/talk/NewMenu';
import { useFleetPreviews } from '@/components/companions/talk/useFleetPreviews';
import { COMPANION_COPY } from '@/config/companions';

beforeEach(() => {
  localStorage.clear();
});

async function talked(slug: string, asked: string, answered: string) {
  const store = fleetConversationStore(slug);
  const chat = await store.create({ title: asked });
  await store.append(chat.id, { id: 'm1', role: 'user', content: asked } as never);
  await store.append(chat.id, { id: 'm2', role: 'assistant', content: answered } as never);
}

describe('the last line of a fleet bot, for the list', () => {
  it('is read from this browser when the list loads, for every bot talked to', async () => {
    await talked('causius', 'What can you do?', 'I read official letters.');
    const { result } = renderHook(() => useFleetPreviews(['causius', 'diplodoctor']));
    await waitFor(() => expect(result.current[0].causius).toBe('I read official letters.'));
    expect(result.current[0].diplodoctor).toBeUndefined();
  });

  it('what an open chat tells the list is not overwritten by the older read', async () => {
    await talked('causius', 'What can you do?', 'I read official letters.');
    const { result } = renderHook(() => useFleetPreviews(['causius']));
    act(() => result.current[1]('causius', 'A newer answer.'));
    await new Promise(r => setTimeout(r, 30));
    expect(result.current[0].causius).toBe('A newer answer.');
  });

  it('bots that arrive later are read then', async () => {
    await talked('causius', 'Hello', 'Hello back.');
    const { result, rerender } = renderHook(({ slugs }) => useFleetPreviews(slugs), {
      initialProps: { slugs: [] as string[] },
    });
    expect(result.current[0]).toEqual({});
    rerender({ slugs: ['causius'] });
    await waitFor(() => expect(result.current[0].causius).toBe('Hello back.'));
  });
});

describe('the "+" menu of the list', () => {
  it('opens from the right edge, where its button is, at every width', () => {
    render(<NewMenu onNewCompanion={() => undefined} onNewRoom={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: COMPANION_COPY.talk.newAny }));
    const menu = screen.getByRole('menu');
    expect(menu.className).toMatch(/\bright-0\b/);
    expect(menu.className).not.toMatch(/\bleft-0\b/);
  });
});
