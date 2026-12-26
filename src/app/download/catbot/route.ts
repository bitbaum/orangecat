import { NextResponse } from 'next/server';
import { ROUTES } from '@/config/routes';

/**
 * GET /download/catbot
 *
 * The folder Catbot's files are asked for under ([file]/route.ts). A person
 * who opens the folder itself gets the download page.
 */
export function GET() {
  // A path, not an address built from the request: behind the proxy the request
  // names the server's inner host.
  return new NextResponse(null, { status: 307, headers: { Location: ROUTES.DOWNLOAD } });
}
