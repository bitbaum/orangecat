/**
 * GET /api/voice/live — is there a live call to offer this person, and what
 * does a minute of it cost them.
 *
 * Reads the person's saved keys and nothing else (services/voice/live-call-key):
 * no provider is asked, no model is reached, nothing is spent. The key never
 * leaves the server. Opening a call is POST …/ai-assistants/[id]/live-call.
 */
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import { apiInternalError, apiSuccess } from '@/lib/api/standardResponse';
import { createApiKeyService } from '@/services/ai/api-key-service';
import { liveCallOffer, pickLiveCallKey } from '@/services/voice/live-call-key';
import { logger } from '@/utils/logger';

export const GET = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const keys = await createApiKeyService(request.supabase).listDecryptedKeysOrdered(
      request.user.id
    );
    return apiSuccess(liveCallOffer(pickLiveCallKey(keys)), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    logger.error('live call offer could not be read', error, 'LiveCall');
    return apiInternalError('That could not be read.');
  }
});
