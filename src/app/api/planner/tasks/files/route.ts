/**
 * A photo or file on one of your own tasks, for you only.
 *
 * GET /api/planner/tasks/files?path=<user-id>/tasks/<uuid>.<ext>
 *
 * Redirects to a ten-minute signed URL. The path is checked against the
 * caller's own folder before anything is signed, so nobody reads another
 * person's file by guessing a path. See services/planner/task-attachments.ts.
 */

import { NextResponse } from 'next/server';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiError } from '@/lib/api/standardResponse';
import { isOwnTaskFilePath } from '@/services/planner/task-attachment-shape';
import { signedTaskFileUrl } from '@/services/planner/task-attachments';

export const GET = withAuth(async (req: AuthenticatedRequest) => {
  const path = new URL(req.url).searchParams.get('path') ?? '';
  if (!isOwnTaskFilePath(path, req.user.id)) {
    return apiError('Not found', 'NOT_FOUND', 404);
  }
  const url = await signedTaskFileUrl(path);
  if (!url) {
    return apiError('Not found', 'NOT_FOUND', 404);
  }
  const res = NextResponse.redirect(url, 302);
  res.headers.set('Cache-Control', 'private, max-age=300');
  return res;
});
