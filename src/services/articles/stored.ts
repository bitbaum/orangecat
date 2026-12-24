/** An article's own row, read by the person signed in to this browser. */
import supabase from '@/lib/supabase/browser';
import { readArticleRow } from './article-row';

export { writingMark, type StoredArticle, type WritingFields } from './article-row';

export function readStoredArticle(articleId: string) {
  return readArticleRow(supabase, articleId);
}
