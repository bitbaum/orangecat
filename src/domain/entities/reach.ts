/**
 * Who can open this thing right now, and what changes that.
 *
 * "Live" used to be decided separately by the success screen, /raise, the
 * Cat's draft card and the status endpoint. They disagreed: a private bot was
 * announced as live, a published loan stayed private, and people were handed
 * links only the owner could open. Each of them asks here now.
 *
 * Pure: no I/O, so the server and the browser give the same answer.
 */

import { ENTITY_STATUS } from '@/config/database-constants';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { resolvePublishStatus, type ClientStatusIntent } from '@/config/entity-status';
import { STRANGER_VISIBILITY } from '@/config/public-visibility';
import { matchesVisibility } from '@/lib/entities/visibility';

type Row = Record<string, unknown>;

/**
 * everyone: anybody, and it can be found. link: anybody who has the address.
 * members: the people in the organization. owner: only the person who made it.
 */
export type EntityReach = 'everyone' | 'link' | 'members' | 'owner';

/** Where a type keeps its publish state, when that is not `status`. */
const BOOLEAN_PUBLISH_COLUMN: Partial<Record<EntityType, string>> = {
  wishlist: 'is_active',
  group: 'is_public',
};

/** A document is context for its owner's Cat and a wallet is simply there: nothing to publish. */
const WITHOUT_PUBLISH_STATE: ReadonlySet<EntityType> = new Set<EntityType>(['document', 'wallet']);

export function hasPublishState(type: EntityType): boolean {
  return !WITHOUT_PUBLISH_STATE.has(type);
}

/** The status word a row stands at, for a type that keeps it in a boolean too. */
export function currentStatusOf(type: EntityType, row: Row): string {
  const column = BOOLEAN_PUBLISH_COLUMN[type];
  if (column) {
    return row[column] === true ? ENTITY_STATUS.ACTIVE : ENTITY_STATUS.DRAFT;
  }
  return typeof row.status === 'string' ? row.status.toLowerCase() : ENTITY_STATUS.DRAFT;
}

/**
 * Whether the row still waits to be published. A group never does: it exists
 * for its members from the start, and being listed is a setting.
 */
export function isUnpublishedDraft(type: EntityType, row: Row): boolean {
  return (
    hasPublishState(type) && type !== 'group' && currentStatusOf(type, row) === ENTITY_STATUS.DRAFT
  );
}

export function reachOf(type: EntityType, row: Row): EntityReach {
  const rule = STRANGER_VISIBILITY[type];
  if (!rule || !matchesVisibility(row, rule)) {
    return type === 'group' ? 'members' : 'owner';
  }
  // A wallet's page opens for anyone, but it is kept out of search on purpose.
  if (type === 'wallet' || (type === 'wishlist' && row.visibility === 'unlisted')) {
    return 'link';
  }
  return 'everyone';
}

/** True when somebody outside can open it, so its link is worth sending. */
export function isOpenToOthers(reach: EntityReach): boolean {
  return reach === 'everyone' || reach === 'link';
}

/**
 * The address to send people. Null when they could not open it: nobody but the
 * owner, or (an organization that is not public) nobody but its members.
 */
export function sharePathFor(type: EntityType, row: Row): string | null {
  const meta = ENTITY_REGISTRY[type];
  const key = row[meta.detailKeyColumn ?? 'id'];
  if (typeof key !== 'string' || !key || !isOpenToOthers(reachOf(type, row))) {
    return null;
  }
  return `${meta.publicBasePath}/${key}`;
}

/** Where the owner opens it: its own page, or the list for a type without one. */
export function ownerPathFor(type: EntityType, row: Row): string {
  const meta = ENTITY_REGISTRY[type];
  const key = row[meta.detailKeyColumn ?? 'id'];
  return meta.detailPath && typeof key === 'string' ? meta.detailPath(key) : meta.basePath;
}

/**
 * True when the owner chose to keep it from the public. Publishing leaves that
 * choice alone. A new list or circle is open by default, so a closed one was
 * asked for.
 */
export function isKeptPrivate(type: EntityType, row: Row): boolean {
  return (
    (type === 'wishlist' && row.visibility === 'private') ||
    (type === 'circle' && Boolean(row.visibility) && row.visibility !== 'public')
  );
}

/**
 * The columns a status change writes, and nothing else. Null when the type has
 * no publish state.
 */
export function publishPayload(type: EntityType, row: Row, intent: ClientStatusIntent): Row | null {
  if (!hasPublishState(type)) {
    return null;
  }
  const goesLive = intent === ENTITY_STATUS.ACTIVE;
  const column = BOOLEAN_PUBLISH_COLUMN[type];
  if (column) {
    return {
      [column]: goesLive,
      // Who may see a list is its owner's choice. Only a list without one gets
      // the default, or publishing it would show it to nobody.
      ...(type === 'wishlist' && goesLive && !row.visibility ? { visibility: 'unlisted' } : {}),
    };
  }
  return {
    status: resolvePublishStatus(type, intent),
    // A loan is public only when it is active AND is_public. Nothing else in
    // the product sets is_public, so publishing used to show it to nobody.
    ...(type === 'loan' ? { is_public: goesLive } : {}),
  };
}

/** What lets other people in, for the types with a switch of their own besides publishing. */
const OPENING_COLUMNS: Partial<Record<EntityType, Row>> = {
  ai_assistant: { is_public: true },
  circle: { visibility: 'public' },
  group: { is_public: true },
  investment: { is_public: true },
  loan: { is_public: true },
  research: { is_public: true },
  wishlist: { visibility: 'unlisted' },
};

/**
 * The columns that open a finished but private thing to other people. Null when
 * there is nothing to open: it is a draft, it is open already, or the switch
 * alone would not do it (a paused bot).
 */
export function openingPayload(type: EntityType, row: Row): Row | null {
  const columns = OPENING_COLUMNS[type];
  if (!columns || isUnpublishedDraft(type, row) || isOpenToOthers(reachOf(type, row))) {
    return null;
  }
  return isOpenToOthers(reachOf(type, { ...row, ...columns })) ? columns : null;
}
