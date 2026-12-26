/** The Cat and group funding: a promise is never called a payment, and never converted. */

const service = vi.hoisted(() => ({
  lookTogether: vi.fn(),
  startTogether: vi.fn(),
  joinTogether: vi.fn(),
  leaveTogether: vi.fn(),
}));
vi.mock('@/domain/together/service', () => service);
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));
vi.mock('@/services/planner/zone', () => ({ handZone: async () => 'Europe/Zurich' }));

import { CAT_ACTIONS } from '@/config/cat-actions';
import { togetherHandlers } from '@/services/cat/handlers/together';

const view = { promised: 40, target: 100, currency: 'CHF' };
const run = (id: string, params: Record<string, unknown> = {}) =>
  togetherHandlers[id]({} as never, 'me', 'actor', { project_id: 'pr1', ...params });

beforeEach(() => {
  vi.clearAllMocks();
  service.lookTogether.mockResolvedValue({ ok: true, data: { view, currency: 'CHF' } });
  service.startTogether.mockResolvedValue({ ok: true, data: { id: 'r1' } });
  service.joinTogether.mockResolvedValue({ ok: true, data: { reached: false } });
});

describe('group funding through the Cat', () => {
  it('asks before anything that changes something', () => {
    for (const id of ['start_together', 'join_together', 'leave_together']) {
      expect(CAT_ACTIONS[id].requiresConfirmation, id).toBe(true);
    }
  });

  it('closes at the end of the day where the person is', async () => {
    const r = await run('start_together', {
      amount: 2000,
      currency: 'chf',
      closes_on: '2027-03-15',
    });
    expect(r.success).toBe(true);
    expect(service.startTogether.mock.calls[0][1]).toMatchObject({
      target: 2000,
      closesAt: '2027-03-15T22:59:59.000Z',
    });
  });

  it.each([
    ['a missing day', { amount: 5, currency: 'CHF', closes_on: 'soon' }],
    ['no amount', { currency: 'CHF', closes_on: '2027-03-15' }],
    ['another currency', { amount: 5, currency: 'EUR', closes_on: '2027-03-15' }],
  ])('starts nothing with %s', async (_what, params) => {
    expect((await run('start_together', params)).success).toBe(false);
    expect(service.startTogether).not.toHaveBeenCalled();
  });

  it('never converts a promise from another currency', async () => {
    const r = await run('join_together', { amount: 50, currency: 'BTC' });
    expect(r.error).toContain('CHF');
    expect(service.joinTogether).not.toHaveBeenCalled();
  });

  it('says promised, not paid', async () => {
    const r = await run('join_together', { amount: 50, currency: 'CHF' });
    expect((r.data as { displayMessage: string }).displayMessage).toMatch(/promised.*pay nothing/);
  });

  it('passes on why it was refused', async () => {
    service.joinTogether.mockResolvedValue({ ok: false, status: 403, message: 'Your own.' });
    expect(await run('join_together', { amount: 50, currency: 'CHF' })).toEqual({
      success: false,
      error: 'Your own.',
    });
  });

  it('joins nothing when no round is open', async () => {
    service.lookTogether.mockResolvedValue({ ok: true, data: { view: null, currency: 'CHF' } });
    expect((await run('join_together', { amount: 5, currency: 'CHF' })).success).toBe(false);
  });
});
