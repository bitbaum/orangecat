/**
 * PATCH /api/v1/projects/[id] — changing the words of a project.
 *
 * What must hold: an app changes only what it names, only on a project of the
 * actor it acts as, never where money goes or whose page it is, and a refused
 * request leaves nothing half done.
 */
import { PATCH } from '@/app/api/v1/projects/[id]/route';
import { PROJECT_CONTENT_FIELDS } from '@/domain/projects/content-fields';
import { ENTITY_UPDATES } from '@/domain/entities/update-definitions';
import { auditLog } from '@/lib/api/auditLog';
import { resolveRequestAuth } from '@/lib/api/resolveRequestAuth';
import { projectSchema } from '@/lib/validation/projects';
import { createAdminClient } from '@/lib/supabase/admin';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/resolveRequestAuth', async () => ({
  ...(await vi.importActual<object>('@/lib/api/resolveRequestAuth')),
  resolveRequestAuth: vi.fn(),
}));
vi.mock('@/lib/api/standardResponse', () => ({
  apiSuccess: vi.fn((data: unknown) => ({ status: 200, data })),
  apiError: vi.fn((message: string, _code: string, status: number) => ({ status, message })),
  apiNotFound: vi.fn((message: string) => ({ status: 404, message })),
  apiValidationError: vi.fn((message: string) => ({ status: 422, message })),
  apiRateLimited: vi.fn(() => ({ status: 429 })),
  handleSupabaseError: vi.fn(() => ({ status: 500 })),
  handleApiError: vi.fn((error: unknown) => ({ status: 500, error })),
}));
vi.mock('@/lib/api/auditLog', () => ({
  auditLog: vi.fn(),
  AUDIT_ACTIONS: { ENTITY_UPDATED: 'entity.updated' },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerClient: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: vi.fn().mockResolvedValue({ success: true }),
  rateLimitIntegrationKeyWrite: vi.fn().mockResolvedValue({ success: true }),
  retryAfterSeconds: () => 1,
}));
vi.mock('@/domain/entities/status', async () => ({
  ...(await vi.importActual<object>('@/domain/entities/status')),
  // Whether a person is in an organization is checkOwnership's own test.
  ownsEntityRow: vi.fn(async (_type: string, row: { user_id: string }, userId: string) => {
    return row.user_id === userId;
  }),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const OWNER = 'owner-user';
const ACTOR = 'actor-1';
const PAGE = {
  id: ID,
  user_id: OWNER,
  actor_id: ACTOR,
  is_test: false,
  title: 'Well',
  description: 'A well in the village.',
  work_status: 'Digging.',
  website_url: 'https://well.example',
  tags: ['water'],
  status: 'active',
  bitcoin_address: null,
  goal_amount: 1000,
  currency: 'CHF',
};

function authAs(overrides: Record<string, unknown> = {}) {
  vi.mocked(resolveRequestAuth).mockResolvedValue({
    userId: OWNER,
    boundActorId: ACTOR,
    scopes: ['project.write'],
    source: 'oidc',
    integrationKeyId: null,
    isTest: false,
    ...overrides,
  } as never);
}

function pageIs(row: Record<string, unknown> | null) {
  const update = vi.fn((values: Record<string, unknown>) => ({
    eq: () => ({
      select: () => ({ single: async () => ({ data: { ...row, ...values }, error: null }) }),
    }),
  }));
  vi.mocked(createAdminClient).mockReturnValue({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update,
    }),
  } as never);
  return update;
}

const patch = (body: unknown) =>
  PATCH({ json: async () => body, headers: new Headers() } as never, {
    params: Promise.resolve({ id: ID }),
  }) as unknown as Promise<{ status: number; message?: string; data?: Record<string, unknown> }>;

beforeEach(() => {
  vi.clearAllMocks();
  authAs();
});

describe('what an app may change', () => {
  it('writes only the fields it named', async () => {
    const update = pageIs(PAGE);
    const res = await patch({
      description: 'The well gives water.',
      source_url: 'https://github.com/example/well',
    });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      description: 'The well gives water.',
      changed: true,
      changed_fields: ['description', 'source_url'],
    });
    const written = update.mock.calls[0][0];
    expect(Object.keys(written).sort()).toEqual(['description', 'source_url', 'updated_at']);
  });

  it('every field it lists reaches a column', () => {
    const writable = new Set(ENTITY_UPDATES.project.buildUpdatePayload.fields);
    expect(PROJECT_CONTENT_FIELDS.filter(field => !writable.has(field))).toEqual([]);
  });

  it('every form field is either content or left out on purpose', () => {
    const leftOut = Object.keys(projectSchema.shape).filter(
      field => !(PROJECT_CONTENT_FIELDS as string[]).includes(field)
    );
    expect(leftOut.sort()).toEqual([
      'bitcoin_address',
      'currency',
      'goal_amount',
      'lightning_address',
      'show_on_profile',
      // Accepted too, by the transition rules rather than as a field.
      'status',
    ]);
  });

  it.each([null, ''])('clears an optional field with %j', async empty => {
    const update = pageIs(PAGE);
    expect((await patch({ work_status: empty })).status).toBe(200);
    expect(update.mock.calls[0][0]).toMatchObject({ work_status: null });
  });

  it('changes text and status together', async () => {
    const update = pageIs(PAGE);
    const res = await patch({ title: 'The well', status: 'draft' });
    expect(res.data).toMatchObject({ changed_fields: ['title', 'status'], status: 'draft' });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('leaves a trace naming the fields, not their content', async () => {
    pageIs(PAGE);
    await patch({ title: 'The well' });
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'entity.updated',
        entityId: ID,
        metadata: expect.objectContaining({ fields: ['title'], source: 'oidc' }),
      })
    );
  });
});

describe('what it may not', () => {
  it.each([
    ['bitcoin_address', 'bc1qexample'],
    ['lightning_address', 'me@example.com'],
    ['goal_amount', 5],
    ['currency', 'USD'],
    ['actor_id', 'actor-2'],
    ['user_id', 'user-2'],
    ['show_on_profile', false],
    ['is_test', true],
  ])('refuses %s by name, and with it the whole request', async (field, value) => {
    const update = pageIs(PAGE);
    const res = await patch({ title: 'Changed', [field]: value });
    expect(res.status).toBe(422);
    expect(res.message).toContain(field);
    expect(update).not.toHaveBeenCalled();
  });

  it('writes no text when the status cannot move there', async () => {
    const update = pageIs(PAGE);
    expect((await patch({ title: 'Changed', status: 'nonsense' })).status).toBe(422);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    [{ title: '' }],
    [{ title: null }],
    [{ description: 'x'.repeat(2001) }],
    [{ source_url: 'javascript:alert(1)' }],
  ])('holds %j to the rules of the form', async body => {
    const update = pageIs(PAGE);
    expect((await patch(body)).status).toBe(422);
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a project of another actor, even when the same account made it', async () => {
    const update = pageIs({ ...PAGE, actor_id: 'an-organization' });
    expect((await patch({ title: 'Changed' })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('a sandbox key does not see a live project', async () => {
    authAs({ source: 'integration_key', integrationKeyId: 'k', isTest: true });
    pageIs(PAGE);
    expect((await patch({ title: 'Changed' })).status).toBe(404);
  });

  it.each([[[]], ['text'], [null]])('refuses %j as a body', async body => {
    pageIs(PAGE);
    expect((await patch(body)).status).toBe(422);
  });
});
