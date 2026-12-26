/**
 * Catbot's list holds people beside the bots (ADR-0015): a conversation with
 * a person in it is a row; one with only a bot is not, because that bot is on
 * the list already.
 */
import type { MessengerConversation } from '@bitbaum/chatkit/messenger';
import { rowsFor } from '@/components/companions/talk/TalkList';
import { targetFromParams } from '@/components/companions/talk/types';
import { toPeopleChat } from '@/components/companions/talk/usePeopleChats';
import { ROUTES } from '@/config/routes';

const at = new Date('2026-12-26T09:00:00Z');
const seat = (actorId: string, name: string, kind: 'human' | 'ai' = 'human') => ({
  actorId,
  kind,
  role: 'member',
  name,
  joinedAt: at,
  canWrite: true,
});
const conversation = (
  id: string,
  others: ReturnType<typeof seat>[],
  extra: Partial<MessengerConversation> = {}
) =>
  ({
    id,
    createdAt: at,
    participants: [seat('me', 'Me'), ...others],
    last: { body: 'See you at four', authorId: others[0]?.actorId ?? 'me', createdAt: at },
    unread: 2,
    ...extra,
  }) as unknown as MessengerConversation;

describe('people on the list', () => {
  it('a conversation with a person is a row, named after them', () => {
    const chat = toPeopleChat(conversation('c1', [seat('p1', 'Maya Keller')]), 'me');
    expect(chat).toMatchObject({
      id: 'c1',
      title: 'Maya Keller',
      preview: 'See you at four',
      unread: 2,
    });
    expect(chat?.faces).toEqual([{ name: 'Maya Keller', avatarUrl: null }]);
  });

  it('a group keeps its name, and a bot in it is not one of its faces', () => {
    const chat = toPeopleChat(
      conversation('c2', [seat('p2', 'Jonas'), seat('s1', 'Funes', 'ai')], { subject: 'Studio' }),
      'me'
    );
    expect(chat?.title).toBe('Studio');
    expect(chat?.faces.map(f => f.name)).toEqual(['Jonas']);
  });

  it('a conversation with only a bot is not a row here', () => {
    expect(toPeopleChat(conversation('c3', [seat('s1', 'Funes', 'ai')]), 'me')).toBeNull();
  });

  it('a muted conversation shows no count', () => {
    expect(
      toPeopleChat(conversation('c4', [seat('p1', 'Maya')], { muted: true }), 'me')?.unread
    ).toBe(0);
  });

  it('sits in one list with the bots, newest first under the Cat, and opens in Catbot', () => {
    const home = {
      companions: [
        {
          id: 'b1',
          title: 'Funes',
          description: null,
          avatarUrl: null,
          welcomeMessage: null,
          mine: true,
          lastAt: '2026-12-26T08:00:00.000Z',
          preview: 'Done.',
        },
      ],
      rooms: [],
      fleet: { bots: [], mapReachable: true },
    };
    const chat = toPeopleChat(conversation('c1', [seat('p1', 'Maya Keller')]), 'me')!;
    const rows = rowsFor(home, {}, [chat]);
    expect(rows.map(r => r.key)).toEqual(['cat', 'p:c1', 'c:b1']);
    expect(rows[1]!.href).toBe(ROUTES.AI_ASSISTANTS.TALK_PEOPLE('c1'));
    expect(targetFromParams(new URLSearchParams('c=c1'))).toEqual({ kind: 'people', id: 'c1' });
  });
});
