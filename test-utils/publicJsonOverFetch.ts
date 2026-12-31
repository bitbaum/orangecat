/**
 * For tests: `@/lib/security/public-json` answered by whatever `fetch` the
 * test stubbed, so a test of what is asked of a provider needs no network and
 * no DNS. Use it as the module's mock:
 *
 *   vi.mock('@/lib/security/public-json', () => import('<…>/test-utils/publicJsonOverFetch'));
 */
export async function getPublicJson(url: string) {
  try {
    const res = (await fetch(url)) as {
      ok: boolean;
      status?: number;
      json: () => Promise<unknown>;
    };
    return {
      ok: res.ok,
      status: res.status ?? (res.ok ? 200 : 0),
      body: await res.json().catch(() => null),
    };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}
