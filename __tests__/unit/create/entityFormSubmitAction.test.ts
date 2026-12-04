/**
 * Unit tests for the generic entity form submit action — the single code
 * path every entity type's create AND edit form goes through.
 *
 * Locks in the SSOT edit convention:
 *   create → POST `config.apiEndpoint`            (+ actor_id when acting as group)
 *   edit   → PUT  `${config.apiEndpoint}/${id}`   (never reassigns actor_id)
 */

import type { CreateOwner } from '@/components/create/owner';
import { z } from 'zod';
import {
  executeEntityFormSubmit,
  newSubmitGuard,
} from '@/components/create/EntityForm/hooks/entityFormSubmitAction';
import type { EntityConfig } from '@/components/create/types';

import type { Mock } from 'vitest';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock('@/lib/analytics', () => ({
  entityEvents: { created: vi.fn() },
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock('@/config/api-routes', () => ({
  API_ROUTES: {
    ENTITY_WALLETS: '/api/entity-wallets',
    PROFILE_CLAIMS: { BASE: '/api/profile-claims' },
  },
}));

type TestData = { title: string; description?: string };

function makeConfig(overrides: Partial<EntityConfig<TestData>> = {}): EntityConfig<TestData> {
  return {
    type: 'cause',
    name: 'Cause',
    apiEndpoint: '/api/causes',
    successUrl: '/dashboard/causes/[id]',
    validationSchema: z.object({
      title: z.string().min(1),
      description: z.string().optional(),
    }),
    defaultValues: { title: '' },
    fieldGroups: [],
    ...overrides,
  } as unknown as EntityConfig<TestData>;
}

function makeParams(overrides: Record<string, unknown> = {}) {
  return {
    config: makeConfig(),
    formStateData: { title: 'My cause' } as TestData,
    mode: 'create' as const,
    entityId: undefined as string | undefined,
    user: { id: 'user-1' },
    onSuccess: undefined as ((data: TestData & { id: string }) => void) | undefined,
    onError: undefined,
    clearDraft: vi.fn(),
    setSubmitting: vi.fn(),
    setErrors: vi.fn(),
    onEntityCreated: vi.fn(),
    router: { push: vi.fn() },
    existingWalletLinkIdRef: { current: undefined as string | undefined },
    wizardMode: undefined,
    owner: undefined as CreateOwner | undefined,
    ...overrides,
  };
}

function mockFetchOk(data: Record<string, unknown>) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ success: true, data }),
    clone() {
      return this;
    },
  });
}

describe('executeEntityFormSubmit', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('create mode POSTs to config.apiEndpoint', async () => {
    global.fetch = mockFetchOk({ id: 'new-1', title: 'My cause' }) as unknown as typeof fetch;
    const params = makeParams();

    await executeEntityFormSubmit(params);

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/causes',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse((global.fetch as Mock).mock.calls[0][1].body);
    expect(body).toEqual({ title: 'My cause' });
    expect(params.clearDraft).toHaveBeenCalled();
    expect(params.onEntityCreated).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'new-1', title: 'My cause' })
    );
  });

  it('create mode merges actor_id when acting as a group', async () => {
    global.fetch = mockFetchOk({ id: 'new-1' }) as unknown as typeof fetch;
    const params = makeParams({ owner: { kind: 'group', actorId: 'actor-9' } });

    await executeEntityFormSubmit(params);

    const body = JSON.parse((global.fetch as Mock).mock.calls[0][1].body);
    expect(body.actor_id).toBe('actor-9');
  });

  it('edit mode PUTs to `${apiEndpoint}/${entityId}` and never sends actor_id', async () => {
    global.fetch = mockFetchOk({ id: 'e-42', title: 'My cause' }) as unknown as typeof fetch;
    const onSuccess = vi.fn();
    const params = makeParams({
      mode: 'edit' as const,
      entityId: 'e-42',
      owner: { kind: 'group', actorId: 'actor-9' }, // must be ignored in edit mode
      onSuccess,
    });

    await executeEntityFormSubmit(params);

    expect(global.fetch).toHaveBeenCalledWith(
      '/api/causes/e-42',
      expect.objectContaining({ method: 'PUT' })
    );
    const body = JSON.parse((global.fetch as Mock).mock.calls[0][1].body);
    expect(body.actor_id).toBeUndefined();
    // Edit must NOT clear the create-draft or fire the created analytics event
    expect(params.clearDraft).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledWith({ id: 'e-42', title: 'My cause' });
  });

  it('edit mode redirects via successUrl with tokens filled from the response', async () => {
    global.fetch = mockFetchOk({ id: 'e-42', slug: 'my-slug' }) as unknown as typeof fetch;
    const params = makeParams({
      config: makeConfig({ successUrl: '/groups/[slug]' }),
      mode: 'edit' as const,
      entityId: 'e-42',
    });

    await executeEntityFormSubmit(params);

    expect(params.router.push).toHaveBeenCalledWith('/groups/my-slug');
  });

  it('does not fetch when validation fails; surfaces field errors', async () => {
    global.fetch = vi.fn() as unknown as typeof fetch;
    const params = makeParams({ formStateData: { title: '' } as TestData });

    await executeEntityFormSubmit(params);

    expect(global.fetch).not.toHaveBeenCalled();
    expect(params.setErrors).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.any(String) })
    );
  });

  it('surfaces API errors as a general error without redirecting', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: 'You can only update your own causes' }),
      clone() {
        return this;
      },
    }) as unknown as typeof fetch;
    const params = makeParams({ mode: 'edit' as const, entityId: 'e-42' });

    await executeEntityFormSubmit(params);

    expect(params.setErrors).toHaveBeenCalledWith({
      general: 'You can only update your own causes',
    });
    expect(params.router.push).not.toHaveBeenCalled();
    expect(params.setSubmitting).toHaveBeenLastCalledWith(false);
  });

  /**
   * ADR-0005. Choosing "someone else" is TWO requests on the SAME rail: first
   * the person (a claim plus a placeholder actor — an identity that owns rows
   * and cannot receive money), then the entity itself with `actor_id` set to
   * that placeholder, so it is hers from the first row.
   *
   * The bug this guards against is the expensive one: creating the studio
   * under the CREATOR's account while telling them it was set up for their
   * friend. That is why the assertion is on which actor_id reaches the entity
   * endpoint, not merely on the claim being posted.
   */
  describe('owner = someone else', () => {
    function mockFetchSequence(responses: Array<Record<string, unknown>>) {
      const fn = vi.fn();
      for (const data of responses) {
        fn.mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ success: true, data }),
          clone() {
            return this;
          },
        });
      }
      return fn;
    }

    it('creates the person first, then the entity owned by the placeholder', async () => {
      global.fetch = mockFetchSequence([
        { id: 'claim-1', actorId: 'actor-placeholder', slug: 'maria' },
        { id: 'proj-1', title: 'Art studio' },
      ]) as unknown as typeof fetch;

      const params = makeParams({
        config: makeConfig({ type: 'project', apiEndpoint: '/api/projects' }),
        formStateData: { title: 'Art studio' },
        owner: { kind: 'someone-else', name: 'Maria' },
      });

      await executeEntityFormSubmit(params);

      const calls = (global.fetch as Mock).mock.calls;
      expect(calls).toHaveLength(2);

      // 1. the person
      expect(calls[0][0]).toBe('/api/profile-claims');
      expect(JSON.parse(calls[0][1].body)).toEqual({ name: 'Maria' });

      // 2. the entity, on the ordinary rail, owned by the placeholder
      expect(calls[1][0]).toBe('/api/projects');
      const entityBody = JSON.parse(calls[1][1].body);
      expect(entityBody.actor_id).toBe('actor-placeholder');
      expect(entityBody.title).toBe('Art studio');
    });

    it('never creates the entity if the person could not be created', async () => {
      // Otherwise the studio would exist owned by the CREATOR — exactly the
      // outcome the whole feature is meant to avoid.
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ success: false, error: { message: 'nope' } }),
        clone() {
          return this;
        },
      }) as unknown as typeof fetch;

      const params = makeParams({
        config: makeConfig({ type: 'project', apiEndpoint: '/api/projects' }),
        formStateData: { title: 'Art studio' },
        owner: { kind: 'someone-else', name: 'Maria' },
      });

      await executeEntityFormSubmit(params);

      expect((global.fetch as Mock).mock.calls).toHaveLength(1);
      expect(params.setErrors).toHaveBeenCalled();
      expect(params.onEntityCreated).not.toHaveBeenCalled();
    });

    it('refuses to submit without a name', async () => {
      global.fetch = vi.fn() as unknown as typeof fetch;
      const params = makeParams({
        config: makeConfig({ type: 'project', apiEndpoint: '/api/projects' }),
        formStateData: { title: 'Art studio' },
        owner: { kind: 'someone-else', name: '   ' },
      });

      await executeEntityFormSubmit(params);

      expect(global.fetch).not.toHaveBeenCalled();
      expect(params.setErrors).toHaveBeenCalledWith(
        // 'general' is what the form renders; '_form' was rendered nowhere, so
        // tapping Create with no name did nothing visible (audit 2026-10-07).
        expect.objectContaining({ general: expect.stringContaining('name') })
      );
    });

    it('leaves ownership alone for the ordinary case', async () => {
      // owner = me must send NO actor_id at all: the server resolves the
      // caller's own actor, and sending one would be a second source of truth.
      global.fetch = mockFetchOk({ id: 'p-1' }) as unknown as typeof fetch;
      const params = makeParams({ owner: { kind: 'me' } });

      await executeEntityFormSubmit(params);

      const body = JSON.parse((global.fetch as Mock).mock.calls[0][1].body);
      expect(body.actor_id).toBeUndefined();
    });
  });

  describe('wallet link (audit 2026-10-07)', () => {
    function fetchSequence(...responses: Array<{ ok: boolean; status: number; data?: unknown }>) {
      const fn = vi.fn();
      for (const r of responses) {
        fn.mockResolvedValueOnce({
          ok: r.ok,
          status: r.status,
          json: () => Promise.resolve({ success: r.ok, data: r.data }),
          clone() {
            return this;
          },
        });
      }
      return fn;
    }

    it('never removes the old link when the new one fails, and says so', async () => {
      const { toast } = await import('sonner');
      global.fetch = fetchSequence(
        { ok: true, status: 200, data: { id: 'e1', title: 'T' } }, // PUT entity
        { ok: false, status: 500 } // POST link fails
      );
      const params = makeParams({
        mode: 'edit',
        entityId: 'e1',
        formStateData: { title: 'T', _wallet_id: 'w-new' },
        existingWalletLinkIdRef: { current: 'link-old' },
      });
      await executeEntityFormSubmit(params);
      const calls = (global.fetch as Mock).mock.calls.map(c => `${c[1]?.method} ${c[0]}`);
      expect(calls.some(c => c.startsWith('DELETE'))).toBe(false);
      expect(toast.warning).toHaveBeenCalled();
    });

    it('adds the new link first, then retires the old one', async () => {
      global.fetch = fetchSequence(
        { ok: true, status: 200, data: { id: 'e1', title: 'T' } },
        { ok: true, status: 201 },
        { ok: true, status: 200 }
      );
      const params = makeParams({
        mode: 'edit',
        entityId: 'e1',
        formStateData: { title: 'T', _wallet_id: 'w-new' },
        existingWalletLinkIdRef: { current: 'link-old' },
      });
      await executeEntityFormSubmit(params);
      const calls = (global.fetch as Mock).mock.calls.map(c => `${c[1]?.method} ${c[0]}`);
      expect(calls.slice(1)).toEqual([
        'POST /api/entity-wallets',
        'DELETE /api/entity-wallets/link-old',
      ]);
    });
  });
});

describe('executeEntityFormSubmit: one Create, one row (live dogfood 2026-12-03)', () => {
  // Create returned 201 but the page stayed on /create with a blank form and a
  // spinner, so the person could — and did — create the event twice.
  afterEach(() => {
    vi.clearAllMocks();
  });

  const eventConfig = () =>
    makeConfig({ redirectAfterCreate: true, successUrl: '/dashboard/events/[id]' });

  it("goes to the new row's own page on 201 and keeps the button busy until it gets there", async () => {
    global.fetch = mockFetchOk({ id: 'ev-1', title: 'Meetup' }) as unknown as typeof fetch;
    const params = makeParams({ config: eventConfig(), guard: newSubmitGuard() });

    await executeEntityFormSubmit(params);

    expect(params.router.push).toHaveBeenCalledWith('/dashboard/events/ev-1');
    expect(params.onEntityCreated).not.toHaveBeenCalled();
    expect(params.setSubmitting).toHaveBeenCalledWith(true);
    expect(params.setSubmitting).not.toHaveBeenCalledWith(false);
  });

  it('drops a second submit while the first is still in flight', async () => {
    let release!: (r: unknown) => void;
    global.fetch = vi.fn().mockReturnValue(
      new Promise(resolve => {
        release = resolve;
      })
    ) as unknown as typeof fetch;
    const guard = newSubmitGuard();
    const first = executeEntityFormSubmit(makeParams({ config: eventConfig(), guard }));
    const second = executeEntityFormSubmit(makeParams({ config: eventConfig(), guard }));
    await second;
    expect(global.fetch).toHaveBeenCalledTimes(1);

    release({
      ok: true,
      json: () => Promise.resolve({ success: true, data: { id: 'ev-1' } }),
      clone() {
        return this;
      },
    });
    await first;
  });

  it('refuses to create again once the row exists and the page is leaving', async () => {
    global.fetch = mockFetchOk({ id: 'ev-1' }) as unknown as typeof fetch;
    const guard = newSubmitGuard();
    await executeEntityFormSubmit(makeParams({ config: eventConfig(), guard }));
    await executeEntityFormSubmit(makeParams({ config: eventConfig(), guard }));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('sends one Idempotency-Key per body: the same on a retry, new when the form changes', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({}),
        clone() {
          return this;
        },
      })
      .mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success: true, data: { id: 'ev-1' } }),
        clone() {
          return this;
        },
      }) as unknown as typeof fetch;
    const guard = newSubmitGuard();
    const keyOf = (n: number) =>
      ((global.fetch as Mock).mock.calls[n][1].headers as Record<string, string>)[
        'Idempotency-Key'
      ];

    await executeEntityFormSubmit(makeParams({ guard })); // fails
    await executeEntityFormSubmit(makeParams({ guard })); // retry, same body
    expect(keyOf(0)).toBeTruthy();
    expect(keyOf(1)).toBe(keyOf(0));

    const other = newSubmitGuard();
    other.key = guard.key;
    await executeEntityFormSubmit(makeParams({ guard: other, formStateData: { title: 'Edited' } }));
    expect(keyOf(2)).not.toBe(keyOf(0));
  });

  it('does not send an Idempotency-Key on edit (PUT is already idempotent)', async () => {
    global.fetch = mockFetchOk({ id: 'x' }) as unknown as typeof fetch;
    await executeEntityFormSubmit(
      makeParams({ mode: 'edit', entityId: 'x', guard: newSubmitGuard() })
    );
    expect((global.fetch as Mock).mock.calls[0][1].headers['Idempotency-Key']).toBeUndefined();
  });

  it('bounds the wallet link request so a hung side request cannot freeze the form', async () => {
    const calls: Array<[string, RequestInit]> = [];
    global.fetch = vi.fn((url: string, init: RequestInit) => {
      calls.push([url, init]);
      return Promise.resolve({
        ok: true,
        status: 201,
        json: () => Promise.resolve({ success: true, data: { id: 'ev-1' } }),
        clone() {
          return this;
        },
      });
    }) as unknown as typeof fetch;
    await executeEntityFormSubmit(
      makeParams({
        config: eventConfig(),
        formStateData: { title: 'x', _wallet_id: 'w1' },
        guard: newSubmitGuard(),
      })
    );
    const walletCall = calls.find(([url]) => url === '/api/entity-wallets');
    expect(walletCall?.[1].signal).toBeInstanceOf(AbortSignal);
  });
});
