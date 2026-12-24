/**
 * What one turn of a bot may spend on the free daily allowance.
 *
 * A turn is not one question to a model: a bot that works on its own asks
 * again after every step, and once more when the owner's rules want a step
 * looked at. All of them count, and each is asked for before it is made. Until
 * 2026-12-24 the allowance was looked at once, at the start, so a person with
 * one message left got a job of a dozen on our bill.
 *
 * On the person's own key there is nothing to count.
 */
import type { createApiKeyService } from './api-key-service';

type Keys = Pick<
  ReturnType<typeof createApiKeyService>,
  'checkPlatformUsage' | 'incrementPlatformUsage'
>;

export interface TurnAllowance {
  /** May a model be asked now? */
  left: () => Promise<boolean>;
  /** A model answered. */
  used: (tokens: number) => Promise<void>;
}

export function turnAllowance(keys: Keys, userId: string, hasOwnKey: boolean): TurnAllowance {
  return {
    left: async () => hasOwnKey || (await keys.checkPlatformUsage(userId)).can_use_platform,
    used: async tokens => {
      if (!hasOwnKey) {
        await keys.incrementPlatformUsage(userId, 1, tokens);
      }
    },
  };
}
