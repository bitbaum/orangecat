/**
 * What a bot's or a group chat's picture may be, as the server accepts it:
 * one of our discs by token, or a picture in our own public storage (an
 * upload, or one made with the person's key). Never an arbitrary URL: a
 * picture is shown to everyone the bot meets, so it comes from somewhere we
 * serve. The server writes the stored URL; the client only names the choice.
 */

import { z } from 'zod';
import { webUrl } from '@/lib/validation/base';
import { DISC_TOKEN_RE, discPath, legacyDiscToken } from '@/config/companion-avatars';
import { MEDIA_KEY_PREFIX } from '@/lib/media/keys';
import { mediaPublicBase } from '@/lib/media/public-url';

/**
 * Our public storage prefixes: Supabase's, and the public media bucket's
 * where one is configured (src/lib/media). Empty where the app has no storage.
 */
function publicStoragePrefixes(): string[] {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const media = mediaPublicBase();
  return [
    ...(base ? [`${base.replace(/\/+$/, '')}/storage/v1/object/public/`] : []),
    ...(media ? [`${media}/${MEDIA_KEY_PREFIX}/`] : []),
  ];
}

export function isOwnPictureUrl(url: string): boolean {
  if (!publicStoragePrefixes().some(prefix => url.startsWith(prefix))) {
    return false;
  }
  try {
    const parsed = new URL(url);
    // No way back out of the public folder.
    return !parsed.pathname.includes('..');
  } catch {
    return false;
  }
}

export const pictureChoiceSchema = z.union([
  z.object({ disc: z.string().regex(DISC_TOKEN_RE, 'Unknown picture') }),
  z.object({
    url: webUrl({ max: 2048 }).refine(
      isOwnPictureUrl,
      'Pictures come from your uploads or your Studio'
    ),
  }),
  // Clients from before the discs sent a shape and a colour.
  z.object({ shape: z.string().max(20), hue: z.string().max(20) }),
]);

export type PictureChoice = z.infer<typeof pictureChoiceSchema>;

/** The URL a choice is stored as. Discs are relative, or absolute on `origin`. */
export function pictureUrlFor(choice: PictureChoice, origin = ''): string {
  if ('url' in choice) {
    return choice.url;
  }
  const token = 'disc' in choice ? choice.disc : legacyDiscToken(choice.shape, choice.hue);
  return `${origin}${discPath(token)}`;
}
