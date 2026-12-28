// @vitest-environment jsdom
/**
 * One lane for bots and their chats (owner, 2026-11-15): with the Cat open,
 * its Bots list and chatkit's chat rail stood side by side and took half the
 * screen. The Cat's chats now sit under its row, and the lane folds to faces.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TalkList } from '@/components/companions/talk/TalkList';
import { CAT_CHATS_SHOWN } from '@/components/companions/talk/CatChatList';
import { COMPANION_COPY } from '@/config/companions';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const lane = COMPANION_COPY.talk.lane;
const home = {
  companions: [
    {
      id: 'funes',
      title: 'Funes',
      description: 'keeps the books',
      avatarUrl: null,
      welcomeMessage: null,
      mine: true,
      lastAt: null,
      preview: null,
    },
  ],
  rooms: [],
  fleet: { bots: [], mapReachable: true },
} as never;

const chats = (n: number, busy: string[] = []) => ({
  conversations: Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    title: `Chat ${i}`,
    updatedAt: '2026-11-14T10:00:00Z',
  })),
  state: 'ready' as const,
  activeId: 'c1',
  busyIds: new Set(busy),
});

const base = {
  home,
  fleetPreviews: {},
  onNewCompanion: () => {},
  onNewRoom: () => {},
};

describe('the talk list as one lane', () => {
  it('draws the open Cat’s newest chats under its row, the rest one tap away', () => {
    const onOpen = vi.fn();
    const onNew = vi.fn();
    render(
      <TalkList
        {...base}
        open={{ kind: 'cat' }}
        catChats={chats(8)}
        onOpenCatChat={onOpen}
        onNewCatChat={onNew}
      />
    );
    expect(screen.getAllByRole('button', { name: /^Chat \d/ })).toHaveLength(CAT_CHATS_SHOWN);
    fireEvent.click(screen.getByRole('button', { name: /^Chat 3\b/ }));
    expect(onOpen).toHaveBeenCalledWith('c3');
    fireEvent.click(screen.getByRole('button', { name: lane.newChat }));
    expect(onNew).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: lane.showAll(8) }));
    expect(screen.getAllByRole('button', { name: /^Chat \d/ })).toHaveLength(8);
    expect(screen.getByRole('button', { name: /^Chat 1\b/ }).getAttribute('aria-current')).toBe(
      'page'
    );
  });

  it('searches the Cat’s chats too, and keeps the Cat when only a chat matches', () => {
    render(
      <TalkList
        {...base}
        open={{ kind: 'cat' }}
        catChats={chats(8)}
        onOpenCatChat={() => {}}
        onNewCatChat={() => {}}
      />
    );
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Chat 7' } });
    expect(screen.getByRole('button', { name: /^Chat 7\b/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Chat 2\b/ })).toBeNull();
    expect(screen.queryByText(/Funes/)).toBeNull();
  });

  it('shows no chats under the Cat when another bot is open', () => {
    render(<TalkList {...base} open={{ kind: 'companion', id: 'funes' }} catChats={chats(3)} />);
    expect(screen.queryByRole('button', { name: lane.newChat })).toBeNull();
  });

  it('draws an open bot’s chats under that bot, as the Cat’s are under the Cat', () => {
    const onOpenCatChat = vi.fn();
    render(
      <TalkList
        {...base}
        open={{ kind: 'companion', id: 'funes' }}
        catChats={chats(3)}
        onOpenCatChat={onOpenCatChat}
        onNewCatChat={vi.fn()}
      />
    );
    const lists = screen.getAllByRole('list', { name: lane.chats });
    expect(lists).toHaveLength(1);
    // The list sits in the bot's own row, not in the Cat's.
    expect(lists[0].closest('li')?.textContent).toContain('Funes');
    fireEvent.click(within(lists[0]).getAllByRole('button')[1]);
    expect(onOpenCatChat).toHaveBeenCalledTimes(1);
  });

  it('draws an open fleet bot’s chats under that bot too', () => {
    const withFleet = {
      ...(home as object),
      fleet: {
        mapReachable: true,
        bots: [
          {
            slug: 'diplodoctor',
            name: 'Diplodoctor',
            what: null,
            job: 'answers health questions',
            url: 'https://diplodoctor.example',
            mark: 'https://diplodoctor.example/mark.svg',
          },
        ],
      },
    } as never;
    render(
      <TalkList
        {...base}
        home={withFleet}
        open={{ kind: 'fleet', slug: 'diplodoctor' }}
        catChats={chats(2)}
        onOpenCatChat={vi.fn()}
        onNewCatChat={vi.fn()}
      />
    );
    const lists = screen.getAllByRole('list', { name: lane.chats });
    expect(lists).toHaveLength(1);
    expect(lists[0].closest('li')?.textContent).toContain('Diplodoctor');
  });

  it('folds to faces: every bot by name for a screen reader, the open one marked', () => {
    const toggle = vi.fn();
    render(
      <TalkList
        {...base}
        open={{ kind: 'companion', id: 'funes' }}
        collapsed
        onToggleCollapsed={toggle}
      />
    );
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('link', { name: 'Funes' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: lane.expand }));
    expect(toggle).toHaveBeenCalled();
  });

  it('puts the first three on top as faces with a name, the rest in rows with their last line', () => {
    const many = {
      ...(home as object),
      companions: ['Funes', 'Averroes', 'Menard', 'Zahir'].map((title, i) => ({
        id: title.toLowerCase(),
        title,
        description: `job of ${title}`,
        avatarUrl: null,
        welcomeMessage: null,
        mine: true,
        lastAt: `2026-12-2${8 - i}T10:00:00Z`,
        preview: `last line of ${title}`,
      })),
    } as never;
    render(<TalkList {...base} home={many} open={null} />);
    // The words of a row, without the letter its face draws.
    const words = (a: HTMLElement) =>
      [...a.querySelectorAll('span.truncate')].map(x => x.textContent).join(' | ');
    const [faces, rows] = screen.getAllByRole('list');
    // The Cat stays first, then whoever was spoken to last.
    expect(within(faces).getAllByRole('link').map(words)).toEqual(['Cat', 'Funes', 'Averroes']);
    expect(within(rows).getAllByRole('link').map(words)).toEqual([
      'Menard | last line of Menard',
      'Zahir | last line of Zahir',
    ]);
    // A search is one plain list: a match is never in two places.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Funes' } });
    expect(screen.getAllByRole('link', { name: /Funes/ })).toHaveLength(1);
    expect(screen.getAllByRole('list')).toHaveLength(1);
  });

  it('says what a bot is for until something was said', () => {
    render(<TalkList {...base} open={null} />);
    // Funes is one of the three faces; its job is its tooltip there.
    expect(screen.getByRole('link', { name: 'Funes' }).getAttribute('title')).toBe(
      'Funes \u00b7 keeps the books'
    );
  });

  it('closes the "+" menu on Escape and on a click elsewhere', () => {
    render(<TalkList {...base} open={null} />);
    const plus = screen.getByRole('button', { name: COMPANION_COPY.talk.newAny });
    fireEvent.click(plus);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(plus);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('offers the fold button only where the page passes one (wide screens)', () => {
    render(<TalkList {...base} open={null} />);
    expect(screen.queryByRole('button', { name: lane.collapse })).toBeNull();
  });
});
