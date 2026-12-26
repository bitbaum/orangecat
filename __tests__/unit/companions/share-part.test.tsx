// @vitest-environment jsdom
/**
 * Sharing a bot, on the screen: the owner's part of the bot's page, and the
 * sheet a person sees after opening an invite link.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JoinSheet } from '@/components/companions/talk/JoinSheet';
import { SharePart, inviteLink } from '@/components/companions/talk/SharePart';
import { COMPANION_COPY } from '@/config/companions';

const BOT = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';
const CODE = `${BOT}.abcdefghijklmnopqrstuvwxyz012345`;
const copy = COMPANION_COPY.talk.share;

const nav = vi.hoisted(() => ({ replace: vi.fn(), query: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

let asked: { key: string; body?: unknown }[] = [];
let answers: Record<string, () => Response> = {};
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }));
const missing = () =>
  new Response(JSON.stringify({ success: false, error: { message: 'gone' } }), { status: 404 });

beforeEach(() => {
  asked = [];
  answers = {};
  nav.replace.mockClear();
  nav.query = '';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${String(url)}`;
      asked.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return (answers[key] ?? missing)();
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

const share = `/api/ai-assistants/${BOT}/share`;

describe("the owner's part: who can use it", () => {
  it('says only you, and makes a link on one tap', async () => {
    answers[`GET ${share}`] = () => ok({ code: null, accepting: false, people: [] });
    answers[`POST ${share}`] = () => ok({ code: CODE, accepting: true, people: [] });
    render(<SharePart id={BOT} />);
    expect(await screen.findByText(copy.onlyYou)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.make }));
    const field = (await screen.findByLabelText(copy.link)) as HTMLInputElement;
    expect(field.value).toBe(inviteLink(CODE, window.location.origin));
    expect(field.value).toContain('/catbot?join=');
    expect(asked.at(-1)).toEqual({ key: `POST ${share}`, body: { change: 'make' } });
  });

  it('asks before replacing the link, and says what that does', async () => {
    answers[`GET ${share}`] = () => ok({ code: CODE, accepting: true, people: [] });
    answers[`POST ${share}`] = () =>
      ok({ code: `${BOT}.${'z'.repeat(32)}`, accepting: true, people: [] });
    render(<SharePart id={BOT} />);
    fireEvent.click(await screen.findByRole('button', { name: copy.renew }));
    expect(screen.getByText(copy.renewConfirm)).toBeTruthy();
    expect(asked.some(a => a.key.startsWith('POST'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: copy.renew }));
    await waitFor(() =>
      expect(asked.at(-1)).toEqual({ key: `POST ${share}`, body: { change: 'renew' } })
    );
  });

  it('lists the people who have it, and removes one after a second tap', async () => {
    const people = [
      { id: 'ana-id', username: 'ana', name: null, avatarUrl: null },
      { id: 'ben-id', username: 'ben', name: 'Ben', avatarUrl: null },
    ];
    answers[`GET ${share}`] = () => ok({ code: CODE, accepting: true, people });
    answers[`DELETE ${share}?user=ana-id`] = () =>
      ok({ code: CODE, accepting: true, people: people.slice(1) });
    render(<SharePart id={BOT} />);
    expect(await screen.findByText(copy.people(2))).toBeTruthy();
    expect(screen.getByText('@ana')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: copy.remove })[0]);
    expect(asked.some(a => a.key.startsWith('DELETE'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: copy.removeConfirm('@ana') }));
    expect(await screen.findByText(copy.people(1))).toBeTruthy();
    expect(screen.queryByText('@ana')).toBeNull();
  });

  it('shows no link while it is stopped', async () => {
    answers[`GET ${share}`] = () => ok({ code: CODE, accepting: false, people: [] });
    render(<SharePart id={BOT} />);
    expect(await screen.findByText(copy.stopped)).toBeTruthy();
    expect(screen.queryByLabelText(copy.link)).toBeNull();
    expect(screen.getByRole('button', { name: copy.make })).toBeTruthy();
  });
});

describe('opening an invite link', () => {
  // The sheet is the shared chat package's dialog, which jsdom does not open:
  // its buttons are asked for with `hidden`.
  const join = '/api/ai-assistants/join';
  const invitation = {
    id: BOT,
    title: 'Funes',
    description: 'keeps the books',
    avatarUrl: null,
    owner: 'Cato',
    mine: false,
    joined: false,
  };

  it('draws nothing without a link in the address', () => {
    const { container } = render(<JoinSheet onJoined={() => {}} />);
    expect(container.textContent).toBe('');
    expect(asked).toEqual([]);
  });

  it('says which bot and whose, adds nothing by itself, and adds it on one tap', async () => {
    nav.query = `join=${encodeURIComponent(CODE)}`;
    answers[`GET ${join}?code=${encodeURIComponent(CODE)}`] = () => ok(invitation);
    answers[`POST ${join}`] = () => ok({ id: BOT });
    const onJoined = vi.fn();
    render(<JoinSheet onJoined={onJoined} />);
    expect(await screen.findByText(copy.join.title('Funes'))).toBeTruthy();
    expect(screen.getByText(copy.join.from('Cato'))).toBeTruthy();
    expect(asked.some(a => a.key.startsWith('POST'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: copy.join.take, hidden: true }));
    await waitFor(() => expect(onJoined).toHaveBeenCalled());
    expect(asked.at(-1)).toEqual({ key: `POST ${join}`, body: { code: CODE } });
    expect(nav.replace).toHaveBeenCalledWith(`/catbot?with=${BOT}`);
  });

  it('says so when the link no longer works', async () => {
    nav.query = `join=${encodeURIComponent(CODE)}`;
    render(<JoinSheet onJoined={() => {}} />);
    expect(await screen.findByText(copy.join.gone)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.join.take, hidden: true })).toBeNull();
  });

  it('offers the chat, not a second copy, to somebody who has the bot already', async () => {
    nav.query = `join=${encodeURIComponent(CODE)}`;
    answers[`GET ${join}?code=${encodeURIComponent(CODE)}`] = () =>
      ok({ ...invitation, joined: true });
    render(<JoinSheet onJoined={() => {}} />);
    await screen.findByText('Funes');
    expect(screen.queryByRole('button', { name: copy.join.take, hidden: true })).toBeNull();
  });
});
