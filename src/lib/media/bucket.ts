/**
 * The public media bucket (`fleet-media`, R2), as OrangeCat writes to it.
 * Server only: it holds the bucket's credentials.
 *
 * Configured by the same five variables Solon uses for the same bucket
 * (PHOTOS_S3_ENDPOINT, PHOTOS_S3_BUCKET, PHOTOS_S3_ACCESS_KEY_ID,
 * PHOTOS_S3_SECRET_ACCESS_KEY at run time; MEDIA_PUBLIC_BASE at build). Any
 * one missing: null, and every picture keeps its Supabase address.
 */

import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { MEDIA_KEY_PREFIX } from './keys';
import { mediaPublicBase } from './public-url';

/** What the app asks of the bucket: R2 in production, a map in tests. */
export interface MediaBucket {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Every key under `orangecat/`, with its size. */
  list(): Promise<Array<[string, number]>>;
  remove(keys: string[]): Promise<void>;
}

export interface MediaBucketConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBase: string;
}

type Env = Record<string, string | undefined>;

/**
 * The bucket's settings, or null. The credentials are read at run time; the
 * public base is the one the build saw (public-url.ts), so nothing is copied
 * for a build whose pages could not show the copy.
 */
export function mediaBucketConfig(
  env: Env = process.env,
  publicBase: string | null = mediaPublicBase()
): MediaBucketConfig | null {
  const endpoint = env.PHOTOS_S3_ENDPOINT?.trim();
  const bucket = env.PHOTOS_S3_BUCKET?.trim();
  const accessKeyId = env.PHOTOS_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.PHOTOS_S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !publicBase) {
    return null;
  }
  return { endpoint, bucket, accessKeyId, secretAccessKey, publicBase };
}

// The object names carry a timestamp or a UUID: a name is never reused for
// other bytes, so a year is safe and the browser asks once.
const IMMUTABLE = 'public, max-age=31536000, immutable';

export const s3MediaBucket = (client: S3Client, bucket: string): MediaBucket => ({
  async put(key, bytes, contentType) {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: bytes,
        ContentType: contentType,
        CacheControl: IMMUTABLE,
      })
    );
  },
  async list() {
    const out: Array<[string, number]> = [];
    let token: string | undefined;
    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: `${MEDIA_KEY_PREFIX}/`,
          ContinuationToken: token,
        })
      );
      for (const o of page.Contents ?? []) {
        if (o.Key) {
          out.push([o.Key, o.Size ?? -1]);
        }
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return out;
  },
  async remove(keys) {
    for (let i = 0; i < keys.length; i += 1000) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: keys.slice(i, i + 1000).map(Key => ({ Key })), Quiet: true },
        })
      );
    }
  },
});

const store = globalThis as unknown as { orangecatMediaBucket?: MediaBucket | null };

/** This deployment's public media bucket, or null when it has none. One client per process. */
export function mediaBucket(): MediaBucket | null {
  if (store.orangecatMediaBucket !== undefined) {
    return store.orangecatMediaBucket;
  }
  const cfg = mediaBucketConfig();
  store.orangecatMediaBucket = cfg
    ? s3MediaBucket(
        new S3Client({
          region: 'auto',
          endpoint: cfg.endpoint,
          // Checksums only where S3 demands them: R2 has refused the SDK's
          // default CRC32 headers on PUT before (STORAGE_R2_BACKEND.md).
          requestChecksumCalculation: 'WHEN_REQUIRED',
          responseChecksumValidation: 'WHEN_REQUIRED',
          credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
        }),
        cfg.bucket
      )
    : null;
  return store.orangecatMediaBucket;
}
