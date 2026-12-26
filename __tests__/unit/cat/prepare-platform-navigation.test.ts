import { getMessagesForContext } from '@/services/cat/conversation-history';
import { prepareCatChat } from '@/services/cat/chat-prepare';
import { buildPlatformNavigationContext } from '@/services/cat/platform-navigation';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { buildFullContextString, fetchFullContextForCat } from '@/services/ai/document-context';
import { CONNECTIONS_HEADING } from '@/services/connections/prompt';
import { listConnections } from '@/services/connections/store';
vi.mock('@/services/ai/document-context', () => ({
  fetchFullContextForCat: vi.fn(async () => ({ profile: { username: 'review-guest' } })),
  buildFullContextString: vi.fn(() => 'PROFILE: review-guest. No saved projects or documents.'),
}));
vi.mock('@/services/cat/memory', () => ({ recallMemories: vi.fn(async () => []) }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn(() => ({})) }));
vi.mock('@/services/connections/store', () => ({ listConnections: vi.fn(async () => []) }));
vi.mock('@/services/cat/custom-instructions', () => ({
  getCustomInstructions: vi.fn(async () => null),
}));
vi.mock('@/services/cat/proactivity', () => ({ proactivityEnabled: vi.fn(async () => false) }));
vi.mock('@/services/cat/conversation-history', () => ({
  resolveConversationIdOrDefault: vi.fn(async () => 'conversation'),
  getMessagesForContext: vi.fn(async () => []),
  isEphemeralConversation: vi.fn(async () => false),
}));
it('keeps verified navigation after grounding rules and admits it as evidence for a new account', async () => {
  const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', {
    message: 'I want to write an article. Where is the article editor?',
    actionsVia: 'tools',
    tokenBudget: 6826,
  });
  const capability = buildPlatformNavigationContext();
  expect(result.budget.fits).toBe(true);
  expect(result.systemPrompt).toContain(capability);
  expect(result.systemPrompt.indexOf(capability)).toBeGreaterThan(
    result.systemPrompt.indexOf('Grounding rules')
  );
  expect(result.grounding.evidence[0]).toBe(capability);
  expect(result.systemPrompt).toContain('not these verified navigation destinations');
});

it('keeps navigation available when personal context is empty', async () => {
  vi.mocked(buildFullContextString).mockReturnValueOnce('');
  const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', {
    message: 'I wanna see and use investor room',
  });
  expect(result.systemPrompt).toContain(buildPlatformNavigationContext());
  expect(result.grounding.evidence).toContain(buildPlatformNavigationContext());
});

it('carries a real project room into both the model prompt and grounding evidence', async () => {
  const entities = [{ id: 'venture-one', type: 'project', title: 'Venture', status: 'draft' }];
  vi.mocked(fetchFullContextForCat).mockResolvedValueOnce({ entities } as Awaited<
    ReturnType<typeof fetchFullContextForCat>
  >);
  const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', {
    message: 'I wanna see and use investor room',
  });
  expect(result.systemPrompt).toContain('/projects/venture-one/room');
  expect(result.grounding.evidence[0]).toContain('/projects/venture-one/room');
});

it('tells a person who saved no zone the day of the clock their entries are written in', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-24T23:30:00Z') });
  try {
    const day = async (timeZone?: string) =>
      (
        await prepareCatChat({} as AnySupabaseClient, 'review-guest', {
          message: 'Hello',
          timeZone,
        })
      ).systemPrompt.match(/The coming days: (\S+ \S+),/)?.[1];
    // Already the 25th in Zurich; in UTC and New York it is still the 24th.
    expect(await day()).toBe('Sat 2026-12-26');
    expect(await day('America/New_York')).toBe('Fri 2026-12-25');
  } finally {
    vi.useRealTimers();
  }
});

it('skips durable learning when history/privacy preparation fails', async () => {
  vi.mocked(getMessagesForContext).mockRejectedValueOnce(new Error('unavailable'));
  const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', {
    message: 'Hello',
  });
  expect(result.ephemeral).toBe(true);
});

describe('the servers a person connected themselves', () => {
  const connection = {
    id: 'c1',
    name: 'Notes',
    host: 'notes.example.com',
    tools: [
      {
        name: 'search',
        title: 'Search',
        about: 'Find a note',
        reads: true,
        args: 'q: string',
        mode: 'ask',
      },
      { name: 'wipe', title: 'Wipe', about: 'Delete all', reads: false, args: '', mode: 'off' },
    ],
  };

  it('are told to the Cat with the tools left on, as they are to a bot', async () => {
    vi.mocked(listConnections).mockResolvedValueOnce([connection] as never);
    const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', {
      message: 'Look that up in my notes',
    });
    expect(result.systemPrompt).toContain(CONNECTIONS_HEADING);
    expect(result.systemPrompt).toContain('"Notes" (notes.example.com)');
    expect(result.systemPrompt).toContain('search(q: string)');
    // A tool the person switched off is not offered.
    expect(result.systemPrompt).not.toContain('wipe(');
  });

  it('add nothing to the prompt of a person who connected none', async () => {
    const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', { message: 'Hi' });
    expect(result.systemPrompt).not.toContain(CONNECTIONS_HEADING);
  });

  it('never cost a turn when the list cannot be read', async () => {
    vi.mocked(listConnections).mockRejectedValueOnce(new Error('down'));
    const result = await prepareCatChat({} as AnySupabaseClient, 'review-guest', { message: 'Hi' });
    expect(result.systemPrompt).not.toContain(CONNECTIONS_HEADING);
    expect(result.systemPrompt.length).toBeGreaterThan(1000);
  });
});
