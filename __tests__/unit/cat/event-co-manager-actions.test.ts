/**
 * Cat: create_profile_for_person, add_event_co_manager, remove_event_co_manager.
 * The handlers, the registry and the prompt must agree (F4): the model is told
 * about them with a worked "my friend JD" example, and a claim link is handed
 * to the USER to send; nothing is sent.
 */
import { vi } from 'vitest';

const createProfileClaim = vi.fn();
const addEventCoManager = vi.fn();
const removeEventCoManager = vi.fn();
const isEventOrganizer = vi.fn();

vi.mock('@/domain/profileClaims/service', () => ({
  createProfileClaim: (...a: unknown[]) => createProfileClaim(...a),
  declineProfileClaim: vi.fn(),
}));
vi.mock('@/domain/events/co-managers', () => ({
  addEventCoManager: (...a: unknown[]) => addEventCoManager(...a),
  removeEventCoManager: (...a: unknown[]) => removeEventCoManager(...a),
}));
vi.mock('@/domain/events/managers', () => ({
  isEventOrganizer: (...a: unknown[]) => isEventOrganizer(...a),
}));
vi.mock('@/services/loki/handoff', () => ({ createLokiHandoff: vi.fn() }));

import { forSomeoneHandlers } from '@/services/cat/handlers/for-someone';
import { eventCoManagerHandlers } from '@/services/cat/handlers/event-co-managers';
import { ACTION_HANDLERS } from '@/services/cat/handlers';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { buildCatSystemPrompt, BASE_SYSTEM_PROMPT_FOR_TEST } from '@/services/cat/system-prompt';
import { generateActionDescription } from '@/services/cat/action-descriptions';
import { playbookSections } from '@/config/cat-playbooks';

function supabaseWithEvents(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'ilike']) {
    chain[m] = vi.fn().mockReturnValue(chain);
  }
  chain.limit = vi.fn().mockResolvedValue({ data: rows, error: null });
  return { from: vi.fn(() => chain) } as never;
}

const IDS = ['create_profile_for_person', 'add_event_co_manager', 'remove_event_co_manager'];

beforeEach(() => {
  vi.clearAllMocks();
  isEventOrganizer.mockResolvedValue(true);
});

describe('create_profile_for_person', () => {
  it('makes a profile only, returns the claim link, and says nothing was sent', async () => {
    createProfileClaim.mockResolvedValue({
      ok: true,
      data: { id: 'c1', token: 'tok-1', actorId: 'actor-1', slug: 'jd' },
    });
    const result = await forSomeoneHandlers.create_profile_for_person({} as never, 'user-1', 'ua', {
      person_name: 'JD',
    });
    expect(result.success).toBe(true);
    const data = result.data as Record<string, string>;
    expect(data.claimUrl).toContain('/claim/tok-1');
    expect(data.displayMessage).toMatch(/send .* the link yourself/i);
    expect(createProfileClaim).toHaveBeenCalledWith(
      expect.objectContaining({ createdBy: 'user-1' })
    );
  });

  it('needs a name', async () => {
    const result = await forSomeoneHandlers.create_profile_for_person({} as never, 'u', 'a', {});
    expect(result.success).toBe(false);
  });
});

describe('add_event_co_manager / remove_event_co_manager', () => {
  const event = { id: 'ev1', title: 'Winter Night', user_id: 'user-1', actor_id: 'a' };

  it('adds a name with no account and hands the claim link to the user', async () => {
    addEventCoManager.mockResolvedValue({
      ok: true,
      manager: { id: 'm1', name: 'JD', claimPath: '/claim/tok-9' },
    });
    const result = await eventCoManagerHandlers.add_event_co_manager(
      supabaseWithEvents([event]),
      'user-1',
      'ua',
      { event_title: 'Winter Night', person_name: 'JD' }
    );
    expect(result.success).toBe(true);
    expect((result.data as Record<string, string>).claimUrl).toContain('/claim/tok-9');
    expect((result.data as Record<string, string>).displayMessage).toMatch(/yourself/);
    expect(addEventCoManager).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'ev1', personName: 'JD', addedBy: 'user-1' })
    );
  });

  it('adds by username without a claim link', async () => {
    addEventCoManager.mockResolvedValue({
      ok: true,
      manager: { id: 'm2', name: 'Maria', claimPath: null },
    });
    const result = await eventCoManagerHandlers.add_event_co_manager(
      supabaseWithEvents([event]),
      'user-1',
      'ua',
      { event_id: 'ev1', username: '@maria' }
    );
    expect((result.data as Record<string, unknown>).claimUrl).toBeNull();
  });

  it('refuses when the caller is not the organizer', async () => {
    isEventOrganizer.mockResolvedValue(false);
    const result = await eventCoManagerHandlers.add_event_co_manager(
      supabaseWithEvents([event]),
      'user-2',
      'ub',
      { event_id: 'ev1', username: 'maria' }
    );
    expect(result).toEqual({
      success: false,
      error: 'Only the organizer can change the co-managers',
    });
    expect(addEventCoManager).not.toHaveBeenCalled();
  });

  it('refuses an ambiguous title and an unknown event', async () => {
    const two = await eventCoManagerHandlers.add_event_co_manager(
      supabaseWithEvents([event, { ...event, id: 'ev2' }]),
      'user-1',
      'ua',
      { event_title: 'Night', username: 'maria' }
    );
    expect(two.success).toBe(false);
    const none = await eventCoManagerHandlers.remove_event_co_manager(
      supabaseWithEvents([]),
      'user-1',
      'ua',
      { event_title: 'Nothing', who: 'JD' }
    );
    expect(none.success).toBe(false);
  });

  it('removes a co-manager', async () => {
    removeEventCoManager.mockResolvedValue({ ok: true, removed: { name: 'JD' } });
    const result = await eventCoManagerHandlers.remove_event_co_manager(
      supabaseWithEvents([event]),
      'user-1',
      'ua',
      { event_id: 'ev1', who: 'JD' }
    );
    expect(result.success).toBe(true);
    expect(removeEventCoManager).toHaveBeenCalledWith({ eventId: 'ev1', who: 'JD' });
  });
});

describe('the registry and the prompt carry them (F4)', () => {
  it.each(IDS)('%s is enabled, confirmed, executable and described', id => {
    expect(CAT_ACTIONS[id].enabled).toBe(true);
    expect(CAT_ACTIONS[id].requiresConfirmation).toBe(true);
    expect(typeof ACTION_HANDLERS[id]).toBe('function');
    expect(
      generateActionDescription(CAT_ACTIONS[id], {
        person_name: 'JD',
        who: 'JD',
        username: 'maria',
      })
    ).not.toBe('');
  });

  it('the system prompt names all three, with the "friend JD" example', () => {
    const prompt = buildCatSystemPrompt({});
    for (const id of IDS) {
      expect(prompt).toContain(id);
    }
    expect(BASE_SYSTEM_PROMPT_FOR_TEST).toMatch(
      /make a profile for my friend JD, he will claim it later/i
    );
    expect(BASE_SYSTEM_PROMPT_FOR_TEST).toMatch(/send the link themselves/i);
  });

  it('the event playbook offers a co-manager step, conditional', () => {
    expect(playbookSections()).toContain('add_event_co_manager');
  });
});
