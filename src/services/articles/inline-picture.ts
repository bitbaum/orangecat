import { uploadUserImage } from '@/services/images/upload';

/** Store a picture for the text of an article and give back its address; throws with what went wrong. */
export async function uploadInlinePicture(userId: string, file: File): Promise<string> {
  const result = await uploadUserImage(userId, file, 'article-inline');
  if (!result.success || !result.url) {
    throw new Error(result.error ?? 'Try again.');
  }
  return result.url;
}
