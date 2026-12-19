import { CAT_HUB_COPY } from '@/config/cat-hub';
import { parseUserMessage } from './attachment-tags';

/** Works on the wire and after storage adds private image references. */
export function isPhotoOnly(message: string) {
  const { images, text, files, refs } = parseUserMessage(message);
  return (
    images.length > 0 &&
    (!text || text === CAT_HUB_COPY.attachmentOnly) &&
    !files.length &&
    !refs.length
  );
}

/** Property listings have a short, consistent menu. Other photos use Cat’s suggestions. */
export function photoChoices(summary: string, replies: readonly string[]) {
  if (
    /\b(villa|chalet|real estate|immoscout24|immobilie|property listing|wohnung)\b/i.test(summary)
  ) {
    return ['Find the listing', 'Explore financing', 'Add to a wishlist'];
  }

  const choices = new Map<string, string>();
  for (const reply of replies) {
    const label = reply.trim().replace(/\s+/g, ' ');
    if (label && label.length <= 80) {
      const key = label.toLowerCase().replace(/[.!?]+$/, '');
      if (!choices.has(key)) {
        choices.set(key, label);
      }
    }
  }
  return choices.size
    ? [...choices.values()].slice(0, 3)
    : ['Extract key details', 'Research this'];
}
