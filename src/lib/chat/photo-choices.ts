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

/** Keep a usable path even when the vision model omitted the reply fence. */
export function photoChoices(summary: string, replies: readonly string[]) {
  const choices = new Set(replies.map(s => s.trim()).filter(s => s && s.length <= 80));
  if (
    /\b(villa|chalet|real estate|immoscout24|immobilie|property listing|wohnung)\b/i.test(summary)
  ) {
    for (const label of [
      'Find the listing',
      'Explore financing',
      'Plan shared ownership',
      'Draft a fundraiser',
      'Add to wishlist',
      'Analyze the investment',
    ]) {
      choices.add(label);
    }
  }
  if (choices.size < 2) {
    choices.add('Extract key details');
    choices.add('Research this');
    choices.add('Draft a project');
  }
  const build = 'Plan a build with Loki';
  choices.delete(build);
  return [...[...choices].slice(0, 8), build];
}
