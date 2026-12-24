/**
 * Resolve a link to one of our pages into the card the timeline draws for it,
 * from our own database — never by fetching the page.
 *
 * Read with a SESSIONLESS client and each page's own public rule, so a card
 * says only what a signed-out visitor could read on the page: the same rule
 * the page's share image follows (src/lib/og). A draft, a followers-only post
 * or a name nobody has resolves to null, and the post shows a plain link.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY, getTableName } from '@/config/entity-registry';
import { isProjectPubliclyVisible } from '@/config/project-statuses';
import { ROUTES } from '@/config/routes';
import { firstImage, makerName } from '@/lib/og/card-parts';
import { readPublicEntity } from '@/lib/og/entity-card-data';
import { firstWords } from '@/lib/og/post-card-data';
import { shareLine } from '@/lib/og/share-line';
import { isPublicPost } from '@/lib/seo/post-metadata';
import { looseClient } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { InternalLink } from '@/lib/unfurl/internal-link';
import { articleCardFromPost, type LinkCardData } from '@/lib/unfurl/link-card';

interface ProfileRow {
  name: string | null;
  username: string | null;
  bio: string | null;
  avatar_url: string | null;
}

interface PostRow {
  id: string;
  title: string | null;
  description: string | null;
  visibility: string | null;
  actor_id: string | null;
  metadata: { is_article?: boolean; article?: { slug?: unknown } & Record<string, unknown> } | null;
}

// A card never needs an article's text; the database leaves it out.
const POST_COLUMNS = 'id, title, description, visibility, actor_id, metadata:card_metadata';

async function readProfile(
  supabase: AnySupabaseClient,
  column: 'username' | 'id',
  value: string
): Promise<ProfileRow | null> {
  const { data } = await supabase
    .from(DATABASE_TABLES.PROFILES)
    .select('name, username, bio, avatar_url')
    .eq(column, value)
    .maybeSingle();
  return (data as ProfileRow | null) ?? null;
}

/** An article post (the row behind /articles/<slug>) as its card. */
async function articleCard(
  supabase: AnySupabaseClient,
  row: PostRow
): Promise<LinkCardData | null> {
  const card = isPublicPost(row.visibility) ? articleCardFromPost(row) : null;
  if (!card) {
    return null;
  }
  // Linked from someone else's post, the card says whose article it is.
  const author = row.actor_id ? await readProfile(supabase, 'id', row.actor_id) : null;
  return { ...card, byline: makerName(author) };
}

async function postCard(supabase: AnySupabaseClient, id: string): Promise<LinkCardData | null> {
  const { data } = await looseClient(supabase)
    .from(DATABASE_TABLES.TIMELINE_EVENTS)
    .select(POST_COLUMNS)
    .eq('id', id)
    .eq('is_deleted', false)
    .maybeSingle();
  const row = data as PostRow | null;
  if (!row || !isPublicPost(row.visibility)) {
    return null;
  }
  if (row.metadata?.is_article) {
    return articleCard(supabase, row);
  }
  const words = firstWords(row.description || row.title || '');
  if (!words) {
    return null;
  }
  const author = row.actor_id ? await readProfile(supabase, 'id', row.actor_id) : null;
  return {
    kind: 'post',
    label: 'Post',
    title: words,
    line: null,
    byline: makerName(author),
    href: ROUTES.POST(row.id),
    image: firstImage(author?.avatar_url),
    round: true,
    action: 'View post',
  };
}

async function articleBySlug(
  supabase: AnySupabaseClient,
  slug: string
): Promise<LinkCardData | null> {
  const { data } = await looseClient(supabase)
    .from(DATABASE_TABLES.TIMELINE_EVENTS)
    .select(POST_COLUMNS)
    .eq('article_slug', slug)
    .eq('is_deleted', false)
    .limit(1)
    .maybeSingle();
  const row = data as PostRow | null;
  return row?.metadata?.is_article ? articleCard(supabase, row) : null;
}

async function personCard(
  supabase: AnySupabaseClient,
  username: string,
  pay: boolean
): Promise<LinkCardData | null> {
  const profile = await readProfile(supabase, 'username', username);
  if (!profile?.username) {
    return null;
  }
  const name = makerName(profile) ?? `@${profile.username}`;
  return {
    kind: pay ? 'pay' : 'profile',
    label: pay ? 'Pay link' : 'Profile',
    title: pay ? `Pay ${name}` : name,
    line: shareLine(profile.bio) || null,
    byline: pay ? null : `@${profile.username}`,
    href: pay ? ROUTES.PAY(profile.username) : ROUTES.PROFILES.VIEW(profile.username),
    image: firstImage(profile.avatar_url),
    round: true,
    action: pay ? 'Open pay link' : 'View profile',
  };
}

async function projectCard(supabase: AnySupabaseClient, id: string): Promise<LinkCardData | null> {
  const { data } = await looseClient(supabase)
    .from(getTableName('project'))
    .select('id, title, description, status, cover_image_url, logo_url, user_id')
    .eq('id', id)
    .maybeSingle();
  const row = data as {
    id: string;
    title: string | null;
    description: string | null;
    status: string | null;
    cover_image_url: string | null;
    logo_url: string | null;
    user_id: string | null;
  } | null;
  if (!row?.title?.trim() || !isProjectPubliclyVisible(row.status)) {
    return null;
  }
  const creator = row.user_id ? await readProfile(supabase, 'id', row.user_id) : null;
  const meta = ENTITY_REGISTRY.project;
  return {
    kind: 'project',
    label: meta.name,
    title: row.title.trim(),
    line: shareLine(row.description) || null,
    byline: makerName(creator),
    href: `${meta.publicBasePath}/${row.id}`,
    image: firstImage(row.cover_image_url, row.logo_url),
    round: false,
    action: `View ${meta.name.toLowerCase()}`,
  };
}

async function groupCard(supabase: AnySupabaseClient, slug: string): Promise<LinkCardData | null> {
  const { data } = await looseClient(supabase)
    .from(DATABASE_TABLES.GROUPS)
    .select('name, slug, description, avatar_url')
    .eq('slug', slug)
    .maybeSingle();
  const row = data as {
    name: string | null;
    slug: string;
    description: string | null;
    avatar_url: string | null;
  } | null;
  if (!row?.name?.trim()) {
    return null;
  }
  const meta = ENTITY_REGISTRY.group;
  return {
    kind: 'group',
    label: meta.name,
    title: row.name.trim(),
    line: shareLine(row.description) || null,
    byline: null,
    href: `${meta.publicBasePath}/${row.slug}`,
    image: firstImage(row.avatar_url),
    round: false,
    action: `View ${meta.name.toLowerCase()}`,
  };
}

/** The card for a link to one of our pages, or null when there is none to show. */
export async function loadLinkCard(
  supabase: AnySupabaseClient,
  link: InternalLink
): Promise<LinkCardData | null> {
  switch (link.kind) {
    case 'article':
      return articleBySlug(supabase, link.slug);
    case 'post':
      return postCard(supabase, link.id);
    case 'profile':
      return personCard(supabase, link.username, false);
    case 'pay':
      return personCard(supabase, link.username, true);
    case 'project':
      return projectCard(supabase, link.id);
    case 'group':
      return groupCard(supabase, link.slug);
    case 'entity': {
      const read = await readPublicEntity(supabase, link.type, link.id);
      if (!read) {
        return null;
      }
      const meta = ENTITY_REGISTRY[link.type];
      return {
        kind: 'entity',
        label: meta.name,
        title: read.row.title.trim(),
        line:
          shareLine(typeof read.row.description === 'string' ? read.row.description : null) || null,
        byline: makerName(read.owner),
        href: `${meta.publicBasePath}/${link.id}`,
        image: read.imageUrl,
        round: link.type === 'ai_assistant',
        action: `View ${meta.name.toLowerCase()}`,
      };
    }
  }
}
