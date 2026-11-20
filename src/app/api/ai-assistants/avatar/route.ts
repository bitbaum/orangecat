/**
 * GET /api/ai-assistants/avatar?disc=v-3k9x2m — a bot's disc, as SVG.
 *
 * A picture URL like any other, so it sits in `avatar_url` and renders
 * wherever a picture does. A face stored before the discs
 * (`?shape=hex&hue=pink`) is drawn as the disc its old pair keys; anything
 * unreadable draws a disc rather than a broken image. Public and cacheable:
 * a face is not a secret, and the same URL is the same face forever.
 */

import { botFaceSvg, parseFaceUrl } from '@/config/companion-avatars';

// Not `force-static`: a static route is built once with no query string, so
// every face came back the same whatever the person picked (seen live
// 2026-11-01). The response is still cached for a year by the header below.

export function GET(request: Request) {
  const key = parseFaceUrl(request.url)?.disc ?? 'disc';
  return new Response(botFaceSvg(key), {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
}
