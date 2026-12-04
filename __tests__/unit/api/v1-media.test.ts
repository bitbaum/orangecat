/**
 * POST /api/v1/media — one picture in, a public URL out.
 * Scope, size and type limits, and the happy path. The type is read from the
 * bytes, so a renamed file or an SVG with an image header does not get in.
 */
import { POST } from '@/app/api/v1/media/route';
import { resolveRequestAuth } from '@/lib/api/resolveRequestAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import { API_IMAGE_MAX_BYTES, sniffImageType } from '@/services/images/api-upload';
import type { MockedFunction } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api/resolveRequestAuth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/resolveRequestAuth')>(
    '@/lib/api/resolveRequestAuth'
  );
  return { ...actual, resolveRequestAuth: vi.fn() };
});
vi.mock('@/lib/api/standardResponse', () => ({
  apiSuccess: vi.fn((data: unknown, o?: { status?: number }) => ({
    status: o?.status ?? 200,
    data,
  })),
  apiError: vi.fn((message: string, code: string, status: number) => ({ status, message, code })),
  apiValidationError: vi.fn((message: string) => ({ status: 422, message })),
  apiRateLimited: vi.fn(() => ({ status: 429 })),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({
  rateLimitWriteAsync: vi.fn().mockResolvedValue({ success: true }),
  rateLimitIntegrationKeyWrite: vi.fn().mockResolvedValue({ success: true }),
  retryAfterSeconds: () => 1,
}));
vi.mock('@/lib/media/mirror', () => ({ mirrorPublicObject: vi.fn().mockResolvedValue(null) }));

const mockAuth = resolveRequestAuth as MockedFunction<typeof resolveRequestAuth>;
const mockAdmin = createAdminClient as MockedFunction<typeof createAdminClient>;

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

function storage(uploadError: unknown = null) {
  const upload = vi.fn().mockResolvedValue({ error: uploadError });
  mockAdmin.mockReturnValue({
    storage: {
      from: () => ({
        upload,
        getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.test/banners/${p}` } }),
      }),
    },
  } as never);
  return upload;
}

function req(body: unknown, headers: Record<string, string> = {}) {
  return {
    headers: new Headers({ 'content-type': 'application/json', ...headers }),
    json: () => Promise.resolve(body),
  } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue({
    userId: 'u1',
    scopes: ['event.write'],
    source: 'integration_key',
    integrationKeyId: 'k1',
  } as never);
});

describe('POST /api/v1/media', () => {
  it('refuses a credential without event.write (403)', async () => {
    mockAuth.mockResolvedValue({
      userId: 'u1',
      scopes: ['project.write'],
      source: 'oidc',
    } as never);
    const upload = storage();
    const res = await POST(req({ content_base64: b64(PNG) }));
    expect(res.status).toBe(403);
    expect(upload).not.toHaveBeenCalled();
  });

  it("stores a PNG under the caller's own folder and returns its URL", async () => {
    const upload = storage();
    const res = await POST(req({ content_base64: b64(PNG), content_type: 'image/png' }));
    expect(res.status).toBe(201);
    const data = (res as unknown as { data: { url: string; content_type: string } }).data;
    expect(data.content_type).toBe('image/png');
    expect(data.url).toMatch(/^https:\/\/cdn\.test\/banners\/u1\/api-.+\.png$/);
    expect(upload.mock.calls[0][0]).toMatch(/^u1\//);
  });

  it('refuses a file over 5 MB (413) without storing it', async () => {
    const upload = storage();
    const big = new Uint8Array(API_IMAGE_MAX_BYTES + 1);
    big.set(PNG);
    expect((await POST(req({ content_base64: b64(big) }))).status).toBe(413);
    expect(upload).not.toHaveBeenCalled();
  });

  it('refuses before reading when content-length already says too big', async () => {
    storage();
    const res = await POST(req({}, { 'content-length': String(50 * 1024 * 1024) }));
    expect(res.status).toBe(413);
  });

  it('refuses a type that is not a picture (415), whatever it claims', async () => {
    const upload = storage();
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const res = await POST(req({ content_base64: b64(svg), content_type: 'image/png' }));
    expect(res.status).toBe(415);
    expect(upload).not.toHaveBeenCalled();
  });

  it('refuses bytes that disagree with the declared type (415)', async () => {
    storage();
    expect((await POST(req({ content_base64: b64(PNG), content_type: 'image/gif' }))).status).toBe(
      415
    );
  });

  it('refuses an empty or malformed body', async () => {
    storage();
    expect((await POST(req({}))).status).toBe(422);
    expect((await POST(req({ content_base64: '!!!' }))).status).toBe(422);
  });
});

describe('sniffImageType', () => {
  it('knows the four formats and nothing else', () => {
    expect(sniffImageType(PNG)).toBe('image/png');
    expect(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(new TextEncoder().encode('GIF89a'))).toBe('image/gif');
    expect(sniffImageType(new TextEncoder().encode('RIFF\0\0\0\0WEBP'))).toBe('image/webp');
    expect(sniffImageType(new TextEncoder().encode('<html>'))).toBeNull();
  });
});
