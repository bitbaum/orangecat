/**
 * API_ROUTES — SSOT for all internal API endpoint paths.
 * Mirrors the ROUTES pattern from src/config/routes.ts (which covers frontend paths).
 * Use these constants in fetch() calls instead of hardcoded strings.
 */
import { ENTITY_REGISTRY } from '@/config/entity-registry';

export const API_ROUTES = {
  /** Browser-side crash reports (see lib/errors/report-client-error). */
  CLIENT_ERRORS: '/api/client-errors',
  /** Public pictures on the public media bucket (src/lib/media). */
  MEDIA: {
    /** POST {bucket, path}: copy a just-uploaded public picture there. */
    MIRROR: '/api/media/mirror',
    /** GET with the image optimizer's query: redirect to R2, or to the optimizer. */
    OBJECT: '/api/media/object',
  },
  /** OrangeCat's MCP server — AI apps connect here (see services/mcp). */
  MCP: '/api/mcp',
  CAT: {
    CHAT: '/api/cat/chat',
    /** What waits for the person's yes, from the Cat and their bots. */
    WAITING: '/api/cat/waiting',
    /** One answer for a visitor with no account (the home page's door). */
    FIRST_ANSWER: '/api/cat/first-answer',
    PREPARE: '/api/cat/prepare',
    LOCAL_COMPLETE: '/api/cat/local-complete',
    TRANSCRIBE: '/api/cat/transcribe',
    SUGGESTIONS: '/api/cat/suggestions',
    HISTORY: '/api/cat/history',
    CONTEXT: '/api/cat/context',
    CONNECTIONS: '/api/cat/connections',
    TRACK_RECORD: '/api/cat/track-record',
    PERMISSIONS: '/api/cat/permissions',
    ACTIONS: '/api/cat/actions',
    QUOTA: '/api/cat/quota',
    CREDITS: '/api/cat/credits',
    CREDITS_TOPUP: '/api/cat/credits/topup',
    MEMORIES: '/api/cat/memories',
    OFFERINGS: '/api/cat/offerings',
    MEMORIES_IMPORT: '/api/cat/memories/import',
    INTERESTS: '/api/cat/interests',
    DIAGNOSE: '/api/cat/diagnose',
    CAPACITY: '/api/cat/capacity',
    USAGE: '/api/cat/usage',
    NUDGES: '/api/cat/nudges',
    CONVERSATIONS: '/api/cat/conversations',
    CONVERSATION: (id: string) => `/api/cat/conversations/${id}`,
    OFFERS_FROM_TEXT: '/api/cat/offers-from-text',
    ATTACHMENTS: '/api/cat/attachments',
    ATTACHMENT: (path: string) => `/api/cat/attachments?path=${encodeURIComponent(path)}`,
  },
  SEARCH: {
    /** Everything public, typo-tolerant and ranked: ⌘K and Discover. */
    FIND: '/api/search',
    LOG: '/api/search/log',
  },
  /** Everything the signed-in person made or joined (My things). */
  THINGS: '/api/things',
  /** GET: everything that waits for the signed-in person. POST: read their projects' sources again (once a day each). */
  NEEDS_YOU: '/api/needs-you',
  /** POST: the seller marks a paid order as sent. */
  ORDER_SENT: (id: string) => `/api/orders/${id}/sent`,
  /** People the signed-in person can pay or ask: their circle first, then everyone with a handle. */
  PEOPLE: '/api/people',
  // Public feedback + Ask Cat (no auth required)
  FEEDBACK: '/api/feedback',
  /** Is this pay-link name free to claim? `?name=` */
  PAY_NAME: '/api/pay/name',
  NEWSLETTER_SUBSCRIBE: '/api/newsletter/subscribe',
  INTEGRATION_KEYS: {
    BASE: '/api/integration-keys',
    BY_ID: (id: string) => `/api/integration-keys/${id}`,
  },
  /** Apps that signed in with OrangeCat on the person's behalf (OAuth grants). */
  CONNECTED_APPS: {
    BASE: '/api/connected-apps',
    BY_CLIENT: (clientId: string) => `/api/connected-apps/${encodeURIComponent(clientId)}`,
    SIGN_IN: (id: string) => `/api/connected-apps/sign-ins/${encodeURIComponent(id)}`,
  },
  WEBHOOK_ENDPOINTS: {
    BASE: '/api/webhook-endpoints',
    BY_ID: (id: string) => `/api/webhook-endpoints/${id}`,
    DELIVERIES: (id: string) => `/api/webhook-endpoints/${id}/deliveries`,
    DELIVERY_REPLAY: (id: string, deliveryId: string) =>
      `/api/webhook-endpoints/${id}/deliveries/${deliveryId}/replay`,
  },
  DISCOVER: {
    COUNTS: '/api/discover/counts',
  },
  MESSAGES: {
    BASE: '/api/messages',
    CONVERSATION: (id: string) => `/api/messages/${id}`,
    CONVERSATION_READ: (id: string) => `/api/messages/${id}/read`,
    CONVERSATION_SUMMARY: (id: string) => `/api/messages/${id}/summary`,
    /** GET ?q=: the messages of a conversation that hold these words. */
    CONVERSATION_SEARCH: (id: string) => `/api/messages/${id}/search`,
    EDIT: (id: string) => `/api/messages/edit/${encodeURIComponent(id)}`,
    OPEN: '/api/messages/open',
    SELF: '/api/messages/self',
    ACTORS: '/api/messages/actors',
    BULK_CONVERSATIONS: '/api/messages/bulk-conversations',
    BULK_DELETE: '/api/messages/bulk-delete',
    UNREAD_COUNT: '/api/messages/unread-count',
    /** PUT: put the caller's emoji on a message, or take it off. */
    REACTIONS: '/api/messages/reactions',
    /** POST: start an upload. GET: how much the caller has stored. */
    ATTACHMENTS: '/api/messages/attachments',
    /** GET: redirects a participant to a short-lived link to the file. */
    ATTACHMENT: (id: string) => `/api/messages/attachments/${encodeURIComponent(id)}`,
    /** POST {conversationIds}: the caller's device received these conversations. */
    DELIVERED: '/api/messages/delivered',
    /** PATCH {pinned?, muted?}: the caller's own settings for a conversation. */
    SETTINGS: (id: string) => `/api/messages/${encodeURIComponent(id)}/settings`,
    /** POST {messageId, conversationIds}: forward a copy to these conversations. */
    FORWARD: '/api/messages/forward',
    /** POST {messageId}: delete a message for the caller only. */
    HIDE: '/api/messages/hide',
    /** GET: who received and read the caller's message, and when. */
    RECEIPTS: (id: string) => `/api/messages/receipts/${encodeURIComponent(id)}`,
    /** GET: what a message said before each edit. */
    EDITS: (id: string) => `/api/messages/edits/${encodeURIComponent(id)}`,
    /** POST: the words of a voice message, made once and kept. */
    ATTACHMENT_TRANSCRIPT: (id: string) =>
      `/api/messages/attachments/${encodeURIComponent(id)}/transcript`,
  },
  WALLETS: {
    BASE: ENTITY_REGISTRY['wallet'].apiEndpoint,
    ENTITY_VISIBILITY: '/api/wallets/entity-visibility',
    RECEIVE_STATUS: '/api/wallets/receive-status',
    /** "Can this actually be paid?" — a real probe, not a shape check. */
    VERIFY: '/api/wallets/verify',
    /** Owner-only on-chain history. Server-side: mempool.space must not be
     *  called from a browser — that leaks the viewer's IP and the owner's
     *  addresses to a third party. */
    TRANSACTIONS: (id: string) => `/api/wallets/${id}/transactions`,
    /** The owner's note on a transaction — what the number was for. */
    NOTES: (id: string) => `/api/wallets/${id}/notes`,
  },
  ENTITY_WALLETS: '/api/entity-wallets',
  /** What Bitcoin costs — our own origin, so no third-party call from a browser. */
  RATES: '/api/rates',
  VOICE: {
    /** One spoken sentence → which thing they meant to create. */
    INTENT: '/api/voice/intent',
    /** Is there a live call to offer this person (their own key), and what does it cost. */
    LIVE: '/api/voice/live',
  },
  RECEIVE: {
    REQUEST: '/api/receive/request',
  },
  SEND: '/api/send',
  GIFTS: {
    BASE: '/api/gifts',
    BY_ID: (id: string) => `/api/gifts/${id}`,
  },
  MATCHING: {
    BASE: '/api/matching',
    /** What is being added on top for one project; readable by anybody. */
    FOR_PROJECT: (projectId: string) => `/api/projects/${projectId}/matching`,
  },
  BARTER: {
    BASE: '/api/barter',
    BY_ID: (id: string) => `/api/barter/${id}`,
    DELIVERY: (id: string, deliveryId: string) => `/api/barter/${id}/deliveries/${deliveryId}`,
  },
  PAYMENT_REQUESTS: {
    BASE: '/api/payment-requests',
    BY_ID: (id: string) => `/api/payment-requests/${id}`,
  },
  /** Ways the signed-in person is paid other than Bitcoin — Twint, PayPal, a bank. */
  PAYMENT_METHODS: {
    BASE: '/api/payment-methods',
    BY_ID: (id: string) => `/api/payment-methods/${id}`,
  },
  NOTIFICATIONS: {
    BASE: '/api/notifications',
    UNREAD: '/api/notifications/unread',
    READ: '/api/notifications/read',
    CLEAR_READ: '/api/notifications?clear=read',
    PREFERENCES: '/api/notifications/preferences',
  },
  PROFILES: {
    BASE: '/api/profiles',
    // NOTE: no /api/profiles/[id] route exists — single-profile fetch goes
    // through /api/profile/[identifier] (see API_ROUTES.PROFILE).
    PROJECTS: (id: string) => `/api/profiles/${id}/projects`,
    ENTITIES: (id: string, entityType: string) => `/api/profiles/${id}/entities/${entityType}`,
    WISHLIST_TIERS: (id: string) => `/api/profiles/${id}/wishlist-tiers`,
  },
  RESEARCH: ENTITY_REGISTRY['research'].apiEndpoint,
  RESEARCH_REVIEWS: (id: string) => `${ENTITY_REGISTRY['research'].apiEndpoint}/${id}/reviews`,
  RESEARCH_NOSTR: (id: string) => `${ENTITY_REGISTRY['research'].apiEndpoint}/${id}/nostr`,
  SOCIAL: {
    FOLLOW: '/api/social/follow',
    UNFOLLOW: '/api/social/unfollow',
    FOLLOWING: (id: string) => `/api/social/following/${id}`,
    // "Do I follow X" — one indexed lookup. Deliberately NOT answered by
    // paging FOLLOWING: that list is capped at DEFAULT_PAGE_SIZE, so the
    // answer silently goes wrong past 20 follows.
    FOLLOW_STATUS: (id: string) => `/api/social/follow-status/${id}`,
    FOLLOWERS: (id: string) => `/api/social/followers/${id}`,
  },
  /** The person's own calendar (services/planner). */
  CALENDAR: {
    BASE: '/api/calendar',
    BY_ID: (id: string) => `/api/calendar/${id}`,
    /** Other calendars linked by their iCal address: GET list, POST link. */
    LINKED: '/api/calendar/linked',
    LINKED_BY_ID: (id: string) => `/api/calendar/linked/${id}`,
    /** The person's own calendar as a link: GET, POST make anew, DELETE stop. */
    SHARE: '/api/calendar/share',
    /** The feed a calendar app subscribes to (no sign-in; the secret is the key). */
    FEED: (token: string) => `/api/calendar/feed/${token}.ics`,
  },
  /** The person's own to-do list, as the planner pages use it (services/planner). */
  PLANNER_TASKS: {
    BASE: '/api/planner/tasks',
    BY_ID: (id: string) => `/api/planner/tasks/${id}`,
    /** POST ticks it off, DELETE takes the tick back. */
    DONE: (id: string) => `/api/planner/tasks/${id}/done`,
    /** Say yes or no to somebody who asked you to do it. */
    ANSWER: (id: string) => `/api/planner/tasks/${id}/answer`,
    /** Hand one of your own tasks to one of your own bots. */
    DELEGATE: (id: string) => `/api/planner/tasks/${id}/delegate`,
    /** Ask one of your bots which of your open to-dos it can take. */
    OFFER: '/api/planner/tasks/offer',
    /** GET: your Loki projects to choose from; POST { project }: send it there. */
    LOKI: (id: string) => `/api/planner/tasks/${id}/loki`,
    /** POST puts photos and text files on it, DELETE takes one thing off. */
    ATTACHMENTS: (id: string) => `/api/planner/tasks/${id}/attachments`,
    /** One of your own task files, as a short-lived signed URL. */
    FILE: (path: string) => `/api/planner/tasks/files?path=${encodeURIComponent(path)}`,
    /** GET: free times for it; POST { start, zone }: put it in the calendar. */
    WHEN: (id: string) => `/api/planner/tasks/${id}/when`,
  },
  /** To-dos that prepare for a calendar entry, suggested, not saved. */
  PLANNER_PREPARE: '/api/planner/prepare',
  TASKS: {
    BASE: '/api/tasks',
    BY_ID: (id: string) => `/api/tasks/${id}`,
    COMPLETE: (id: string) => `/api/tasks/${id}/complete`,
    ATTENTION: (id: string) => `/api/tasks/${id}/attention`,
    REQUEST: (id: string) => `/api/tasks/${id}/request`,
    ANALYTICS: '/api/task-analytics',
  },
  /** "I need A, it costs B" → a priced plan (see domain/raise). */
  RAISE: {
    PLAN: '/api/raise/plan',
  },
  /** Public Fund / Lend / Invest rails for a product (see services/capital). */
  CAPITAL: (slug: string) => `/api/capital/${slug}`,
  AI: {
    FORM_PREFILL: '/api/ai/form-prefill',
    IMAGES_GENERATE: '/api/ai/images/generate',
    IMAGES_SUGGEST: '/api/ai/images/suggest',
    WRITING: {
      TOPICS: '/api/ai/writing/topics',
      DRAFT: '/api/ai/writing/draft',
      REVISE: '/api/ai/writing/revise',
      COMPOSE: '/api/ai/writing/compose',
      DISCUSS: '/api/ai/writing/discuss',
    },
  },
  ARTICLES: {
    INVITE: '/api/articles/invite',
    INVITE_NOTES: '/api/articles/invite/notes',
  },
  AUTH: {
    CALLBACK: '/api/auth/callback',
    VERIFY_CAPTCHA: '/api/auth/verify-captcha',
    OAUTH_PROVIDERS: '/api/auth/oauth-providers',
    EMAIL_CODE: '/api/auth/email-code',
    /** Catbot's desktop app signing in through the browser. */
    DESKTOP_GRANT: '/api/auth/desktop/grant',
    DESKTOP_EXCHANGE: '/api/auth/desktop/exchange',
    /** Revoke the OAuth refresh tokens every connected app holds for the caller. */
    SIGNOUT_EVERYWHERE: '/api/auth/signout-everywhere',
    /** Whether the auth server has passkeys switched on (public fact). */
    PASSKEYS_AVAILABLE: '/api/auth/passkeys/available',
  },
  DOCUMENTS: {
    BASE: ENTITY_REGISTRY['document'].apiEndpoint,
    BY_ID: (id: string) => `${ENTITY_REGISTRY['document'].apiEndpoint}/${id}`,
    EXTRACT: `${ENTITY_REGISTRY['document'].apiEndpoint}/extract`,
  },
  WISHLISTS: {
    BASE: ENTITY_REGISTRY['wishlist'].apiEndpoint,
    ITEMS: (wishlistId: string) => `${ENTITY_REGISTRY['wishlist'].apiEndpoint}/${wishlistId}/items`,
    PROOFS: `${ENTITY_REGISTRY['wishlist'].apiEndpoint}/proofs`,
    FEEDBACK: `${ENTITY_REGISTRY['wishlist'].apiEndpoint}/feedback`,
    ITEM_PROOFS: (itemId: string) =>
      `${ENTITY_REGISTRY['wishlist'].apiEndpoint}/items/${itemId}/proofs`,
  },
  ENTITIES: {
    STATUS: (entityType: string, id: string) => `/api/entities/${entityType}/${id}/status`,
  },
  USER: {
    API_KEYS: '/api/user/api-keys',
    API_KEYS_ELSEWHERE: '/api/user/api-keys/elsewhere',
    AVAILABLE_MODELS: '/api/user/available-models',
    STATS: '/api/users/me/stats',
  },
  PAYMENTS: {
    BASE: '/api/payments',
    BY_ID: (id: string) => `/api/payments/${id}`,
    RECEIVE_INFO: '/api/payments/receive-info',
    RECIPIENT_CONFIRMATIONS: '/api/payments/recipient-confirmations',
    CAN_RECEIVE: '/api/payments/can-receive',
    /** "I've paid", in Twint, PayPal, a bank or another app. */
    DIRECT: '/api/payments/direct',
    /** A fixed-price purchase without an account: the invoice and its order. */
    PUBLIC_PURCHASE: '/api/v1/payments/public/purchase',
  },
  TIPS: {
    RECEIVE_INFO: '/api/tips/receive-info',
    INVOICE: '/api/tips/invoice',
    STATUS: '/api/tips/status',
    /** Pay an invoice this page minted from the signed-in payer's own wallet. */
    PAY: '/api/tips/pay',
  },
  INTEGRATIONS: {
    LOKI_BUILD_INTENTS: '/api/integrations/loki/build-intents',
    /** Loki hands over a message from the person's linked Telegram chat — signed. */
    LOKI_TELEGRAM_INBOUND: '/api/integrations/loki/telegram-inbound',
    /** Loki says how a run stands. Signed. */
    LOKI_RUN_UPDATE: '/api/integrations/loki/run-update',
    /** DELETE disconnects GitHub from Cat. */
    GITHUB: '/api/integrations/github',
    /** GET (full-page) starts the GitHub App authorisation. */
    GITHUB_CONNECT: '/api/integrations/github/connect',
    /** Where GitHub returns the person (the GitHub App's callback URL). */
    GITHUB_CALLBACK: '/api/integrations/github/callback',
    /** DELETE disconnects the Google account. */
    GOOGLE: '/api/integrations/google',
    /** GET (full-page) starts Google's consent for mail and calendar, read-only. */
    GOOGLE_CONNECT: '/api/integrations/google/connect',
    /** Where Google returns the person (the OAuth client's redirect URI). */
    GOOGLE_CALLBACK: '/api/integrations/google/callback',
  },
  LNURLP: {
    CALLBACK: (username: string) => `/api/lnurlp/${encodeURIComponent(username)}/callback`,
  },
  PROJECTS: {
    BASE: ENTITY_REGISTRY['project'].apiEndpoint,
    BY_ID: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}`,
    STATUS: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/status`,
    REFRESH_BALANCE: (id: string) =>
      `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/refresh-balance`,
    UPDATES: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/updates`,
    FAVORITE: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/favorite`,
    FAVORITES: `${ENTITY_REGISTRY['project'].apiEndpoint}/favorites`,
    /** Fund together or not at all: POST starts, DELETE calls it off. */
    TOGETHER: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/together`,
    /** PUT joins or changes the sum, DELETE steps back (?promise=<id>: the owner takes one out). */
    TOGETHER_PROMISE: (id: string) =>
      `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/together/promise`,
    /** GET: where the page stands against its source. PUT: save what the owner accepted. */
    SOURCE: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/source`,
    /** POST: read the source and propose text (asks a model). */
    SOURCE_COMPARE: (id: string) =>
      `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/source/compare`,
    ROOM: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/room`,
    ROOM_LINKS: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/room/links`,
    ROOM_DECK: (id: string) => `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/room/deck`,
    ROOM_LINK: (id: string, linkId: string) =>
      `${ENTITY_REGISTRY['project'].apiEndpoint}/${id}/room/links/${linkId}`,
  },
  PROJECT_ROLES: {
    BASE: '/api/project-roles',
    BY_ID: (id: string) => `/api/project-roles/${id}`,
  },
  LOANS: {
    BASE: ENTITY_REGISTRY['loan'].apiEndpoint,
    BY_ID: (id: string) => `${ENTITY_REGISTRY['loan'].apiEndpoint}/${id}`,
    OFFERS: `${ENTITY_REGISTRY['loan'].apiEndpoint}/offers`,
    OFFER_BY_ID: (id: string) => `${ENTITY_REGISTRY['loan'].apiEndpoint}/offers/${id}`,
    OFFER_RESPOND: (id: string) => `${ENTITY_REGISTRY['loan'].apiEndpoint}/offers/${id}/respond`,
    REPAY: (id: string) => `${ENTITY_REGISTRY['loan'].apiEndpoint}/${id}/repay`,
    COLLATERAL: '/api/loan-collateral',
  },
  PROFILE: '/api/profile',
  EVENTS: {
    NEARBY: `${ENTITY_REGISTRY['event'].apiEndpoint}/nearby`,
    TICKET: (eventId: string) => `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/ticket`,
    /** A paid ticket without an account: name in, Bitcoin invoice out. */
    TICKET_PURCHASE: (eventId: string) =>
      `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/ticket/purchase`,
    CHECK_IN: (eventId: string) => `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/check-in`,
    ROLES: (eventId: string) => `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/roles`,
    MANAGERS: (eventId: string) => `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/managers`,
    ROLE: (roleId: string) => `/api/event-roles/${roleId}`,
    PAY_CREW: (roleId: string) => `/api/event-roles/${roleId}/pay`,
    /** The organizer says whether a payment that could not be confirmed arrived. */
    PAYOUT_OUTCOME: (payoutId: string) => `/api/event-payouts/${payoutId}/outcome`,
    REFUNDS: (eventId: string) => `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/refunds`,
    /** The event as an .ics file — what "Add to calendar" opens. */
    CALENDAR: (eventId: string) => `${ENTITY_REGISTRY['event'].apiEndpoint}/${eventId}/calendar`,
    /** Venue pages the signed-in person can list events at. */
    MY_PLACES: '/api/places/mine',
  },
  GROUPS: {
    BASE: ENTITY_REGISTRY['group'].apiEndpoint,
    EVENTS: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/events`,
    PROPOSALS: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/proposals`,
    PROPOSAL: (slug: string, id: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/proposals/${id}`,
    PROPOSAL_VOTES: (slug: string, id: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/proposals/${id}/votes`,
    PROPOSAL_VOTE: (slug: string, id: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/proposals/${id}/vote`,
    PROPOSAL_ACTIVATE: (slug: string, id: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/proposals/${id}/activate`,
    WALLETS: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/wallets`,
    WALLET_REFRESH: (slug: string, walletId: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/wallets/${walletId}/refresh`,
    ACTIVITIES: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/activities`,
    INVITATIONS: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/invitations`,
    JOIN: (token: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/join/${encodeURIComponent(token)}`,
    TRANSFER_FOUNDER: (slug: string) =>
      `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/transfer-founder`,
    AI_POOL: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/ai-pool`,
    SAVINGS: (slug: string) => `${ENTITY_REGISTRY['group'].apiEndpoint}/${slug}/savings`,
    SAVINGS_BY_ID: (id: string) => `/api/savings/${id}`,
  },
  /** Answer (POST {action}) or revoke (DELETE) one group invitation. */
  INVITATION: (id: string) => `/api/invitations/${id}`,
  JOBS: '/api/jobs',
  ACCOUNT_EXPORT: '/api/account/export',
  DELETE_USER: '/api/delete-user',
  /** The identities one person holds (ADR-0014): list, create, switch, delete. */
  IDENTITIES: {
    BASE: '/api/identities',
    SWITCH: '/api/identities/switch',
    BY_ID: (id: string) => `/api/identities/${id}`,
    /** Offer (POST) or withdraw (DELETE) a hand-over of one identity. */
    HANDOVER: (id: string) => `/api/identities/${id}/handover`,
    /** Accept a hand-over link. No session needed: the link is the credential. */
    HANDOVER_ACCEPT: '/api/identities/handover/accept',
    /** GET: the caller's Workshop, if they have one. POST: open it (made the first time). */
    WORKSHOP: '/api/identities/workshop',
  },
  /** Whether the caller runs OrangeCat, so the account menu can offer /manage. */
  MANAGE_ME: '/api/manage/me',
  HEALTH: '/api/health',
  WAITLIST: '/api/waitlist',
  /** Web push: this site's public key, and this device's yes or no. */
  PUSH: {
    SUBSCRIPTION: '/api/push/subscription',
  },
  /** A person's own connections: MCP servers their bots may use. */
  CONNECTIONS: {
    BASE: '/api/connections',
    ONE: (id: string) => `/api/connections/${id}`,
    /** Where a server sends the person back after they signed in there. */
    SIGN_IN_CALLBACK: '/api/connections/sign-in/callback',
  },
  AI_ASSISTANTS: {
    BASE: ENTITY_REGISTRY['ai_assistant'].apiEndpoint,
    BY_ID: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}`,
    CONVERSATIONS: (id: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/conversations`,
    CONVERSATION: (assistantId: string, conversationId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${assistantId}/conversations/${conversationId}`,
    CONVERSATION_MESSAGES: (assistantId: string, conversationId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${assistantId}/conversations/${conversationId}/messages`,
    CLONE: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/clone`,
    /** Open a live call with the person's own bot, on their own key. */
    LIVE_CALL: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/live-call`,
    /** A line said in a live call, kept in the conversation. */
    SPOKEN: (assistantId: string, conversationId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${assistantId}/conversations/${conversationId}/spoken`,
    MEMORIES: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/memories`,
    /** The bot's routine: when it writes first, and what it is asked. */
    ROUTINE: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/routine`,
    HANDS: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/hands`,
    /** The bot's picture by itself: a disc, an upload or one made from words. */
    PICTURE: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/picture`,
    /** The photos, files and links from the caller's chats with this bot. */
    LIBRARY: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/library`,
    /** The caller's own rules for their bots, and their time zone. */
    RULES: `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rules`,
    /** The models this person can choose for a bot's chat (their own key's list). */
    MODELS: `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/models`,
    /** A bot's invite link and the people who took it (its owner); leaving a bot shared with you. */
    SHARE: (id: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/${id}/share`,
    /** What an invite link leads to, and taking it. */
    JOIN: `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/join`,
    /** The talk home (companions, group chats, fleet bots in one list) and a companion made in a minute. */
    TALK: `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/talk`,
    /** Group chats between the person and two to six companions. */
    ROOMS: `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rooms`,
    ROOM: (roomId: string) => `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rooms/${roomId}`,
    ROOM_MESSAGES: (roomId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rooms/${roomId}/messages`,
    ROOM_TURN: (roomId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rooms/${roomId}/turn`,
    ROOM_MEMBERS: (roomId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rooms/${roomId}/members`,
    ROOM_MEMBER: (roomId: string, memberId: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/rooms/${roomId}/members/${memberId}`,
    /** The fleet's own bots that can sit in a room, and a line from one of them. */
    FLEET: `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/fleet`,
    FLEET_MARK: (slug: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/fleet/${slug}/mark`,
    FLEET_ASK: (slug: string) =>
      `${ENTITY_REGISTRY['ai_assistant'].apiEndpoint}/fleet/${encodeURIComponent(slug)}/ask`,
  },
  TRANSACTIONS: '/api/transactions',
  BOOKINGS: {
    BASE: '/api/bookings',
    BY_ID: (id: string) => `/api/bookings/${id}`,
    RECEIVE_INFO: (id: string) => `/api/bookings/${id}/receive-info`,
    /** The customer pays a booking the provider accepted. */
    PAY: (id: string) => `/api/bookings/${id}/pay`,
    /** The start times a service can really be booked at on one day. */
    SLOTS: '/api/bookings/slots',
  },
  /** The signed-in person's rule for where money paid to them lands. */
  MONEY_ROUTES: '/api/money-routes',
  CIVIC_SPLIT: {
    BASE: '/api/civic-split',
    /** Public: mean split per locality for a country (+ optional region). */
    AGGREGATE: '/api/civic-split/aggregate',
    /** The local fund the locality share routes to, for a place. */
    FUND: '/api/civic-split/fund',
  },
  PROFILE_CLAIMS: {
    BASE: '/api/profile-claims',
    /** Creator-side, addressed by the row id (revoke). */
    BY_ID: (id: string) => `/api/profile-claims/${id}`,
    /**
     * Public side, addressed by the credential. `id` addresses the row for its
     * creator; `token` is what travels in a link — see ADR-0004 D4.
     */
    PREVIEW: (token: string) => `/api/profile-claims/token/${token}`,
    CLAIM: (token: string) => `/api/profile-claims/token/${token}/claim`,
    DECLINE: (token: string) => `/api/profile-claims/token/${token}/decline`,
  },
  /** The answer feedback loop: thumbs under every Cat answer, and the day's transcripts for the fleet's reviewer. */
  CHAT: {
    FEEDBACK: '/api/chat/feedback',
    REVIEW_EXPORT: '/api/chat/review-export',
  },
  /** Reputation (ADR-0010): your deals, reviewing one, and anyone's public track record. */
  DEALS: {
    BASE: '/api/deals',
    REVIEWS: (dealId: string) => `/api/deals/${dealId}/reviews`,
    PROBLEM: (dealId: string) => `/api/deals/${dealId}/problem`,
    PROBLEM_BY_ID: (id: string) => `/api/deal-problems/${id}`,
    TRACK_RECORD: (actorId: string) => `/api/actors/${actorId}/track-record`,
    /** A seller's record for the person about to pay them, with people they know. */
    SELLER_TRUST: (userId: string) => `/api/reputation/seller/${userId}`,
    /** The seller's one reply to a public review about them. */
    REVIEW_REPLY: (reviewId: string) => `/api/deal-reviews/${reviewId}/reply`,
    /** Anyone signed in can report a public review to the operator. */
    REVIEW_REPORT: (reviewId: string) => `/api/deal-reviews/${reviewId}/reports`,
  },
} as const;

/** Download filename served by API_ROUTES.ACCOUNT_EXPORT (and used by its UI button). */
export const ACCOUNT_EXPORT_FILENAME = 'orangecat-account-export.json';
