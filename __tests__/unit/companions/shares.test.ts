/**
 * A private bot shared by an invite link. What is held here: only the owner
 * makes, sees or replaces the link; a wrong, replaced or stopped link reads
 * as nothing; taking it puts exactly one row in place, with the owner beside
 * it; a person can leave, the owner can remove, and nobody else can do either.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/crypto/webhookSecretCipher', () => ({
  encryptWebhookSecret: (v: string) => Buffer.from(`sealed:${v}`),
  decryptWebhookSecret: (b: Buffer) => b.toString().replace(/^sealed:/, ''),
}));

import { decideConversationAccess } from '@/services/companions/access';
import {
  SHARE_LIMIT,
  changeLink,
  endShare,
  inviteCode,
  isSharedWith,
  readInvitation,
  readInviteCode,
  sharedWith,
  sharingOf,
  takeInvitation,
} from '@/services/companions/shares';

type Row = Record<string, unknown>;
const BOT = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';
const OTHER_BOT = '11111111-2222-4333-8444-555555555555';
const OWNER = 'owner-id';
const ANA = 'ana-id';
const BEN = 'ben-id';

let tables: Record<string, Row[]>;

/** Just enough of the database client: rows in memory, filtered by `eq` and `in`. */
function db() {
  return {
    from(table: string) {
      const rows = () => (tables[table] ??= []);
      const filters: Array<(r: Row) => boolean> = [];
      let action: 'select' | 'update' | 'delete' = 'select';
      let values: Row = {};
      const found = () => rows().filter(r => filters.every(f => f(r)));
      const run = () => {
        const hit = found();
        if (action === 'update') {
          hit.forEach(r => Object.assign(r, values));
        }
        if (action === 'delete') {
          tables[table] = rows().filter(r => !hit.includes(r));
        }
        return { data: hit, count: hit.length, error: null };
      };
      const q = {
        select: () => q,
        order: () => q,
        eq: (k: string, v: unknown) => (filters.push(r => r[k] === v), q),
        in: (k: string, v: unknown[]) => (filters.push(r => v.includes(r[k])), q),
        update: (v: Row) => ((action = 'update'), (values = v), q),
        delete: () => ((action = 'delete'), q),
        upsert: async (v: Row, how: { onConflict: string }) => {
          const keys = how.onConflict.split(',');
          const old = rows().find(r => keys.every(k => r[k] === v[k]));
          if (old) {
            Object.assign(old, v);
          } else {
            rows().push({ ...v });
          }
          return { error: null };
        },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (done: (v: unknown) => unknown) => done(run()),
      };
      return q;
    },
  } as never;
}

beforeEach(() => {
  tables = {
    ai_assistants: [
      {
        id: BOT,
        user_id: OWNER,
        title: 'Funes',
        description: 'keeps the books',
        avatar_url: null,
      },
      { id: OTHER_BOT, user_id: ANA, title: 'Tlön', description: null, avatar_url: null },
    ],
    public_profiles: [
      { id: OWNER, username: 'cato', name: 'Cato', avatar_url: null },
      { id: ANA, username: 'ana', name: null, avatar_url: null },
      { id: BEN, username: 'ben', name: 'Ben', avatar_url: null },
    ],
    bot_share_links: [],
    bot_shares: [],
  };
});

const linked = async () => (await changeLink(db(), OWNER, BOT, 'make'))!.code!;

describe('the invite code', () => {
  it('carries the bot and the token, and nothing else passes', () => {
    const code = inviteCode(BOT, 'abcdefghijklmnopqrstuvwxyz012345');
    expect(readInviteCode(code)).toEqual({
      assistantId: BOT,
      token: 'abcdefghijklmnopqrstuvwxyz012345',
    });
    for (const bad of ['', BOT, `${BOT}.`, `${BOT}.short`, `not-a-bot.${'a'.repeat(32)}`]) {
      expect(readInviteCode(bad)).toBeNull();
    }
  });
});

describe("a bot's invite link", () => {
  it('is nobody else’s to see, make, replace or stop', async () => {
    await linked();
    expect(await sharingOf(db(), ANA, BOT)).toBeNull();
    for (const change of ['make', 'renew', 'stop'] as const) {
      expect(await changeLink(db(), ANA, BOT, change)).toBeNull();
    }
    expect(tables.bot_share_links).toHaveLength(1);
    expect(tables.bot_share_links[0].accepting).toBe(true);
  });

  it('starts with none, is made once, and is the same link when asked for again', async () => {
    expect(await sharingOf(db(), OWNER, BOT)).toEqual({ code: null, accepting: false, people: [] });
    const first = await linked();
    expect(first.startsWith(`${BOT}.`)).toBe(true);
    expect(await linked()).toBe(first);
    // Kept sealed, not as it is sent.
    expect(String(tables.bot_share_links[0].token_encrypted)).not.toContain(first.split('.')[1]);
  });

  it('a new link ends the old one and keeps the people', async () => {
    const old = await linked();
    await takeInvitation(db(), ANA, old);
    const next = (await changeLink(db(), OWNER, BOT, 'renew'))!;
    expect(next.code).not.toBe(old);
    expect(next.people.map(p => p.id)).toEqual([ANA]);
    expect(await readInvitation(db(), BEN, old)).toBeNull();
    expect(await readInvitation(db(), BEN, next.code!)).toMatchObject({ id: BOT });
  });

  it('stopped, it takes nobody new, and can be opened again as the same link', async () => {
    const code = await linked();
    expect((await changeLink(db(), OWNER, BOT, 'stop'))!.accepting).toBe(false);
    expect(await takeInvitation(db(), ANA, code)).toEqual({ ok: false, reason: 'gone' });
    expect((await changeLink(db(), OWNER, BOT, 'make'))!.code).toBe(code);
    expect(await takeInvitation(db(), ANA, code)).toEqual({ ok: true, id: BOT });
  });
});

describe('opening an invite link', () => {
  it('says which bot and whose, before anything is added', async () => {
    const code = await linked();
    expect(await readInvitation(db(), ANA, code)).toEqual({
      id: BOT,
      title: 'Funes',
      description: 'keeps the books',
      avatarUrl: null,
      owner: 'Cato',
      mine: false,
      joined: false,
    });
    expect(tables.bot_shares).toHaveLength(0);
  });

  it('reads a wrong token, another bot’s token and a bot without a link the same: nothing', async () => {
    const code = await linked();
    const token = code.split('.')[1];
    expect(await readInvitation(db(), ANA, inviteCode(BOT, 'x'.repeat(32)))).toBeNull();
    expect(await readInvitation(db(), BEN, inviteCode(OTHER_BOT, token))).toBeNull();
    expect(await takeInvitation(db(), BEN, inviteCode(OTHER_BOT, token))).toEqual({
      ok: false,
      reason: 'gone',
    });
    expect(tables.bot_shares).toHaveLength(0);
  });

  it('taking it adds one row with the owner beside it, and taking it again adds none', async () => {
    const code = await linked();
    expect(await takeInvitation(db(), ANA, code)).toEqual({ ok: true, id: BOT });
    expect(await takeInvitation(db(), ANA, code)).toEqual({ ok: true, id: BOT });
    expect(tables.bot_shares).toEqual([{ assistant_id: BOT, user_id: ANA, owner_id: OWNER }]);
    expect(await readInvitation(db(), ANA, code)).toMatchObject({ joined: true });
  });

  it('the owner opening their own link gets their bot, not a share with themselves', async () => {
    const code = await linked();
    expect(await readInvitation(db(), OWNER, code)).toMatchObject({ mine: true });
    expect(await takeInvitation(db(), OWNER, code)).toEqual({ ok: true, id: BOT });
    expect(tables.bot_shares).toHaveLength(0);
  });

  it('stops at the most people a bot is shared with', async () => {
    const code = await linked();
    tables.bot_shares = Array.from({ length: SHARE_LIMIT }, (_, i) => ({
      assistant_id: BOT,
      user_id: `p${i}`,
      owner_id: OWNER,
    }));
    expect(await takeInvitation(db(), ANA, code)).toEqual({ ok: false, reason: 'full' });
    expect(tables.bot_shares).toHaveLength(SHARE_LIMIT);
  });
});

describe('who has a bot', () => {
  beforeEach(async () => {
    const code = await linked();
    await takeInvitation(db(), ANA, code);
    await takeInvitation(db(), BEN, code);
  });

  it('the owner sees them by their public names', async () => {
    expect((await sharingOf(db(), OWNER, BOT))!.people).toEqual([
      { id: ANA, username: 'ana', name: null, avatarUrl: null },
      { id: BEN, username: 'ben', name: 'Ben', avatarUrl: null },
    ]);
  });

  it('a person leaves, the owner removes, and nobody removes somebody else', async () => {
    expect(await endShare(db(), ANA, BOT, BEN)).toBe(false);
    expect(tables.bot_shares).toHaveLength(2);
    expect(await endShare(db(), ANA, BOT, ANA)).toBe(true);
    expect(await endShare(db(), OWNER, BOT, BEN)).toBe(true);
    expect(tables.bot_shares).toHaveLength(0);
  });

  it('is what the list and the door ask', async () => {
    expect(await sharedWith(db(), ANA)).toEqual([BOT]);
    expect(await isSharedWith(db(), BOT, ANA)).toBe(true);
    expect(await isSharedWith(db(), OTHER_BOT, ANA)).toBe(false);
    expect(await isSharedWith(db(), BOT, 'stranger')).toBe(false);
  });
});

describe('the door, for a shared bot', () => {
  const bot = { user_id: OWNER, is_public: false };

  it('lets a person it is shared with talk to a private bot, never as its owner', () => {
    for (const status of ['draft', 'active', 'paused']) {
      expect(decideConversationAccess({ ...bot, status }, ANA, true)).toEqual({
        allowed: true,
        asOwner: false,
      });
    }
  });

  it('keeps an archived bot closed, and a stranger out as before', () => {
    expect(decideConversationAccess({ ...bot, status: 'archived' }, ANA, true)).toEqual({
      allowed: false,
      reason: 'not_found',
    });
    expect(decideConversationAccess({ ...bot, status: 'active' }, ANA)).toEqual({
      allowed: false,
      reason: 'not_found',
    });
  });
});
