import { NextResponse } from 'next/server';
import { ROUTES } from '@/config/routes';

/**
 * GET /download/catbot
 *
 * The folder Catbot's files are asked for under ([file]/route.ts). A person
 * who opens the folder itself gets the download page.
 */
export function GET(req: Request) {
  return NextResponse.redirect(new URL(ROUTES.DOWNLOAD, req.url), 307);
}
