/**
 * Live dogfood 2026-12-03: uploading a 1–3 MB PNG as an event cover failed
 * twice with "signal is aborted without reason". The browser Supabase client
 * aborted EVERY request at 20 s, files included, and aborted without a reason.
 */
const created = vi.hoisted(() => ({ fetch: undefined as undefined | typeof fetch }));

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: (_u: string, _k: string, opts: { global?: { fetch?: typeof fetch } }) => {
    created.fetch = opts.global?.fetch;
    return { from: vi.fn(), storage: {}, auth: {} };
  },
}));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const realFetch = globalThis.fetch;

/** A fetch that only ever ends when its signal aborts. */
function hangingFetch() {
  return vi.fn(
    (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })
  );
}

async function settled(p: Promise<unknown>): Promise<'pending' | { error: unknown }> {
  let out: 'pending' | { error: unknown } = 'pending';
  p.catch(error => {
    out = { error };
  });
  await Promise.resolve();
  await Promise.resolve();
  return out;
}

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://supabase.example.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'anon');
  await import('@/lib/supabase/browser');
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = realFetch;
});

describe('the browser Supabase client fetch', () => {
  it('lets a file upload run past 20 seconds', async () => {
    globalThis.fetch = hangingFetch() as never;
    const upload = created.fetch!(
      'https://supabase.example.test/storage/v1/object/banners/u/a.png',
      {
        method: 'POST',
      }
    );
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await settled(upload)).toBe('pending');
    upload.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(100_000);
  });

  it('still gives API calls 20 seconds, and says why it stopped', async () => {
    globalThis.fetch = hangingFetch() as never;
    const call = created.fetch!('https://supabase.example.test/rest/v1/profiles');
    const caught = call.catch(e => e);
    await vi.advanceTimersByTimeAsync(21_000);
    const error = (await caught) as Error;
    expect(error.name).toBe('TimeoutError');
    expect(error.message).toMatch(/took longer than 20 seconds/);
    expect(error.message).not.toMatch(/without reason/);
  });

  it('gives an upload up to two minutes, then says so', async () => {
    globalThis.fetch = hangingFetch() as never;
    const upload = created.fetch!(
      'https://supabase.example.test/storage/v1/object/banners/u/a.png'
    );
    const caught = upload.catch(e => e);
    await vi.advanceTimersByTimeAsync(121_000);
    expect(((await caught) as Error).message).toMatch(/took longer than 120 seconds/);
  });

  it("passes the caller's own abort through with the caller's reason", async () => {
    globalThis.fetch = hangingFetch() as never;
    const ctl = new AbortController();
    const call = created.fetch!('https://supabase.example.test/rest/v1/x', { signal: ctl.signal });
    const caught = call.catch(e => e);
    ctl.abort('user left the page');
    expect(await caught).toBe('user left the page');
  });
});
