// @vitest-environment jsdom
/**
 * The switch per tool of a connection: "Ask me", "Off", and "On its own"
 * only where the server says the tool reads only.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionsPart } from '@/components/companions/talk/ConnectionsPart';
import { CATBOT_DESKTOP_AGENT_MARK } from '@/config/catbot-desktop';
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

describe('a server that wants a sign-in', () => {
  it('says where the person will go, and sends them only by their own tap', async () => {
    const go = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign: go });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        sent.push({
          url: String(url),
          method: init?.method ?? 'GET',
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        const data =
          init?.method === 'POST'
            ? { signIn: { url: 'https://login.example/authorize?x=1', host: 'login.example' } }
            : { connections: [] };
        return new Response(JSON.stringify({ success: true, data }));
      })
    );
    render(<ConnectionsPart from="9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea" />);
    fireEvent.click(await screen.findByRole('button', { name: copy.add }));
    fireEvent.change(screen.getByPlaceholderText(copy.namePlaceholder), {
      target: { value: 'Notes' },
    });
    fireEvent.change(screen.getByPlaceholderText(copy.urlPlaceholder), {
      target: { value: 'https://notes.example/mcp' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByText(copy.signInNeeded('login.example'))).toBeTruthy();
    // The bot's page is where the person comes back to.
    expect(sent.at(-1)).toMatchObject({
      method: 'POST',
      body: { name: 'Notes', from: '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea' },
    });
    expect(go).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: copy.signIn('login.example') }));
    expect(go).toHaveBeenCalledWith('https://login.example/authorize?x=1');
  });

  it('in the desktop app says the step needs the browser, and offers no way out of the app', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: `x ${CATBOT_DESKTOP_AGENT_MARK}/0.1.1` });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        const data =
          init?.method === 'POST'
            ? { signIn: { url: 'https://login.example/authorize?x=1', host: 'login.example' } }
            : { connections: [] };
        return new Response(JSON.stringify({ success: true, data }));
      })
    );
    render(<ConnectionsPart />);
    fireEvent.click(await screen.findByRole('button', { name: copy.add }));
    fireEvent.change(screen.getByPlaceholderText(copy.namePlaceholder), {
      target: { value: 'Notes' },
    });
    fireEvent.change(screen.getByPlaceholderText(copy.urlPlaceholder), {
      target: { value: 'https://notes.example/mcp' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.save }));
    expect(await screen.findByText(copy.signInInBrowser)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.signIn('login.example') })).toBeNull();
  });
});
