import type { EntityReach } from '@/domain/entities/reach';

/**
 * Who can see a thing, in words. One set for every screen that reports it (the
 * screen after creating, /raise, the Cat's draft card), so none of them says
 * "live" about something only its owner can open.
 */
export function reachWords(
  title: string,
  reach: EntityReach
): { headline: string; detail: string } {
  switch (reach) {
    case 'everyone':
      return {
        headline: 'It’s live.',
        detail: `“${title}” is ready. Send the link to the people it is for.`,
      };
    case 'link':
      return { headline: 'It’s ready.', detail: `Anyone with the link can see “${title}”.` };
    case 'members':
      return { headline: `${title} is ready.`, detail: 'Only its members can see it.' };
    case 'owner':
      return { headline: `${title} is ready.`, detail: 'Only you can see it.' };
  }
}
