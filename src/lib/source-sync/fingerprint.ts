import { createHash } from 'node:crypto';

/** The same words give the same fingerprint, however they are spaced. */
export function fingerprint(text: string): string {
  const plain = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(plain, 'utf8').digest('hex');
}
