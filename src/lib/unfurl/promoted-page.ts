/**
 * The page a post was made to promote, when it promotes one of the things
 * people list here. The post keeps what it is about in `linked_entity`; posts
 * the Cat made before that carry it as their subject. Either way the feed can
 * draw the page's card, whatever kind of thing it is.
 *
 * Pure: no I/O, no React.
 */
import { SITE_URL } from '@/config/brand';
import { ENTITY_REGISTRY, isValidEntityType } from '@/config/entity-registry';
import { isEntityCardType } from '@/lib/og/entity-card-types';

/** What is kept at `metadata.linked_entity` when a post promotes something. */
export interface LinkedEntity {
  type: string;
  id: string;
  /** Its page as a path on this site; a group's is made from its name, not its id. */
  href?: string;
}

interface PromotingPost {
  parentEventId?: string;
  subjectType?: string;
  subjectId?: string;
  metadata?: object | null;
}

export function promotedPageUrl(post: PromotingPost): string | null {
  const linked = (
    post.metadata as { linked_entity?: Partial<LinkedEntity> | null } | null | undefined
  )?.linked_entity;
  if (linked && typeof linked === 'object') {
    // Only ever a path on this site: `//host` would leave it.
    if (typeof linked.href === 'string' && /^\/[^/]/.test(linked.href)) {
      return `${SITE_URL}${linked.href}`;
    }
    return linked.type && linked.id && isValidEntityType(linked.type)
      ? `${SITE_URL}${ENTITY_REGISTRY[linked.type].publicBasePath}/${linked.id}`
      : null;
  }
  // A reply takes over the subject of what it answers, and promotes nothing.
  if (post.parentEventId || !post.subjectId || !isEntityCardType(post.subjectType ?? '')) {
    return null;
  }
  const type = post.subjectType as keyof typeof ENTITY_REGISTRY;
  return `${SITE_URL}${ENTITY_REGISTRY[type].publicBasePath}/${post.subjectId}`;
}
