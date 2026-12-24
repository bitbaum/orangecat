/**
 * The article a person means when they talk about one: by its id, its address,
 * a link to it, or words from its title. Only ever one of their own.
 */
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { ARTICLE_METADATA_FLAG } from '@/config/articles';
import { TIMELINE_TABLES } from '@/config/database-tables';
import { logger } from '@/utils/logger';

export interface OwnArticle {
  id: string;
  slug: string;
  title: string;
}

const titles = (articles: OwnArticle[]) =>
  articles
    .slice(0, 5)
    .map(article => `"${article.title}"`)
    .join(', ');

export async function findOwnArticle(
  client: AnySupabaseClient,
  userId: string,
  wanted: string
): Promise<{ article: OwnArticle } | { error: string }> {
  const { data, error } = await fromTable(client, TIMELINE_TABLES.EVENTS)
    .select('id, title, article_slug')
    .eq('actor_id', userId)
    .eq(`metadata->>${ARTICLE_METADATA_FLAG}`, 'true')
    .eq('is_deleted', false)
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) {
    logger.error('Failed to look for an article', { error: error.message }, 'Articles');
    return { error: 'Your articles could not be read. Try again.' };
  }
  const own = ((data ?? []) as { id: string; title: string | null; article_slug: string | null }[])
    .filter(row => row.article_slug)
    .map(row => ({ id: row.id, slug: row.article_slug as string, title: row.title ?? '' }));

  const asked = wanted.trim();
  const address = asked.match(/\/articles\/([\w-]+)/)?.[1] ?? asked;
  const words = asked.toLowerCase();
  const byTitle = (matches: (title: string) => boolean) =>
    own.filter(article => matches(article.title.toLowerCase()));

  const direct = own.find(article => article.id === asked || article.slug === address);
  const exact = byTitle(title => title === words);
  const found = direct
    ? [direct]
    : exact.length
      ? exact
      : words
        ? byTitle(title => title.includes(words))
        : [];

  if (found.length === 1) {
    return { article: found[0] };
  }
  if (found.length > 1) {
    return { error: `Several of your articles fit: ${titles(found)}. Say which one.` };
  }
  return {
    error: own.length
      ? `You have no article called "${asked}". Your latest: ${titles(own)}.`
      : 'You have no articles yet.',
  };
}
