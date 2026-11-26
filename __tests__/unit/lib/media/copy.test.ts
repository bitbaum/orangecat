import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MediaBucket } from '@/lib/media/bucket';
import { mediaIndexHas, resetMediaIndex } from '@/lib/media/direct-index';
import { runMediaBackfill } from '@/lib/media/backfill';
import { mirrorPublicObject } from '@/lib/media/mirror';
import { planCopy, planRemoval, restAfter, type SourceObject } from '@/lib/media/plan';

const row = (bucket_id: string, name: string, size = 10): SourceObject => ({
  bucket_id,
  name,
  size,
  mimetype: 'image/png',
});

afterEach(() => resetMediaIndex());

describe('planCopy', () => {
  it('copies what the public bucket lacks, or holds at another size', () => {
    const held = new Map([
      ['orangecat/avatars/u1/same.png', 10],
      ['orangecat/avatars/u1/replaced.png', 7],
    ]);
    const plan = planCopy(
      [
        row('avatars', 'u1/same.png'),
        row('avatars', 'u1/replaced.png'),
        row('banners', 'u1/new.png'),
      ],
      key => held.get(key)
    );
    expect(plan.map(o => `${o.bucket}/${o.path}`)).toEqual([
      'avatars/u1/replaced.png',
      'banners/u1/new.png',
    ]);
  });

  it('never copies a private or unknown bucket, a placeholder or a climbing path', () => {
    const plan = planCopy(
      [
        row('message-attachments', 'u1/secret.png'),
        row('documents', 'u1/cat/x.png'),
        row('project-files', 'x.png'),
        row('avatars', 'u1/.emptyFolderPlaceholder'),
        row('avatars', '../documents/x.png'),
      ],
      () => undefined
    );
    expect(plan).toEqual([]);
  });

  it('treats an unknown source size as unchanged once copied', () => {
    expect(planCopy([row('avatars', 'a.png', -1)], () => 5)).toEqual([]);
  });
});

describe('planRemoval', () => {
  const held = (n: number): Array<[string, number]> =>
    Array.from({ length: n }, (_, i) => [`orangecat/avatars/${i}.png`, 1]);

  it('removes copies whose original is gone, only under declared public buckets', () => {
    const start: Array<[string, number]> = [
      ['orangecat/avatars/kept.png', 1],
      ['orangecat/avatars/gone.png', 1],
      ['orangecat/some-other/x.png', 1],
      ['solon/photo.jpg', 1],
    ];
    expect(planRemoval(start, new Set(['orangecat/avatars/kept.png']))).toEqual([
      'orangecat/avatars/gone.png',
    ]);
  });

  it('removes nothing when a listing looks broken (more than a tenth would go)', () => {
    expect(planRemoval(held(200), new Set())).toEqual([]);
    expect(planRemoval(held(200), new Set(held(190).map(([k]) => k)))).toHaveLength(10);
  });
});

describe('restAfter', () => {
  it('paces copies to the configured bandwidth, never below a quarter second', () => {
    expect(restAfter(512 * 1024, 512)).toBe(1000);
    expect(restAfter(10, 512)).toBe(250);
  });
});

/** A bucket in memory, and a Supabase double for the RPCs and storage reads. */
function harness(source: SourceObject[], held: Array<[string, number]> = [], claim = true) {
  const objects = new Map<string, number>(held);
  const bucket: MediaBucket = {
    put: vi.fn(async (key: string, bytes: Uint8Array) => void objects.set(key, bytes.byteLength)),
    list: vi.fn(async () => [...objects.entries()]),
    remove: vi.fn(async (keys: string[]) => keys.forEach(k => objects.delete(k))),
  };
  const calls: string[] = [];
  const downloads: string[] = [];
  const admin = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push(fn);
      if (fn === 'media_mirror_claim') {
        return { data: claim, error: null };
      }
      if (fn === 'media_mirror_public_objects') {
        const after = `${args.p_after_bucket}\u0000${args.p_after_name}`;
        const page = source
          .filter(r => `${r.bucket_id}\u0000${r.name}` > after)
          .slice(0, args.p_limit as number);
        return { data: page, error: null };
      }
      return { data: null, error: null };
    }),
    storage: {
      from: (bucketName: string) => ({
        download: async (path: string) => {
          downloads.push(`${bucketName}/${path}`);
          return { data: new Blob([new Uint8Array(10)], { type: 'image/png' }), error: null };
        },
      }),
    },
  } as unknown as SupabaseClient;
  return { admin, bucket, objects, calls, downloads };
}

describe('runMediaBackfill', () => {
  const deps = { holder: 'h', kbps: 512, pageSize: 2, sleep: async () => undefined };

  it('copies the missing public objects, page by page, and releases its lease', async () => {
    const h = harness(
      [row('avatars', 'a.png'), row('avatars', 'b.png'), row('banners', 'c.png')],
      [['orangecat/avatars/a.png', 10]]
    );
    const result = await runMediaBackfill({ ...deps, admin: h.admin, bucket: h.bucket });
    expect(result).toMatchObject({ ran: true, scanned: 3, copied: 2, failed: 0, removed: 0 });
    expect(h.downloads).toEqual(['avatars/b.png', 'banners/c.png']);
    expect(mediaIndexHas('orangecat/banners/c.png')).toBe(true);
    expect(h.calls.at(-1)).toBe('media_mirror_release');
  });

  it('does nothing while another process holds the lease', async () => {
    const h = harness([row('avatars', 'a.png')], [], false);
    const result = await runMediaBackfill({ ...deps, admin: h.admin, bucket: h.bucket });
    expect(result.ran).toBe(false);
    expect(h.bucket.list).not.toHaveBeenCalled();
    expect(h.downloads).toEqual([]);
  });

  it('is idempotent: a second run copies nothing', async () => {
    const h = harness([row('avatars', 'a.png'), row('banners', 'b.png')]);
    await runMediaBackfill({ ...deps, admin: h.admin, bucket: h.bucket });
    resetMediaIndex();
    const again = await runMediaBackfill({ ...deps, admin: h.admin, bucket: h.bucket });
    expect(again.copied).toBe(0);
  });

  it('removes the copy of a deleted original after a complete scan', async () => {
    const h = harness(
      [row('avatars', 'a.png')],
      [
        ['orangecat/avatars/a.png', 10],
        ['orangecat/avatars/deleted.png', 10],
      ]
    );
    const result = await runMediaBackfill({ ...deps, admin: h.admin, bucket: h.bucket });
    expect(result.removed).toBe(1);
    expect([...h.objects.keys()]).toEqual(['orangecat/avatars/a.png']);
  });
});

describe('mirrorPublicObject', () => {
  const bucket = (): MediaBucket => ({
    put: vi.fn(async () => undefined),
    list: vi.fn(async () => []),
    remove: vi.fn(async () => undefined),
  });
  const storage = {} as SupabaseClient['storage'];

  it('writes a public picture and answers with its direct address', async () => {
    const b = bucket();
    const url = await mirrorPublicObject(
      { bucket: 'banners', path: 'u1/x.png', bytes: new Uint8Array(3), contentType: 'image/png' },
      { storage, bucket: b, publicBase: 'https://media.orangecat.ch' }
    );
    expect(url).toBe('https://media.orangecat.ch/orangecat/banners/u1/x.png');
    expect(b.put).toHaveBeenCalledWith(
      'orangecat/banners/u1/x.png',
      expect.any(Uint8Array),
      'image/png'
    );
  });

  it('copies nothing from a private bucket, or without a configured bucket', async () => {
    const b = bucket();
    const opts = { storage, bucket: b, publicBase: 'https://media.orangecat.ch' };
    expect(
      await mirrorPublicObject(
        { bucket: 'message-attachments', path: 'u/x', bytes: new Uint8Array(1) },
        opts
      )
    ).toBeNull();
    expect(b.put).not.toHaveBeenCalled();
    expect(
      await mirrorPublicObject(
        { bucket: 'banners', path: 'u/x', bytes: new Uint8Array(1) },
        { storage, bucket: null, publicBase: null }
      )
    ).toBeNull();
  });

  it('a failed write never fails the upload: null, and the caller keeps the old address', async () => {
    const b = bucket();
    (b.put as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('R2 down'));
    const url = await mirrorPublicObject(
      { bucket: 'banners', path: 'u/x.png', bytes: new Uint8Array(1) },
      { storage, bucket: b, publicBase: 'https://media.orangecat.ch' }
    );
    expect(url).toBeNull();
  });
});
