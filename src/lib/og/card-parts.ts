/**
 * Small, pure pieces every share card needs: who made the thing (a name a
 * person chose, never a minted `user_<hex>` handle), the drawing of a lucide
 * icon without React, and the image a card may show.
 */

import type { LucideIcon } from 'lucide-react';
import { isMintedHandle } from '@/config/usernames';

/**
 * The maker's name as a card prints it: their chosen name, else their chosen
 * @handle, else nothing. A handle the platform minted (`user_df091395b2ca`)
 * is not a name; a card that said "by user_df091395b2ca" read as a bot's.
 */
export function makerName(
  person: { name?: string | null; username?: string | null } | null | undefined
): string | null {
  const name = person?.name?.trim();
  if (name && !isMintedHandle(name)) {
    return name;
  }
  const handle = person?.username?.trim();
  return handle && !isMintedHandle(handle) ? `@${handle}` : null;
}

/** One element of a lucide icon: a tag (`path`, `circle`, …) and its attributes. */
export type IconNode = ReadonlyArray<readonly [string, Record<string, string | number>]>;

/**
 * The shapes a lucide icon draws, read without rendering it. A lucide icon is
 * a forwardRef whose render returns `<Icon iconNode={…}>`; calling that one
 * render runs no hook, so it works outside React (satori calls components
 * itself, and lucide's inner Icon reads a context it cannot have there).
 */
export function iconNodeOf(icon: LucideIcon | null | undefined): IconNode | null {
  const render = (icon as unknown as { render?: (props: object, ref: null) => unknown })?.render;
  if (typeof render !== 'function') {
    return null;
  }
  try {
    const element = render({}, null) as { props?: { iconNode?: unknown } } | null;
    const node = element?.props?.iconNode;
    return Array.isArray(node) ? (node as unknown as IconNode) : null;
  } catch {
    return null;
  }
}

/** Formats satori can draw. WebP and AVIF are not among them. */
const DRAWABLE = /^image\/(png|jpe?g|gif)\b/i;

/**
 * The format a file IS, from its first bytes. Our own storage serves uploaded
 * avatars to a GET as `application/octet-stream` (a HEAD says image/jpeg), so
 * trusting the header alone dropped every avatar from every share card: a
 * post's card showed a speech-bubble icon instead of its author's face.
 */
export function sniffImageType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }
  return null;
}
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_TIMEOUT_MS = 3000;

/**
 * The body, or null once it passes `max` bytes. Read in chunks and dropped at
 * the cap: `res.arrayBuffer()` holds the whole body first, so one link to a
 * huge file put that many megabytes in the app's memory before the size check
 * ran — and the app freezes when its memory passes the box's limit.
 */
export async function readCapped(res: Response, max: number): Promise<Buffer | null> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) {
    await res.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!res.body) {
    return Buffer.alloc(0);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}

/**
 * An image a card can draw, as a data URI — or null. Fetched here rather than
 * handed to satori as a URL: a missing file, a slow host or a WebP would make
 * the renderer fail mid-stream and the previewer would get a broken image
 * instead of a card. With null the card draws the kind's icon instead.
 */
export async function loadCardImage(
  url: string | null | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  const image = await loadImageBytes(url, fetchImpl);
  return image ? `data:${image.type};base64,${image.bytes.toString('base64')}` : null;
}

/**
 * The same guarded fetch as {@link loadCardImage} — https only, bounded wait,
 * capped size, format read from the bytes — returning the raw bytes.
 */
export async function loadImageBytes(
  url: string | null | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<{ bytes: Buffer; type: string } | null> {
  if (!url || !/^https:\/\//i.test(url)) {
    return null;
  }
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
    const header = res.headers.get('content-type') ?? '';
    // A declared image that is not drawable (WebP, AVIF, SVG) is skipped unread.
    if (!res.ok || (/^image\//i.test(header) && !DRAWABLE.test(header))) {
      return null;
    }
    const bytes = await readCapped(res, MAX_IMAGE_BYTES);
    if (!bytes || bytes.length === 0) {
      return null;
    }
    // The bytes decide: a header can be generic (octet-stream) or wrong.
    const type = sniffImageType(bytes);
    return type ? { bytes, type } : null;
  } catch {
    return null;
  }
}

/** The first of a row's candidate image URLs that is a usable https URL. */
export function firstImage(...candidates: unknown[]): string | null {
  for (const candidate of candidates.flat()) {
    if (typeof candidate === 'string' && /^https:\/\//i.test(candidate.trim())) {
      return candidate.trim();
    }
  }
  return null;
}
