/**
 * Database Tables Constants
 *
 * SSOT for non-entity database table names.
 * For entity tables (projects, services, products, etc.), use getTableName() from entity-registry.ts
 *
 * Usage:
 *   import { DATABASE_TABLES } from '@/config/database-tables';
 *   supabase.from(DATABASE_TABLES.MESSAGES).select('*')
 */

export const DATABASE_TABLES = {
  // Messaging
  MESSAGES: 'messages',
  CONVERSATIONS: 'conversations',
  CONVERSATION_PARTICIPANTS: 'conversation_participants',
  PARTICIPANT_READ_TIMES: 'participant_read_times',

  // Social
  PROFILES: 'profiles',
  PROFILE_CLAIMS: 'profile_claims',
  IDENTITY_LINKS: 'identity_links',
  IDENTITY_WORKSHOPS: 'identity_workshops',
  IDENTITY_HANDOVERS: 'identity_handovers',
  PROFILE_USERNAME_HISTORY: 'profile_username_history',
  FOLLOWS: 'follows',
  ACTORS: 'actors',

  // User Stats & Presence
  USER_STATS: 'user_stats',
  USER_PRESENCE: 'user_presence',

  // Projects
  PROJECT_FAVORITES: 'project_favorites',
  PROJECT_UPDATES: 'project_updates',
  PROJECT_MEDIA: 'project_media',
  PROJECT_SUPPORT: 'project_support',
  PROJECT_SUPPORT_STATS: 'project_support_stats',
  PROJECT_DRAFTS: 'project_drafts',
  /** What a project's source said when read and when confirmed (service role only; domain/projects/source). */
  PROJECT_SOURCE_CHECKS: 'project_source_checks',
  // The investor room (ADR-0012) — service-role only.
  PROJECT_ROOMS: 'project_rooms',
  PROJECT_ROOM_LINKS: 'project_room_links',
  PROJECT_ROOM_OPENS: 'project_room_opens',

  // Groups
  GROUPS: 'groups',
  GROUP_MEMBERS: 'group_members',
  GROUP_WALLETS: 'group_wallets',
  GROUP_INVITATIONS: 'group_invitations',
  GROUP_EVENTS: 'group_events',
  GROUP_EVENT_RSVPS: 'group_event_rsvps',
  GROUP_PROPOSALS: 'group_proposals',
  GROUP_VOTES: 'group_votes',
  GROUP_FEATURES: 'group_features',
  GROUP_ACTIVITIES: 'group_activities',
  GROUP_AI_POOLS: 'group_ai_pools',
  GROUP_AI_POOL_USAGE: 'group_ai_pool_usage',

  // Contracts
  CONTRACTS: 'contracts',
  CONTRACT_DELIVERIES: 'contract_deliveries',

  // Wallets & Transactions
  WALLETS: 'wallets',
  ENTITY_WALLETS: 'entity_wallets',
  WALLET_TRANSACTION_NOTES: 'wallet_transaction_notes',
  TRANSACTIONS: 'transactions',

  // Payments & Orders
  PAYMENT_INTENTS: 'payment_intents',
  PAYMENT_REQUESTS: 'payment_requests',
  /** Ways an account is paid other than Bitcoin — Twint, PayPal, a bank. */
  PAYMENT_METHODS: 'payment_methods',
  ORDERS: 'orders',
  CONTRIBUTIONS: 'contributions',

  // Timeline
  TIMELINE_EVENTS: 'timeline_events',
  ARTICLE_VERSIONS: 'article_versions',
  ARTICLE_PENDING_EDITS: 'article_pending_edits',
  TIMELINE_EVENT_STATS: 'timeline_event_stats',
  TIMELINE_EVENT_VISIBILITY: 'timeline_event_visibility',
  TIMELINE_COMMENTS: 'timeline_comments',
  TIMELINE_LIKES: 'timeline_likes',
  TIMELINE_DISLIKES: 'timeline_dislikes',
  ENRICHED_TIMELINE_EVENTS: 'enriched_timeline_events',
  COMMUNITY_TIMELINE: 'community_timeline_no_duplicates',
  TIMELINE_POSTS: 'timeline_posts',

  // Stakeholder graph (typed edges between projects: customer, collaborator, ...)
  STAKEHOLDER_RELATIONSHIPS: 'stakeholder_relationships',

  // Cache of a user's public GitHub repos (for Cat context)
  GITHUB_REPO_CACHE: 'github_repo_cache',

  // Encrypted credentials for Cat connections (GitHub App user tokens) — service role only
  CAT_CONNECTION_TOKENS: 'cat_connection_tokens',

  // Documents
  USER_DOCUMENTS: 'user_documents',

  // Notifications
  NOTIFICATIONS: 'notifications',
  NOTIFICATION_PREFERENCES: 'notification_preferences',
  NOTIFICATION_EMAIL_LOG: 'notification_email_log',

  // System
  AUDIT_LOGS: 'audit_logs',
  CHANNEL_WAITLIST: 'channel_waitlist',
  TYPING_INDICATORS: 'typing_indicators',

  // AI Assistants
  AI_CONVERSATIONS: 'ai_conversations',
  AI_MESSAGES: 'ai_messages',
  AI_USER_CREDITS: 'ai_user_credits',
  AI_CREDIT_TRANSACTIONS: 'ai_credit_transactions',
  AI_CREATOR_EARNINGS: 'ai_creator_earnings',
  AI_CREATOR_WITHDRAWALS: 'ai_creator_withdrawals',
  AI_CREDIT_DEPOSITS: 'ai_credit_deposits',
  USER_API_KEYS: 'user_api_keys',
  USER_AI_PREFERENCES: 'user_ai_preferences',

  // Platform integration (outbound API keys for Loki, hirn.li, ...)
  INTEGRATION_KEYS: 'integration_keys',
  IDEMPOTENCY_RESULTS: 'idempotency_results',
  WEBHOOK_ENDPOINTS: 'webhook_endpoints',
  WEBHOOK_DELIVERIES: 'webhook_deliveries',

  // Bookings
  BOOKINGS: 'bookings',

  // Task Management
  TASKS: 'tasks',
  /** A person's own calendar: entries they, their Cat or a bot wrote. */
  CALENDAR_ENTRIES: 'calendar_entries',
  /** Other calendars a person linked by their private iCal address. */
  CALENDAR_FEEDS: 'calendar_feeds',
  /** The secret behind a person's own calendar as an iCal feed. */
  CALENDAR_SHARE_TOKENS: 'calendar_share_tokens',
  TASK_COMPLETIONS: 'task_completions',
  TASK_ATTENTION_FLAGS: 'task_attention_flags',
  TASK_REQUESTS: 'task_requests',
  TASK_PROJECTS: 'task_projects',
  /** What Loki said about a run, once per run and state; the server's own. */
  LOKI_RUN_UPDATES: 'loki_run_updates',

  // Research
  RESEARCH_ENTITIES: 'research_entities',
  RESEARCH_VOTES: 'research_votes',
  RESEARCH_CONTRIBUTIONS: 'research_contributions',
  RESEARCH_PROGRESS_UPDATES: 'research_progress_updates',
  RESEARCH_REVIEWS: 'research_reviews',

  // Reputation (ADR-0010)
  // Fund together or not at all (src/domain/together).
  TOGETHER_ROUNDS: 'together_rounds',
  TOGETHER_PROMISES: 'together_promises',
  DEALS: 'deals',
  DEAL_PROBLEMS: 'deal_problems',
  DEAL_REVIEWS: 'deal_reviews',
  DEAL_REVIEW_NUDGES: 'deal_review_nudges',
  /** What a person was told about, once per item and step (src/domain/needs-you/tell.ts). */
  NEEDS_YOU_TOLD: 'needs_you_told',
  /** One row: since when the needs-you list tells people outside the app. */
  NEEDS_YOU_START: 'needs_you_start',
  DEAL_REVIEW_REPLIES: 'deal_review_replies',
  DEAL_REVIEW_REPORTS: 'deal_review_reports',

  // Savings circles (src/domain/savings)
  SAVINGS_CIRCLES: 'savings_circles',
  SAVINGS_SEATS: 'savings_seats',
  SAVINGS_PAYMENTS: 'savings_payments',
  SAVINGS_TOLD: 'savings_told',

  // Gifts (src/domain/gifts) and matching money (src/domain/matching)
  GIFTS: 'gifts',
  GIFT_ASKS: 'gift_asks',
  MATCHING_POTS: 'matching_pots',
  MATCHING_PROJECTS: 'matching_projects',
  PLAN_DELIVERIES: 'plan_deliveries',

  // Wishlists
  WISHLISTS: 'wishlists',
  WISHLIST_ITEMS: 'wishlist_items',
  WISHLIST_FULFILLMENT_PROOFS: 'wishlist_fulfillment_proofs',
  WISHLIST_FEEDBACK: 'wishlist_feedback',
  WISHLIST_WITH_STATS: 'wishlist_with_stats',

  // Investments
  INVESTMENTS: 'investments',

  // Loans
  LOAN_OFFERS: 'loan_offers',
  LOAN_PAYMENTS: 'loan_payments',
  LOAN_CATEGORIES: 'loan_categories',
  LOAN_COLLATERAL: 'loan_collateral',

  // Cat (AI Assistant)
  CAT_CONVERSATIONS: 'cat_conversations',
  CAT_MESSAGES: 'cat_messages',
  /** Thumbs under Cat's answers (the fleet chat-review loop). */
  CHAT_FEEDBACK: 'chat_feedback',
  CAT_PERMISSIONS: 'cat_permissions',
  CAT_ACTION_LOG: 'cat_action_log',
  CAT_PENDING_ACTIONS: 'cat_pending_actions',
  CAT_MEMORIES: 'cat_memories',
  CAT_FORGOTTEN_FACTS: 'cat_forgotten_facts',
  COMPANION_MEMORIES: 'companion_memories',
  COMPANION_ROOMS: 'companion_rooms',
  /** A bot that writes first: one routine per bot per person (companion_routines migration). */
  COMPANION_ROUTINES: 'companion_routines',
  COMPANION_HAND_GRANTS: 'companion_hand_grants',
  COMPANION_ROOM_MEMBERS: 'companion_room_members',
  COMPANION_ROOM_MESSAGES: 'companion_room_messages',
  CAT_WATCHES: 'cat_watches',
  /** What the Cat does on its own each day at the person's time (cat_routines migration). */
  CAT_ROUTINES: 'cat_routines',
  CAT_INTERESTS: 'cat_interests',
  USER_ECONOMIC_PROFILE: 'user_economic_profile',
  USER_ECONOMIC_PROFILE_PUBLIC: 'user_economic_profile_public',
  CAT_CREDIT_ENTRIES: 'cat_credit_entries',
  /** One row per (user, UTC day): the free/Supporter message counter. Users read their own (RLS). */
  PLATFORM_API_USAGE: 'platform_api_usage',
  CAT_CREDIT_TOPUPS: 'cat_credit_topups',

  // Public feedback + Ask Cat (server-only writes; see /api/feedback)
  PLATFORM_FEEDBACK: 'platform_feedback',
  NEWSLETTER_SUBSCRIBERS: 'newsletter_subscribers',

  // Search (aggregate demand signal — server-only)
  SEARCH_QUERIES: 'search_queries',

  // Messaging Views
  MESSAGE_DETAILS: 'message_details',
  /** Files sent with direct messages (service role only; see features/messaging/server/attachments.ts). */
  MESSAGE_ATTACHMENTS: 'message_attachments',
  MESSAGE_RECEIPT_MARKS: 'message_receipt_marks',
  MESSAGE_HIDDEN: 'message_hidden',
  MESSAGE_EDITS: 'message_edits',
  /** One emoji per person per message (service role only; see features/messaging/server/extras.ts). */
  MESSAGE_REACTIONS: 'message_reactions',
  /** Which account speaks for which companion in Messages (service role only; ADR-0015). */
  COMPANION_SEATS: 'companion_seats',
  /** Devices that asked to be notified, and the key pushes are signed with (service role only; services/push). */
  PUSH_SUBSCRIPTIONS: 'push_subscriptions',
  PUSH_IDENTITY: 'push_identity',
  /** MCP servers a person connected for their bots (service role only; services/connections). */
  BOT_CONNECTIONS: 'bot_connections',
  /** A bot's invite link, and the people who took it (services/companions/shares). */
  BOT_SHARE_LINKS: 'bot_share_links',
  BOT_SHARES: 'bot_shares',
  /** Which entities the Cat or a bot made, and which bot (service role only; services/provenance). */
  ENTITY_PROVENANCE: 'entity_provenance',
  CONVERSATION_DETAILS: 'conversation_details',

  // Entity Tables (for direct access when not using entity-registry)
  USER_ASSETS: 'assets',
  AI_ASSISTANTS: 'ai_assistants',

  // Cat nudges
  USER_NUDGES: 'user_nudges',

  // Search / embeddings
  CONTENT_EMBEDDINGS: 'content_embeddings',
  MATCH_INTRODUCTIONS: 'match_introductions',

  // Collaboration
  PROJECT_ROLES: 'project_roles',
  EVENT_ROLES: 'event_roles',
  EVENT_MANAGERS: 'event_managers',
  EVENT_ATTENDEES: 'event_attendees',
  EVENT_PAYOUTS: 'event_payouts',

  // Plans
  USER_PLANS: 'user_plans',

  // Solon governance (platform allocation policies)
  ALLOCATION_POLICIES: 'allocation_policies',

  // Civic split — a person's declared split of their public contribution
  // between locality / region / nation (src/config/civic-split.ts).
  CIVIC_SPLITS: 'civic_splits',
  CIVIC_SPLITS_PUBLIC: 'civic_splits_public',
  MONEY_ROUTES: 'money_routes',
  SOLON_TRUSTED_KEYS: 'solon_trusted_keys',

  // OAuth provider ("Login with OrangeCat")
  OAUTH_CLIENTS: 'oauth_clients',
  OAUTH_AUTH_CODES: 'oauth_auth_codes',
  OAUTH_REFRESH_TOKENS: 'oauth_refresh_tokens',
  OAUTH_USER_GRANTS: 'oauth_user_grants',
  OAUTH_SIGN_INS: 'oauth_sign_ins',
} as const;

// Timeline tables shorthand (for backward compatibility with timeline services)
export const TIMELINE_TABLES = {
  EVENTS: DATABASE_TABLES.TIMELINE_EVENTS,
  EVENT_STATS: DATABASE_TABLES.TIMELINE_EVENT_STATS,
  EVENT_VISIBILITY: DATABASE_TABLES.TIMELINE_EVENT_VISIBILITY,
  COMMENTS: DATABASE_TABLES.TIMELINE_COMMENTS,
  LIKES: DATABASE_TABLES.TIMELINE_LIKES,
  DISLIKES: DATABASE_TABLES.TIMELINE_DISLIKES,
  ENRICHED_EVENTS: DATABASE_TABLES.ENRICHED_TIMELINE_EVENTS,
  ENRICHED_VIEW: DATABASE_TABLES.ENRICHED_TIMELINE_EVENTS,
  COMMUNITY: DATABASE_TABLES.COMMUNITY_TIMELINE,
  COMMUNITY_VIEW: DATABASE_TABLES.COMMUNITY_TIMELINE,
} as const;

/**
 * Supabase Storage Bucket Names
 *
 * SSOT for all storage bucket identifiers. Use these instead of
 * hardcoded strings in supabase.storage.from('...') calls.
 */
export const STORAGE_BUCKETS = {
  AVATARS: 'avatars',
  BANNERS: 'banners',
  PROJECT_MEDIA: 'project-media',
  PROOFS: 'proofs',
  DOCUMENTS: 'documents',
  /** Private. Files on direct messages; only signed URLs the server issues reach it. */
  MESSAGE_ATTACHMENTS: 'message-attachments',
} as const;

/**
 * The public read surface of `profiles`, for any client that can run as `anon`.
 *
 * `anon` holds no SELECT grant on profiles.email / .phone / .contact_email
 * (migration 20260917120100_anon_cannot_read_the_private_columns_of_a_profile),
 * so `select('*')` on the profiles TABLE fails with permission-denied for a
 * logged-out visitor. This view carries the same row without the account email,
 * and with phone / contact_email / website / social_links already nulled when
 * the owner listed them in privacy_settings.hidden_fields.
 *
 * Read this from any path an unauthenticated visitor can reach, and from any
 * path that reads SOMEBODY ELSE'S profile — no client role can read the private
 * columns of another user's row any more. For the caller's own row, read
 * OWN_PROFILE_VIEW.
 */
export const PUBLIC_PROFILES_VIEW = 'public_profiles';

/**
 * The caller's OWN profile row, private columns included.
 *
 * Neither client role holds SELECT on profiles.email / .phone / .contact_email
 * (migration 20260917120100 for `anon`, 20260917163100 for `authenticated`), so
 * `select('*')` on the profiles TABLE fails for a signed-in user too. Column
 * privileges are granted to a ROLE and every signed-in user is the same role,
 * `authenticated`, so no grant can mean "your own row" — this view is that,
 * scoped in SQL by `auth.uid()`.
 *
 * It returns at most one row, always the caller's, and nothing at all when
 * there is no session. Read it wherever a signed-in user needs their own
 * private fields — the Info tab, the profile editor, the account export.
 *
 * Writes still go to the TABLE, where RLS `profiles_update_own` enforces the
 * same ownership rule. What a write may no longer do is RETURN the private
 * columns (`.select()` after an update is `RETURNING *`, which needs SELECT on
 * every column returned), so persist to the table and read the result back
 * from here.
 */
export const OWN_PROFILE_VIEW = 'own_profile';

/**
 * The `profiles` columns no client role may read off the TABLE.
 *
 * SSOT for the code side of two grant migrations — 20260917120100 (`anon`) and
 * 20260917163100 (`authenticated`) — each of which revokes table-level SELECT
 * and grants back every column except these. `__tests__/unit/profiles/
 * profile-column-grant-drift.test.ts` fails if this list and the SQL disagree.
 *
 * Reading any of these from `profiles` with a browser or cookie client fails
 * with 42501. Read them from OWN_PROFILE_VIEW (your own row) or, where the
 * owner published them, from PUBLIC_PROFILES_VIEW, which applies their hide
 * list. Server code holding the service-role client is unaffected.
 */
export const PRIVATE_PROFILE_COLUMNS = ['email', 'phone', 'contact_email'] as const;

/**
 * Every wallets column EXCEPT the write-only secret `nwc_connection_uri`.
 *
 * Client roles have a column-level SELECT grant for exactly this list
 * (migration 20260802120000_wallets_select_lockdown) — `select('*')` on the
 * wallets table therefore fails with permission-denied for anon/authenticated.
 * Use this constant wherever a non-service-role client selects wallet rows.
 */
export const WALLET_CLIENT_COLUMNS =
  'id, profile_id, project_id, user_id, label, description, address_or_xpub, ' +
  'wallet_type, category, category_icon, behavior_type, budget_amount, ' +
  'budget_period, goal_amount, goal_currency, goal_deadline, balance_btc, ' +
  'balance_updated_at, is_active, display_order, is_primary, created_at, ' +
  'updated_at, lightning_address, next_derivation_index, open_accounting';
