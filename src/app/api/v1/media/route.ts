/**
 * Public API — POST /api/v1/media
 *
 * Upload one picture and get back a public URL to use as an event's
 * `banner_url`, `thumbnail_url` or in `images`. Requires `event.write`.
 *
 * Two body shapes, so a plain HTTP client and an MCP tool can both use it:
 *  - multipart/form-data with a `file` field, or
 *  - JSON `{ "content_base64": "…", "content_type": "image/png" }`.
 *
 * JPEG, PNG, WebP or GIF, at most 5 MB. The type is read from the bytes. The
 * picture lands in the same public bucket the web upload uses, under the
 * caller's own folder.
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiSuccess, apiValidationError } from '@/lib/api/standardResponse';
import { authorizeV1Write } from '@/lib/api/v1WriteAuth';
import { createAdminClient } from '@/lib/supabase/admin';
import { API_IMAGE_MAX_BYTES, storeApiImage } from '@/services/images/api-upload';

export const MEDIA_WRITE_SCOPE = 'event.write';
/** Base64 is 4/3 of the bytes, plus a little for the envelope. */
const MAX_BODY_BYTES = Math.ceil((API_IMAGE_MAX_BYTES * 4) / 3) + 4096;

const jsonBody = z.object({
  content_base64: z.string().min(1),
  content_type: z.string().max(100).optional(),
});

const tooLarge = () =>
  apiError(
    `The image is over ${API_IMAGE_MAX_BYTES / 1024 / 1024} MB. Shrink it and send it again.`,
    'PAYLOAD_TOO_LARGE',
    413
  );

export async function POST(request: NextRequest) {
  const gate = await authorizeV1Write(request, MEDIA_WRITE_SCOPE);
  if ('response' in gate) {
    return gate.response;
  }
  // Refuse before reading when the caller says how big it is.
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return tooLarge();
  }

  let bytes: Uint8Array;
  let declaredType: string | null = null;
  if ((request.headers.get('content-type') ?? '').includes('multipart/form-data')) {
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!file || typeof file === 'string') {
      return apiValidationError('Send the picture in a "file" field.');
    }
    if (file.size > API_IMAGE_MAX_BYTES) {
      return tooLarge();
    }
    bytes = new Uint8Array(await file.arrayBuffer());
    declaredType = file.type || null;
  } else {
    const parsed = jsonBody.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return apiValidationError('Send { "content_base64": "…", "content_type": "image/png" }.');
    }
    if (parsed.data.content_base64.length > MAX_BODY_BYTES) {
      return tooLarge();
    }
    bytes = new Uint8Array(Buffer.from(parsed.data.content_base64, 'base64'));
    declaredType = parsed.data.content_type ?? null;
  }

  const stored = await storeApiImage(createAdminClient(), gate.auth.userId, bytes, declaredType);
  if (!stored.ok) {
    const code =
      stored.status === 413
        ? 'PAYLOAD_TOO_LARGE'
        : stored.status === 415
          ? 'UNSUPPORTED_MEDIA_TYPE'
          : stored.status === 422
            ? 'VALIDATION_ERROR'
            : 'UPLOAD_FAILED';
    return apiError(stored.message, code, stored.status);
  }
  return apiSuccess(
    { url: stored.url, content_type: stored.contentType, bytes: stored.bytes },
    { status: 201 }
  );
}
