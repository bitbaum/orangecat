import { describe, expect, it, vi } from 'vitest';
import { publicUrlAfterUpload } from '@/lib/media/after-upload';

const SUPABASE_URL = 'https://supabase.orangecat.ch/storage/v1/object/public/avatars/u1/a.png';
const client = {
  storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: SUPABASE_URL } }) }) },
};
const answer = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe('publicUrlAfterUpload', () => {
  it('asks nothing and keeps the Supabase address while no base was built in', async () => {
    const fetcher = answer({ data: { url: 'https://media.orangecat.ch/x' } });
    expect(
      await publicUrlAfterUpload(client, 'avatars', 'u1/a.png', { enabled: false, fetcher })
    ).toBe(SUPABASE_URL);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('stores the direct address the server copied to', async () => {
    const direct = 'https://media.orangecat.ch/orangecat/avatars/u1/a.png';
    const fetcher = answer({ success: true, data: { url: direct } });
    expect(
      await publicUrlAfterUpload(client, 'avatars', 'u1/a.png', { enabled: true, fetcher })
    ).toBe(direct);
  });

  it('keeps the Supabase address when the copy did not happen or failed', async () => {
    for (const fetcher of [
      answer({ success: true, data: { url: null } }),
      answer({}, false),
      vi.fn(async () => {
        throw new Error('offline');
      }),
    ]) {
      expect(
        await publicUrlAfterUpload(client, 'avatars', 'u1/a.png', {
          enabled: true,
          fetcher: fetcher as unknown as typeof fetch,
        })
      ).toBe(SUPABASE_URL);
    }
  });
});
