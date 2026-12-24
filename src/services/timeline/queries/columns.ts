/**
 * What a list of posts asks for.
 *
 * Named, and not `*`, because an article is a post: its whole text (up to
 * 100,000 characters) sits in the metadata, and a feed of twenty rows carried
 * all of it to draw cards that show a title and a summary. `card_metadata` is
 * the same metadata without the text (migration 20261224140000).
 *
 * Kept as constants on purpose: the deploy's check of selected columns reads
 * literal lists only, and it does not know a computed one.
 */
const POST = [
  'id',
  'event_type',
  'actor_id',
  'subject_type',
  'subject_id',
  'title',
  'description',
  'visibility',
  'event_timestamp',
  'created_at',
  'updated_at',
  'metadata:card_metadata',
];

/** `community_timeline_no_duplicates`: public posts, with their author. */
export const COMMUNITY_POST_COLUMNS = [...POST, 'actor_data', 'subject_data'].join(', ');

const FULL_POST = [
  ...POST,
  'event_subtype',
  'actor_type',
  'target_type',
  'target_id',
  'content',
  'amount_btc',
  'quantity',
  'is_featured',
  'tags',
  'parent_event_id',
  'thread_id',
  'is_deleted',
];

/** `enriched_timeline_events`: every post the reader may see, with its author. */
export const ENRICHED_POST_COLUMNS = [
  ...FULL_POST,
  'actor_data',
  'subject_data',
  'target_data',
].join(', ');

/** `timeline_events`, and the feed functions that answer with its rows. */
export const STORED_POST_COLUMNS = [...FULL_POST, 'thread_depth', 'is_quote_reply'].join(', ');
