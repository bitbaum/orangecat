/**
 * The Workshop: who may speak as whom, and only in that room.
 */
const circle = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/domain/identities/service', () => ({ circleForCaller: circle.get }));
vi.mock('@/features/messaging/lib/conversation-helpers', () => ({
  createConversation: vi.fn().mockResolvedValue('w1'),
}));

import { maySpeakAs, findWorkshop } from '@/domain/identities/workshop';

const caller = { userId: 'holder', sessionMethods: ['password'] };
const member = (id: string, isHolder = false) => ({
  id,
  username: id,
  name: id,
  avatarUrl: null,
  isHolder,
});

/** An admin client whose identity_workshops table answers with `workshop`. */
function admin(workshop: string | null) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: workshop ? { conversation_id: workshop } : null, error: null }),
        }),
      }),
    }),
  } as never;
}

beforeEach(() => {
  circle.get.mockReset().mockResolvedValue({
    holderId: 'holder',
    members: [member('holder', true), member('pen-name')],
  });
});

describe('speaking as another of your names', () => {
  it('is allowed in your Workshop, as a name in your circle', async () => {
    await expect(maySpeakAs(admin('w1'), caller, 'w1', 'pen-name')).resolves.toBe(true);
  });

  it('is refused in any other conversation', async () => {
    await expect(maySpeakAs(admin('w1'), caller, 'c-with-friend', 'pen-name')).resolves.toBe(false);
  });

  it('is refused for a name that is not yours', async () => {
    await expect(maySpeakAs(admin('w1'), caller, 'w1', 'somebody-else')).resolves.toBe(false);
  });

  it('is refused to an identity whose circle is withheld (handed over, or a way in of its own)', async () => {
    circle.get.mockResolvedValue({
      holderId: 'pen-name',
      members: [member('pen-name')],
      withheld: true,
    });
    await expect(maySpeakAs(admin('w1'), caller, 'w1', 'holder')).resolves.toBe(false);
  });
});

describe('finding the Workshop', () => {
  it('a person with one name has none, and none is made', async () => {
    circle.get.mockResolvedValue({ holderId: 'holder', members: [member('holder', true)] });
    await expect(findWorkshop(admin(null), caller)).resolves.toBeNull();
  });

  it('a person with several names gets theirs, with every name that may speak', async () => {
    const found = await findWorkshop(admin('w1'), caller);
    expect(found?.conversationId).toBe('w1');
    expect(found?.members.map(m => m.id)).toEqual(['holder', 'pen-name']);
  });
});
