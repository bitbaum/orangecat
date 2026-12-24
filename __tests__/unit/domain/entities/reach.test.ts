// @vitest-environment jsdom
/**
 * "Live" has one meaning. These walk every registry type against the public
 * page's own filter and the database's read policy, so a page that changes its
 * rule without this module fails here.
 */
import { ENTITY_REGISTRY, ENTITY_TYPES, type EntityType } from '@/config/entity-registry';
import { CLIENT_STATUS_INTENTS } from '@/config/entity-status';
import { isProjectPubliclyVisible } from '@/config/project-statuses';
import { DETAIL_CONFIGS } from '@/components/public/detail-configs';
import { matchesVisibility } from '@/lib/entities/visibility';
import {
  isUnpublishedDraft,
  openingPayload,
  ownerPathFor,
  publishPayload,
  reachOf,
  sharePathFor,
} from '@/domain/entities/reach';

type Row = Record<string, unknown>;

const STATUSES = [
  'draft',
  'active',
  'paused',
  'completed',
  'cancelled',
  'archived',
  'published',
  'open',
  'full',
  'ongoing',
  'funded',
  'closed',
];

/** Every combination of the switches a row can carry. */
const ROWS: Row[] = STATUSES.flatMap(status =>
  [true, false].flatMap(is_public =>
    [true, false].flatMap(is_active =>
      ['public', 'unlisted', 'private'].map(visibility => ({
        id: 'id-1',
        slug: 'my-group',
        status,
        is_public,
        is_active,
        visibility,
      }))
    )
  )
);

/**
 * The SELECT policies for a stranger, as the baseline migration writes them.
 * They run under every page's own filter.
 */
const DATABASE_LETS_A_STRANGER_READ: Record<EntityType, (r: Row) => boolean> = {
  wallet: r => r.is_active === true,
  project: r => r.status === 'active' || r.status === 'completed',
  product: r => r.status === 'active',
  service: r => r.status === 'active',
  cause: r => r.status === 'active',
  ai_assistant: r => r.status === 'active' && r.is_public === true,
  group: r => r.is_public === true,
  circle: r => r.visibility === 'public',
  asset: r => r.status === 'active',
  loan: r => r.is_public === true,
  investment: r =>
    r.is_public === true && ['open', 'funded', 'active'].includes(r.status as string),
  event: r => ['published', 'open', 'full', 'ongoing', 'completed'].includes(r.status as string),
  research: r => r.is_public === true,
  wishlist: r => ['public', 'unlisted'].includes(r.visibility as string) && r.is_active === true,
  // Readable when public, but /documents/<id> only sends its owner to their dashboard.
  document: () => false,
};

function pageShows(type: EntityType, row: Row): boolean {
  if (type === 'project') {
    return isProjectPubliclyVisible(row.status as string);
  }
  if (type === 'wishlist') {
    return row.is_active === true;
  }
  const config = DETAIL_CONFIGS[type];
  return config ? matchesVisibility(row, config.visibilityFilter) : true;
}

describe('reachOf', () => {
  it.each(ENTITY_TYPES as readonly EntityType[])(
    '%s: open to others exactly when its page and the database both let a stranger in',
    type => {
      for (const row of ROWS) {
        const open = ['everyone', 'link'].includes(reachOf(type, row));
        const expected = pageShows(type, row) && DATABASE_LETS_A_STRANGER_READ[type](row);
        expect({ row, open }).toEqual({ row, open: expected });
      }
    }
  );

  it('tells a list anyone can find from one that needs its link, and a group from its members', () => {
    expect(reachOf('wishlist', { is_active: true, visibility: 'public' })).toBe('everyone');
    expect(reachOf('wishlist', { is_active: true, visibility: 'unlisted' })).toBe('link');
    expect(reachOf('wishlist', { is_active: true, visibility: 'private' })).toBe('owner');
    expect(reachOf('group', { is_public: false })).toBe('members');
  });

  it('claims nothing about a row it cannot read', () => {
    for (const type of ENTITY_TYPES as readonly EntityType[]) {
      expect(['owner', 'members']).toContain(reachOf(type, {}));
    }
  });
});

describe('sharePathFor', () => {
  it.each(ENTITY_TYPES as readonly EntityType[])('%s: a public address or nothing', type => {
    for (const row of ROWS) {
      const path = sharePathFor(type, row);
      if (['everyone', 'link'].includes(reachOf(type, row))) {
        const key = type === 'group' ? 'my-group' : 'id-1';
        expect(path).toBe(`${ENTITY_REGISTRY[type].publicBasePath}/${key}`);
        expect(path).not.toContain('/dashboard');
      } else {
        expect(path).toBeNull();
      }
    }
  });
});

describe('publishPayload', () => {
  const withState = (ENTITY_TYPES as readonly EntityType[]).filter(
    t => t !== 'document' && t !== 'wallet'
  );

  it('publishing opens a draft, for every type without a privacy switch the person set', () => {
    for (const type of withState) {
      const draft: Row = {
        id: 'id-1',
        slug: 's',
        status: 'draft',
        is_active: false,
        // The loan's is_public is false on every new loan: publishing must lift it.
        is_public: type !== 'loan' && type !== 'group',
        visibility: 'public',
      };
      const after = { ...draft, ...publishPayload(type, draft, 'active') };
      expect({ type, reach: reachOf(type, after) }).toEqual({ type, reach: 'everyone' });
    }
  });

  it('a loan is public while it is active and in no other state', () => {
    expect(publishPayload('loan', {}, 'active')).toEqual({ status: 'active', is_public: true });
    for (const intent of CLIENT_STATUS_INTENTS.filter(i => i !== 'active')) {
      expect(publishPayload('loan', {}, intent)).toEqual({ status: intent, is_public: false });
    }
  });

  it('a wishlist keeps the visibility its owner chose', () => {
    expect(publishPayload('wishlist', { visibility: 'private' }, 'active')).toEqual({
      is_active: true,
    });
    expect(publishPayload('wishlist', {}, 'active')).toEqual({
      is_active: true,
      visibility: 'unlisted',
    });
    expect(publishPayload('wishlist', {}, 'draft')).toEqual({ is_active: false });
  });

  it('uses the word the type’s table knows', () => {
    expect(publishPayload('event', {}, 'active')).toEqual({ status: 'published' });
    expect(publishPayload('investment', {}, 'active')).toEqual({ status: 'open' });
    expect(publishPayload('group', {}, 'active')).toEqual({ is_public: true });
  });

  it('a document and a wallet have nothing to publish', () => {
    expect(publishPayload('document', {}, 'active')).toBeNull();
    expect(publishPayload('wallet', {}, 'active')).toBeNull();
    expect(isUnpublishedDraft('document', {})).toBe(false);
  });
});

describe('openingPayload', () => {
  it('opens a private bot, list and circle, and only their own switch', () => {
    expect(openingPayload('ai_assistant', { status: 'active', is_public: false })).toEqual({
      is_public: true,
    });
    expect(openingPayload('wishlist', { is_active: true, visibility: 'private' })).toEqual({
      visibility: 'unlisted',
    });
    expect(openingPayload('circle', { status: 'active', visibility: 'private' })).toEqual({
      visibility: 'public',
    });
  });

  it('is null when the switch would not do it, or is not needed', () => {
    expect(openingPayload('ai_assistant', { status: 'paused', is_public: false })).toBeNull();
    expect(openingPayload('ai_assistant', { status: 'active', is_public: true })).toBeNull();
    expect(openingPayload('product', { status: 'draft' })).toBeNull();
    expect(openingPayload('wishlist', { is_active: false, visibility: 'private' })).toBeNull();
  });
});

it('the owner’s own address uses the key the registry names', () => {
  expect(ownerPathFor('group', { id: 'x', slug: 'choir' })).toBe('/dashboard/groups/choir');
  expect(ownerPathFor('product', { id: 'p1' })).toBe('/dashboard/store/p1');
  expect(ownerPathFor('wallet', { id: 'w1' })).toBe(ENTITY_REGISTRY.wallet.basePath);
});
