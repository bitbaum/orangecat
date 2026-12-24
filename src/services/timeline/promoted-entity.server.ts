/**
 * Whether something can be promoted in a post, and how its page is reached.
 *
 * Asked with the client nobody is signed in to, by the same reader that draws
 * the card in the feed: when it has nothing to show, everybody who follows the
 * post's link would arrive at a page they cannot open.
 */
import { DATABASE_TABLES } from '@/config/database-tables';
import { isEntityCardType } from '@/lib/og/entity-card-types';
import { createPublicClient } from '@/lib/supabase/public';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { InternalLink } from '@/lib/unfurl/internal-link';
import type { LinkCardData } from '@/lib/unfurl/link-card';
import { loadLinkCard } from '@/services/unfurl/link-card.server';

/** The page of a listed thing. Wallets and documents have none a visitor can open. */
async function linkOf(
  client: AnySupabaseClient,
  type: string,
  id: string
): Promise<InternalLink | null> {
  if (type === 'project') {
    return { kind: 'project', id };
  }
  if (type === 'group') {
    const { data } = await client
      .from(DATABASE_TABLES.GROUPS)
      .select('slug')
      .eq('id', id)
      .maybeSingle<{ slug: string | null }>();
    return data?.slug ? { kind: 'group', slug: data.slug } : null;
  }
  return isEntityCardType(type) ? { kind: 'entity', type, id } : null;
}

export async function loadPromotedCard(type: string, id: string): Promise<LinkCardData | null> {
  const client = createPublicClient();
  const link = await linkOf(client, type, id);
  return link ? loadLinkCard(client, link) : null;
}
