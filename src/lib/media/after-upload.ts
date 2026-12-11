/**
 * The address to store for a picture the browser has just uploaded to a
 * public bucket. The server copies it into the public media bucket and
 * answers with its R2 address. With no media bucket configured
 * (MEDIA_PUBLIC_BASE at build, which next.config.js passes on as
 * NEXT_PUBLIC_MEDIA_PUBLIC_BASE; the PHOTOS_S3_* credentials at run time), or
 * on any failure, the answer is the Supabase address, exactly as before.
 */

import { API_ROUTES } from '@/config/api-routes';
import type { PublicUrlClient } from './public-url';

export async function publicUrlAfterUpload(
  client: PublicUrlClient,
  bucket: string,
  path: string,
  {
    enabled = Boolean(process.env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE),
    fetcher = fetch,
  }: { enabled?: boolean; fetcher?: typeof fetch } = {}
): Promise<string> {
  const supabaseUrl = client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  if (!enabled) {
    return supabaseUrl;
  }
  try {
    const res = await fetcher(API_ROUTES.MEDIA.MIRROR, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket, path }),
    });
    if (!res.ok) {
      return supabaseUrl;
    }
    const body = (await res.json()) as { data?: { url?: unknown } };
    return typeof body.data?.url === 'string' ? body.data.url : supabaseUrl;
  } catch {
    return supabaseUrl;
  }
}
