/**
 * A picture choice on the client: what the sheet hands back, and the URL it
 * previews as. The server stores it (lib/companions/picture.ts).
 */

import { discPath } from '@/config/companion-avatars';

export type PictureChoice = { disc: string } | { url: string };

/** What a choice looks like before it is saved; null = the disc the name draws. */
export function previewUrl(choice: PictureChoice | null): string | null {
  if (!choice) {
    return null;
  }
  return 'url' in choice ? choice.url : discPath(choice.disc);
}

export function sameChoice(a: PictureChoice | null, b: PictureChoice | null): boolean {
  if (!a || !b) {
    return a === b;
  }
  return 'url' in a ? 'url' in b && a.url === b.url : 'disc' in b && a.disc === b.disc;
}
