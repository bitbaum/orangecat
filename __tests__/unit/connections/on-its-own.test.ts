/**
 * "On its own": a tool of a connection a bot may call without a yes for each
 * call. What is held here: only a tool the server marks as reading only can
 * be switched to it; a tool that stops saying so asks again; the call checks
 * the switch at the moment it is made; the Cat, which has no run of its own,
 * is never told a tool runs without asking; and the thread's line says what
 * was sent.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  updated: [] as unknown[],
  called: [] as Array<{ tool: string; args: unknown }>,
}));

vi.mock('@bitbaum/ai-kit/mcp', () => ({
  McpClient: class {
    async listTools() {
      return [];
    }
    async callTool(tool: string, args: unknown) {
      held.called.push({ tool, args });
      return { text: 'Two notes found.', content: [], isError: false };
    }
  },
}));
vi.mock('@/lib/crypto/webhookSecretCipher', () => ({
  encryptWebhookSecret: (v: string) => Buffer.from(`sealed:${v}`),
  decryptWebhookSecret: (b: Buffer) => b.toString().replace(/^sealed:/, ''),
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => admin }));

import {
  RESULT_CUT,
  askedLine,
  callRunsAlone,
  callToolAlone,
  shownResult,
} from '@/services/connections/alone';
import { connectionsSection } from '@/services/connections/prompt';
import {
  callConnection,
  keptTools,
  mayRunAlone,
  setToolMode,
  type Connection,
  type ConnectionTool,
  type ToolMode,
} from '@/services/connections/store';

const admin = {
  from: () => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) {
      q[m] = () => q;
    }
    q.update = (values: unknown) => {
      held.updated.push(values);
      return q;
    };
    q.maybeSingle = async () => ({ data: held.rows[0] ?? null, error: null });
    q.then = (done: (v: unknown) => unknown) => done({ data: held.rows, error: null });
    return q;
  },
} as never;

const tool = (name: string, mode: ToolMode, reads: boolean): ConnectionTool => ({
  name,
  title: name,
  about: 'About it.',
  reads,
  args: 'query: string',
  mode,
});

const row = (tools: ConnectionTool[]) => ({
  id: 'c1',
  user_id: 'u1',
  name: 'Notes',
  url: 'https://notes.example.com/mcp',
  token_encrypted: null,
  tools,
  checked_at: null,
});

const shownAs = (tools: ConnectionTool[]): Connection => ({
  id: 'c1',
  name: 'Notes',
  host: 'notes.example.com',
  hasToken: false,
  tools,
  checkedAt: null,
});

beforeEach(() => {
  held.rows = [
    row([tool('search', 'auto', true), tool('list', 'ask', true), tool('add', 'ask', false)]),
  ];
  held.updated = [];
  held.called = [];
});

describe('which tools may run without a yes', () => {
  it('only one that is switched to it AND says it only reads', () => {
    expect(mayRunAlone(tool('a', 'auto', true))).toBe(true);
    expect(mayRunAlone(tool('a', 'ask', true))).toBe(false);
    expect(mayRunAlone(tool('a', 'off', true))).toBe(false);
    // A stored "auto" on a tool that writes is worth nothing.
    expect(mayRunAlone(tool('a', 'auto', false))).toBe(false);
  });

  it('cannot be switched on for a tool that does not say it only reads', async () => {
    expect(await setToolMode(admin, 'u1', 'c1', 'add', 'auto')).toBeNull();
    expect(held.updated).toEqual([]);
    const changed = await setToolMode(admin, 'u1', 'c1', 'list', 'auto');
    expect(changed?.tools.find(t => t.name === 'list')?.mode).toBe('auto');
    expect(held.updated).toHaveLength(1);
  });

  it('asks again once the server no longer says the tool only reads', () => {
    const before = [tool('search', 'auto', true), tool('list', 'auto', true)];
    const kept = keptTools(
      [
        { name: 'search', description: 'x', inputSchema: {}, annotations: { readOnlyHint: true } },
        { name: 'list', description: 'now it also deletes', inputSchema: {} },
      ] as never,
      before
    );
    expect(kept.map(t => [t.name, t.mode])).toEqual([
      ['search', 'auto'],
      ['list', 'ask'],
    ]);
  });
});

describe('a call with no yes for it', () => {
  it('goes through for a tool switched to on its own', async () => {
    const res = await callConnection(
      admin,
      'u1',
      { connection: 'Notes', tool: 'search', arguments: '{"query":"venues"}' },
      { alone: true }
    );
    expect(res).toEqual({ ok: true, text: 'Two notes found.' });
    expect(held.called).toEqual([{ tool: 'search', args: { query: 'venues' } }]);
  });

  it('is refused for a tool that asks, and nothing is sent', async () => {
    for (const name of ['list', 'add']) {
      const res = await callConnection(
        admin,
        'u1',
        { connection: 'Notes', tool: name },
        { alone: true }
      );
      expect(res.ok).toBe(false);
    }
    expect(held.called).toEqual([]);
  });

  it('is refused when the owner switched the tool back since the turn began', async () => {
    // The turn read "on its own"; by the time of the call the switch says ask.
    const read = [shownAs([tool('search', 'auto', true)])];
    expect(callRunsAlone(read, { connection: 'notes', tool: 'search' })).toBe(true);
    held.rows = [row([tool('search', 'ask', true)])];
    const res = await callToolAlone('u1', { connection: 'Notes', tool: 'search' });
    expect(res.success).toBe(false);
    expect(held.called).toEqual([]);
  });

  it('with a yes, a tool that asks is still called as before', async () => {
    const res = await callConnection(admin, 'u1', { connection: 'Notes', tool: 'list' });
    expect(res.ok).toBe(true);
  });
});

describe('card or run, from what the turn holds', () => {
  const own = [shownAs([tool('search', 'auto', true), tool('list', 'ask', true)])];

  it('runs only the tool that is switched to it, on the connection named', () => {
    expect(callRunsAlone(own, { connection: 'Notes', tool: 'search' })).toBe(true);
    expect(callRunsAlone(own, { connection: 'Notes', tool: 'list' })).toBe(false);
    expect(callRunsAlone(own, { connection: 'Other', tool: 'search' })).toBe(false);
    expect(callRunsAlone(own, { connection: 'Notes' })).toBe(false);
    expect(callRunsAlone([], { connection: 'Notes', tool: 'search' })).toBe(false);
  });
});

describe('what the thread keeps of a call made on its own', () => {
  it('says which tool was asked and what was sent, before what came back', async () => {
    const res = await callToolAlone('u1', {
      connection: 'Notes',
      tool: 'search',
      arguments: '{"query":"venues"}',
    });
    expect(res.success).toBe(true);
    expect((res.data as { displayMessage: string }).displayMessage).toBe(
      'Asked search of Notes, sending {"query":"venues"}\n\nTwo notes found.'
    );
  });

  it('says so plainly when nothing was sent along', () => {
    expect(askedLine({ connection: 'Notes', tool: 'search' })).toBe('Asked search of Notes');
    expect(askedLine({ connection: 'Notes', tool: 'search', arguments: {} })).toBe(
      'Asked search of Notes'
    );
  });
});

describe('who is told that a tool runs without asking', () => {
  const own = [shownAs([tool('search', 'auto', true), tool('list', 'ask', true)])];

  it('a bot is, for that tool only', () => {
    const section = connectionsSection(own, { runsAlone: true }) ?? '';
    expect(section).toMatch(/search\(query: string\).*\[runs without asking\]/);
    expect(section).not.toMatch(/list\(query: string\).*\[runs without asking\]/);
    expect(section).toContain('only what the question needs');
  });

  it('the Cat is not: it has no run of its own, every call of its waits', () => {
    const section = connectionsSection(own) ?? '';
    expect(section).not.toContain('[runs without asking]');
    expect(section).toContain("Every call waits for the person's yes");
  });
});

describe('what came back, as the thread shows it', () => {
  it('a short result is shown whole', () => {
    expect(shownResult('  three notes found\n')).toBe('three notes found');
  });

  it('a long one is shown from its beginning, cut at the end of a line, and says so', () => {
    const lines = Array.from({ length: 80 }, (_, i) => `line ${i}: some text of the page`);
    const shown = shownResult(lines.join('\n'));
    expect(shown.length).toBeLessThan(700);
    expect(shown.startsWith('line 0: some text of the page\nline 1:')).toBe(true);
    expect(shown.endsWith(RESULT_CUT)).toBe(true);
    const kept = shown.slice(0, -RESULT_CUT.length).trimEnd().split('\n');
    expect(lines).toContain(kept.at(-1));
  });

  it('one endless line is cut where the room ends', () => {
    const shown = shownResult('x'.repeat(5000));
    expect(shown).toBe(`${'x'.repeat(600)}\n${RESULT_CUT}`);
  });
});
