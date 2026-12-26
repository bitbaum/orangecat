import { NextResponse } from 'next/server';
import { CATBOT_RELEASE_FILE, CATBOT_RELEASE_SOURCE } from '@/config/catbot-desktop';

/**
 * GET /download/catbot/<file>
 *
 * One of Catbot's desktop files: an installer, or the small manifest the
 * installed app reads to update itself. The request is sent on to where the
 * files are kept (config/catbot-desktop.ts). Only a release file's name is
 * accepted, so this cannot be used to forward anywhere else.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!CATBOT_RELEASE_FILE.test(file) || file.includes('..')) {
    return new NextResponse('Not found', { status: 404 });
  }
  const res = NextResponse.redirect(`${CATBOT_RELEASE_SOURCE}/${file}`, 302);
  // A manifest names the newest version: never an old answer from a cache.
  res.headers.set('Cache-Control', file.endsWith('.yml') ? 'no-store' : 'public, max-age=300');
  return res;
}
