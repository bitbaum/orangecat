import { beforeEach, describe, expect, it, vi } from 'vitest';

const beforeModelMock = vi.fn();
vi.mock('@/services/turn/in-code', () => ({
  beforeModel: (...a: unknown[]) => beforeModelMock(...a),
}));
const catWritesToMock = vi.fn();
vi.mock('@/services/cat/cat-dm', () => ({
  catWritesTo: (...a: unknown[]) => catWritesToMock(...a),
}));
const notifyMock = vi.fn();
vi.mock('@/services/loki/notify-owner', () => ({
  notifyOwnerViaLoki: (...a: unknown[]) => notifyMock(...a),
}));
const readOwnKeyMock = vi.fn();
vi.mock('@/services/ai/own-key', () => ({
  readOwnKey: (...a: unknown[]) => readOwnKeyMock(...a),
}));
vi.mock('@/services/ai/api-key-service', () => ({ createApiKeyService: () => ({}) }));
vi.mock('@/services/loki/shared-keys', () => ({ sharedLokiOwnKeys: async () => [] }));
const generateReplyMock = vi.fn();
vi.mock('@/services/ai/sendMessage-internals', () => ({
  generateReply: (...a: unknown[]) => generateReplyMock(...a),
}));
vi.mock('@/services/mentions/cat-account', () => ({
  ensureCatAccount: async () => ({ id: 'cat' }),
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { runDueCatRoutines } from '@/services/cat/routine-runner';
import type { CatRoutineRow } from '@/services/cat/routines';

const row = (over: Partial<CatRoutineRow> = {}): CatRoutineRow => ({
  id: 'r1',
  user_id: 'u1',
  instruction: 'Send me the weather in Zurich',
  time_local: '08:00',
  zone: 'Europe/Zurich',
  days: [1, 2, 3, 4, 5, 6, 7],
  enabled: true,
  next_run_at: '2026-11-16T07:00:00.000Z',
  last_run_at: null,
  ...over,
});

function adminWith(rows: CatRoutineRow[]) {
  const updates: Array<Record<string, unknown>> = [];
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'lte', 'order', 'limit']) {
    q[m] = () => q;
  }
  q.update = (v: Record<string, unknown>) => (updates.push(v), q);
  q.then = (res: (v: unknown) => void) => res({ data: rows, error: null });
  return { client: { from: () => q } as never, updates };
}

const NOW = new Date('2026-11-16T07:05:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  catWritesToMock.mockResolvedValue('sent');
});

describe('the Cat keeps its routines', () => {
  it('answers in code and writes it to the person’s Messages, once per day', async () => {
    beforeModelMock.mockResolvedValue({ fallback: 'Weather in Zurich: 6°C, overcast.' });
    const { client, updates } = adminWith([row()]);
    const result = await runDueCatRoutines(client, 50, NOW);
    expect(result).toMatchObject({ due: 1, ran: 1, errors: 0 });
    const [admin, userId, content, key, kind] = catWritesToMock.mock.calls[0];
    expect(admin).toBe(client);
    expect(userId).toBe('u1');
    expect(content).toContain('Weather in Zurich: 6°C, overcast.');
    expect(content).toContain('every day at 08:00 (Europe/Zurich)');
    expect(key).toBe('cat-routine:r1:2026-11-16');
    expect(kind).toBe('cat_routine');
    // Moved to tomorrow before it was carried out, and marked as run.
    expect(updates[0]).toMatchObject({
      next_run_at: '2026-11-17T07:00:00.000Z',
      last_run_at: NOW.toISOString(),
    });
    expect(notifyMock).toHaveBeenCalledWith('u1', expect.objectContaining({ key }));
    // The routine is read, never set up again, mailed or written to the calendar.
    const input = beforeModelMock.mock.calls[0][1];
    expect(input).toMatchObject({ email: false, writeCalendar: false, zone: 'Europe/Zurich' });
    expect(input.allowed('routine_add')).toBe(false);
    expect(generateReplyMock).not.toHaveBeenCalled();
  });

  it('does not run twice on one day', async () => {
    const { client } = adminWith([row({ last_run_at: '2026-11-16T07:00:10.000Z' })]);
    const result = await runDueCatRoutines(client, 50, NOW);
    expect(result).toMatchObject({ ran: 0, skipped: 1 });
    expect(catWritesToMock).not.toHaveBeenCalled();
  });

  it('asks a model only on the person’s own key', async () => {
    beforeModelMock.mockResolvedValue(null);
    readOwnKeyMock.mockResolvedValue({ hasByok: false, userKey: null, directKey: null });
    const { client } = adminWith([row({ instruction: 'Write me a haiku' })]);
    await runDueCatRoutines(client, 50, NOW);
    expect(generateReplyMock).not.toHaveBeenCalled();
    expect(catWritesToMock.mock.calls[0][2]).toContain('/settings/ai');

    vi.clearAllMocks();
    catWritesToMock.mockResolvedValue('sent');
    readOwnKeyMock.mockResolvedValue({ hasByok: true, userKey: 'k', directKey: null });
    generateReplyMock.mockResolvedValue({ response: { content: 'Frost on the lake.' } });
    await runDueCatRoutines(client, 50, NOW);
    expect(generateReplyMock).toHaveBeenCalledWith(
      expect.objectContaining({ hasByok: true, userKey: 'k', content: 'Write me a haiku' })
    );
    expect(catWritesToMock.mock.calls[0][2]).toContain('Frost on the lake.');
  });

  it('counts a failed delivery as an error', async () => {
    beforeModelMock.mockResolvedValue({ fallback: 'x' });
    catWritesToMock.mockResolvedValue('failed');
    const { client } = adminWith([row()]);
    expect(await runDueCatRoutines(client, 50, NOW)).toMatchObject({ ran: 0, errors: 1 });
    expect(notifyMock).not.toHaveBeenCalled();
  });
});
