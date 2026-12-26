// @vitest-environment jsdom
/**
 * A fleet bot's chat drawn for real on the shared chat frame (chatkit's
 * ChatApp), the frame the Cat's and a person's own bots' chats sit on. This
 * draws it over a stand-in product and reads the screen and the device.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FleetChat } from '@/components/companions/talk/FleetChat';
import { fleetChatsKey, oldFleetThreadKey } from '@/components/companions/talk/fleet-chat';
import { COMPANION_COPY } from '@/config/companions';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/hooks/useDisplayDate', () => ({ useDisplayDate: () => ({ locale: 'en-GB' }) }));
vi.mock('@/hooks/useListenSpeaker', () => ({ useListenSpeaker: () => null }));

const bot = {
  slug: 'diplodoctor',
  name: 'Diplodoctor',
  what: 'Answers health questions.',
  job: 'Answers health questions.',
  url: 'https://diplodoctor.example',
  mark: 'https://diplodoctor.example/mark.svg',
};
let asked: { messages: { role: string; content: string }[] }[] = [];

beforeEach(() => {
  asked = [];
  localStorage.clear();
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
      if (String(url).endsWith('/fleet/diplodoctor/ask')) {
        asked.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ success: true, data: { text: 'Rest it.' } }));
      }
      return new Response(JSON.stringify({ success: true, data: [] }));
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

const draw = (onPreview = vi.fn()) =>
  render(<FleetChat slug="diplodoctor" bot={bot} onBack={() => {}} onPreview={onPreview} />);

describe("a fleet bot's chat on the shared frame", () => {
  it('is the same frame as every other chat, and says whose it is', async () => {
    const { container } = draw();
    await waitFor(() => expect(container.querySelector('.ck-app')).toBeTruthy());
    expect(container.querySelector('.ck-app-talk')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: `Diplodoctor · ${COMPANION_COPY.talk.details}` })
    ).toBeTruthy();
    // Under the box: where the answers come from and where the chat is kept.
    expect(screen.getByRole('link', { name: 'diplodoctor.example' })).toBeTruthy();
    expect(container.textContent).toContain(COMPANION_COPY.talk.fleetSaved);
  });

  it('sends a message, shows the answer, keeps the chat on the device and tells the list', async () => {
    const onPreview = vi.fn();
    draw(onPreview);
    const box = await screen.findByPlaceholderText(
      COMPANION_COPY.talk.fleet.placeholder('Diplodoctor')
    );
    fireEvent.change(box, { target: { value: 'My knee hurts' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByText('Rest it.')).toBeTruthy();
    expect(asked[0].messages).toEqual([{ role: 'user', content: 'My knee hurts' }]);
    await waitFor(() => expect(onPreview).toHaveBeenCalledWith('diplodoctor', 'Rest it.'));
    // The list of this bot's chats is on the device, with the chat in it.
    await waitFor(() =>
      expect(localStorage.getItem(`${fleetChatsKey('diplodoctor')}:v1`)).toContain('My knee hurts')
    );
  });

  it('shows what somebody wrote before the bot could hold several chats', async () => {
    localStorage.setItem(
      oldFleetThreadKey('diplodoctor'),
      JSON.stringify([
        { id: 'u1', role: 'user', content: 'Is a fever of 39 dangerous?' },
        { id: 'a1', role: 'assistant', content: 'For an adult, usually not by itself.' },
      ])
    );
    const onPreview = vi.fn();
    draw(onPreview);
    await waitFor(() =>
      expect(onPreview).toHaveBeenCalledWith('diplodoctor', 'For an adult, usually not by itself.')
    );
    expect(localStorage.getItem(oldFleetThreadKey('diplodoctor'))).toBeNull();
  });
});
