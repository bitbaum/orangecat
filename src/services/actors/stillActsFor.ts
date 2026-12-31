/**
 * May this person act for this actor NOW?
 *
 * A key or a webhook is bound to an actor when it is made, by someone who
 * could act for that actor then. People leave groups and lose roles; a
 * placeholder gets claimed by its owner. So the question is asked again each
 * time the key is used or an event is about to be sent, with the same rule
 * that decided it at the start (resolveCreationActor).
 *
 * Anything but a clear yes is a no: a key that cannot be checked does not work.
 */

import { logger } from '@/utils/logger';
import { ActorNotPermittedError, resolveCreationActor } from './resolveCreationActor';

export async function stillActsFor(userId: string, actorId: string): Promise<boolean> {
  try {
    await resolveCreationActor(userId, actorId);
    return true;
  } catch (error) {
    if (!(error instanceof ActorNotPermittedError)) {
      logger.error('stillActsFor: could not be checked, treated as no', { error, actorId });
    }
    return false;
  }
}
