/**
 * GET ?url=<Supabase public URL>&w=&q= (the optimizer's query) — where next/image's loader sends a
 * public picture when the public media bucket is configured
 * (src/lib/media/image-loader.ts).
 *
 * A redirect, never the bytes: to the picture's direct R2 address when this
 * process knows it is there, otherwise to the image optimizer with the same
 * width and quality, which is exactly what the page asked for before. Only our
 * own Supabase public URLs are followed, so this cannot redirect anywhere else.
 */

import { NextResponse } from 'next/server';
import { mediaIndexHas } from '@/lib/media/direct-index';
import { directMediaUrl, mediaObjectKey, parsePublicStorageUrl } from '@/lib/media/keys';
import { mediaPublicBase } from '@/lib/media/public-url';

export function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const src = params.get('url') ?? '';
  const base = mediaPublicBase();
  const object = parsePublicStorageUrl(src, process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (base && object && mediaIndexHas(mediaObjectKey(object))) {
    const res = NextResponse.redirect(directMediaUrl(base, object), 302);
    // The object name never takes other bytes; a day keeps the hop rare.
    res.headers.set('Cache-Control', 'public, max-age=86400');
    return res;
  }
  // The optimizer, with the very query the loader built for it. Relative, so
  // it stays on whatever host the reader came in on.
  return new NextResponse(null, {
    status: 302,
    headers: {
      Location: `/_next/image?${params.toString()}`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}
