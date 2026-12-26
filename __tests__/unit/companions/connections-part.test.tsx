// @vitest-environment jsdom
/**
 * The switch per tool of a connection: "Ask me", "Off", and "On its own"
 * only where the server says the tool reads only.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionsPart } from '@/components/companions/talk/ConnectionsPart';
import { COMPANION_COPY } from '@/config/companions';

const copy = COMPANION_COPY.talk.connections;
const tool = (name: string, reads: boolean) => ({
  name,
  title: name,
  about: '',
  reads,
  args: '',
  mode: 'ask',
});
const connections = [
  {
    id: '11111111-2222-3333-4444-555555555555',
    name: 'Notes',
    host: 'notes.example.com',
    hasToken: false,
    tools: [tool('search', true), tool('add', false)],
    checkedAt: null,
  },
];
let sent: Array<{ url: string; method: string; body: unknown }> = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      sent.push({
        url: String(url),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return new Response(JSON.stringify({ success: true, data: { connections } }));
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('the switch of one tool', () => {
  it('offers "On its own" only for a tool that says it only reads, and sends the choice', async () => {
    render(<ConnectionsPart />);
    fireEvent.click(await screen.findByText('Notes'));
    const reads = (await screen.findByText('search')).closest('li') as HTMLElement;
    const writes = screen.getByText('add').closest('li') as HTMLElement;
    const names = (li: HTMLElement) =>
      within(li)
        .getAllByRole('option')
        .map(o => o.textContent);
    expect(names(reads)).toEqual([copy.ask, copy.alone, copy.off]);
    expect(names(writes)).toEqual([copy.ask, copy.off]);

    fireEvent.change(within(reads).getByRole('combobox'), { target: { value: 'auto' } });
    await screen.findByText('Notes');
    expect(sent.at(-1)).toMatchObject({ method: 'PATCH', body: { tool: 'search', mode: 'auto' } });
  });

  it('says in the introduction what "On its own" means', () => {
    expect(copy.intro).toContain('On its own');
    expect(copy.intro).toContain('the chat shows what they sent');
  });
});
