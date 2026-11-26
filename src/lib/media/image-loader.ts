/**
 * next/image's loader while the public media bucket is configured
 * (next.config.js switches to it only when MEDIA_PUBLIC_BASE is set at build;
 * unset, Next's own loader runs and nothing here does).
 *
 * - A picture already on the public base is drawn straight from R2, as it is:
 *   no resize on the app box.
 * - A Supabase public picture goes to /api/media/object with the optimizer's
 *   own query. That route redirects to its R2 address when the picture has
 *   been copied, otherwise to the optimizer: exactly what was drawn before.
 * - Anything else: Next's default loader, unchanged.
 */

import defaultLoader from 'next/dist/shared/lib/image-loader';
import { imageConfigDefault, type ImageConfigComplete } from 'next/dist/shared/lib/image-config';
import { API_ROUTES } from '@/config/api-routes';
import { parsePublicStorageUrl } from './keys';

interface LoaderProps {
  src: string;
  width: number;
  quality?: number;
}

// Our next.config.js sets no qualities or path, so Next's defaults are ours.
// The host lists are left out: the default loader checks them only in
// development, and a custom loader must not throw on hosts Next allows.
const config = {
  ...imageConfigDefault,
  domains: undefined,
  remotePatterns: undefined,
  localPatterns: undefined,
} as unknown as ImageConfigComplete;

export function mediaImageSrc(
  { src, width, quality }: LoaderProps,
  { base, supabase }: { base: string | undefined; supabase: string | undefined }
): string {
  const publicBase = base?.replace(/\/+$/, '');
  if (publicBase && src.startsWith(`${publicBase}/`)) {
    return src;
  }
  const optimized = defaultLoader({ config, src, width, quality });
  if (publicBase && parsePublicStorageUrl(src, supabase)) {
    return optimized.replace(/^[^?]*/, API_ROUTES.MEDIA.OBJECT);
  }
  return optimized;
}

export default function mediaImageLoader(props: LoaderProps): string {
  return mediaImageSrc(props, {
    base: process.env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE,
    supabase: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
}
