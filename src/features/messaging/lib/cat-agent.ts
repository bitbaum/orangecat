import type { MessengerAgent } from '@bitbaum/chatkit/messenger';
import { CAT_AVATAR_SRC, CAT_DISPLAY_NAME, CAT_MENTION } from '@/config/cat-identity';

/** The Cat as the agent people can bring into a conversation by naming it. */
export function catAsAgent(
  agent: { id: string; name?: string | null } | null | undefined
): MessengerAgent[] {
  return agent
    ? [
        {
          id: agent.id,
          name: agent.name || CAT_DISPLAY_NAME,
          mention: CAT_MENTION,
          // One face for the Cat: list, picker and thread all draw this picture.
          avatarUrl: CAT_AVATAR_SRC,
          hint: 'Everyone in the conversation sees its answer',
        },
      ]
    : [];
}
