// @vitest-environment jsdom
/**
 * A bot's chat drawn for real on the shared chat frame (chatkit's ChatApp),
 * the frame the Cat's chat sits on. What the frame can do the bot's chat can
 * do: this draws it over a stand-in server and reads the screen.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CompanionChat } from '@/components/companions/talk/CompanionChat';
import { COMPANION_COPY } from '@/config/companions';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/hooks/useDisplayCurrency', () => ({
  useDisplayCurrency: () => ({ formatAmountBtc: (n: number) => `${n} BTC` }),
}));
vi.mock('@/hooks/useDisplayDate', () => ({ useDisplayDate: () => ({ locale: 'en-GB' }) }));
vi.mock('@/hooks/useListenSpeaker', () => ({ useListenSpeaker: () => null }));
vi.mock('@/stores/waiting', () => ({ waitingActions: { refresh: vi.fn(async () => {}) } }));
vi.mock('@/components/companions/talk/BotPage', () => ({
  BotPage: ({ threads }: { threads: readonly { id: string }[] }) => (
    <div data-testid="bot-page">{threads.length} chats</div>
  ),
}));

const BOT = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';
const CONV = '11111111-2222-3333-4444-555555555555';
const base = `/api/ai-assistants/${BOT}/conversations`;
const row = {
  id: BOT,
  title: 'Funes',
  description: 'keeps the books',
  avatarUrl: null,
  welcomeMessage: 'What shall I remember?',
  mine: true,
  lastAt: null,
  preview: null,
};

const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
let asked: { key: string; body?: unknown }[] = [];
let threads: unknown[] = [];
/** Lines after the two every test starts with. */
let more: unknown[] = [];

beforeEach(() => {
  asked = [];
  more = [];
  threads = [
    { id: CONV, title: 'Books', last_message_at: '2026-12-26T10:00:00Z', created_at: 'x' },
  ];
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  })) as never;
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.scrollTo ??= (() => {}) as never;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${String(url)}`;
      asked.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (key === `GET ${base}`) {
        return ok(threads);
      }
      if (key === `GET ${base}/${CONV}`) {
        return ok({
          title: 'Books',
          waiting: null,
          messages: [
            { id: '1', role: 'user', content: 'What did I spend?', created_at: 't1' },
            { id: '2', role: 'assistant', content: 'Forty francs.', created_at: 't2' },
            ...more,
          ],
        });
      }
      if (key === `POST ${base}/${CONV}/messages`) {
        return ok({
          userMessage: { id: '3', role: 'user', content: 'And yesterday?', created_at: 't3' },
          assistantMessage: { id: '4', role: 'assistant', content: 'Twelve.', created_at: 't4' },
        });
      }
      // Hands, chips and anything else the page reads on the side.
      return ok([]);
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("a bot's chat on the shared frame", () => {
  it('opens on the latest chat, with what was said', async () => {
    render(<CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={() => {}} />);
    expect(await screen.findByText('Forty francs.')).toBeTruthy();
    expect(screen.getByText('What did I spend?')).toBeTruthy();
  });

  it('has what the frame gives every chat: Talk, and a new chat', async () => {
    const { container } = render(
      <CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={() => {}} />
    );
    await screen.findByText('Forty francs.');
    expect(container.querySelector('.ck-app')).toBeTruthy();
    expect(container.querySelector('.ck-app-talk')).toBeTruthy();
    // A bot keeps what it is told: no chat that keeps nothing is offered.
    expect(screen.queryByRole('button', { name: /temporary/i })).toBeNull();
  });

  it('sends a message to the open chat and shows the answer', async () => {
    const onActivity = vi.fn();
    render(<CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={onActivity} />);
    await screen.findByText('Forty francs.');
    const box = screen.getByPlaceholderText(COMPANION_COPY.talk.companion.placeholder('Funes'));
    fireEvent.change(box, { target: { value: 'And yesterday?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByText('Twelve.')).toBeTruthy();
    expect(asked.find(a => a.key === `POST ${base}/${CONV}/messages`)?.body).toEqual({
      content: 'And yesterday?',
    });
    await waitFor(() => expect(onActivity).toHaveBeenCalled());
  });

  it('greets in a first chat with the bot’s own welcome line', async () => {
    threads = [];
    render(<CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={() => {}} />);
    expect(await screen.findByText('What shall I remember?')).toBeTruthy();
  });

  it('opens the short sheet for somebody else’s bot, with your chats with it', async () => {
    render(
      <CompanionChat
        id={BOT}
        row={{ ...row, mine: false }}
        onBack={() => {}}
        onActivity={() => {}}
      />
    );
    await screen.findByText('Forty francs.');
    fireEvent.click(screen.getByRole('button', { name: `Funes · ${COMPANION_COPY.talk.details}` }));
    expect(await screen.findByText(COMPANION_COPY.talk.companion.profile)).toBeTruthy();
    expect(screen.getByText(/· Books$/)).toBeTruthy();
    expect(screen.queryByTestId('bot-page')).toBeNull();
  });

  it('offers no live view in a chat without a browser', async () => {
    render(<CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={() => {}} />);
    await screen.findByText('Forty francs.');
    expect(screen.queryByRole('link', { name: COMPANION_COPY.talk.browser.watch })).toBeNull();
  });

  it('and links to it once a step has opened a page', async () => {
    more = [
      {
        id: '3',
        role: 'assistant',
        content: 'Now on: “Prices” https://example.com/prices\n\nIt says: Three plans.',
        created_at: 't3',
      },
    ];
    render(<CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={() => {}} />);
    const link = await screen.findByRole('link', { name: COMPANION_COPY.talk.browser.watch });
    expect(link.getAttribute('href')).toContain('/terminal?view=browser');
  });

  it('hands the bot’s page the same chats the frame lists', async () => {
    render(<CompanionChat id={BOT} row={row} onBack={() => {}} onActivity={() => {}} />);
    await screen.findByText('Forty francs.');
    // The bot's face and name in the header: who this is, and the way to its page.
    const who = screen.getByRole('button', {
      name: `Funes · ${COMPANION_COPY.talk.details}`,
    });
    expect(who.textContent).toContain('Funes');
    fireEvent.click(who);
    expect((await screen.findByTestId('bot-page')).textContent).toBe('1 chats');
    // The chat is still there behind the page: a running answer is not cut off.
    expect(document.querySelector('.ck-app')).toBeTruthy();
    expect(screen.getByText('Forty francs.')).toBeTruthy();
  });
});
