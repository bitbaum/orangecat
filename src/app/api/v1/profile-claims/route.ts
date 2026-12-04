/**
 * Public API — POST /api/v1/profile-claims
 *
 * Make a profile for a person who is not on OrangeCat yet ("my friend JD, he
 * will claim it later"). It reuses createProfileClaim, the call the web app and
 * the Cat use: a placeholder actor now, the claimed user later (ADR-0005). It is
 * a profile claim, not an ADR-0014 linked identity.
 *
 * Needs `identity.write`, which is never part of a default grant. The reply
 * carries claimUrl, actorId and slug to the creator only. No email and no
 * notification is sent: the creator passes the link on himself.
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { authorizeV1Write } from '@/lib/api/v1WriteAuth';
import { apiCreated, apiValidationError, handleApiError } from '@/lib/api/standardResponse';
import { createProfileClaim } from '@/domain/profileClaims/service';
import { usernameSchema } from '@/lib/validation/base';
import { ROUTES } from '@/config/routes';
import { SITE_URL } from '@/config/brand';

export const IDENTITY_WRITE_SCOPE = 'identity.write';

const bodySchema = z.object({
  // A short display name is fine: "JD".
  name: z.string().trim().min(1, 'Name is required').max(100),
  bio: z.string().trim().max(1000).optional(),
  suggested_username: usernameSchema.optional(),
});

export async function POST(request: NextRequest) {
  const gate = await authorizeV1Write(request, IDENTITY_WRITE_SCOPE);
  if ('response' in gate) {
    return gate.response;
  }
  try {
    const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return apiValidationError('Invalid request', {
        fields: parsed.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })),
      });
    }
    const { name, bio, suggested_username: suggestedUsername } = parsed.data;
    const result = await createProfileClaim({
      createdBy: gate.auth.userId as string,
      draft: { kind: 'person', profile: { name, bio } },
      suggestedUsername,
    });
    if (!result.ok) {
      return handleApiError('dbError' in result ? result.dbError : result);
    }
    return apiCreated({
      claimUrl: `${SITE_URL}${ROUTES.CLAIM(result.data.token)}`,
      actorId: result.data.actorId,
      slug: result.data.slug,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
