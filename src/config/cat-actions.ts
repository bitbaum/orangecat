/**
 * My Cat Action Registry
 *
 * Defines all actions My Cat can execute on behalf of users.
 * Each action has permissions, parameters, and execution metadata.
 *
 * Created: 2026-01-21
 * Last Modified: 2026-01-21
 * Last Modified Summary: Initial implementation
 */

import {
  Package,
  Briefcase,
  Rocket,
  Heart,
  Calendar,
  MessageSquare,
  Send,
  Megaphone,
  Users,
  Eye,
  Wallet,
  Settings,
  FileText,
  Bell,
  Building2,
  TrendingUp,
  Coins,
  Gift,
  Bot,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Zap,
  Store,
  type LucideIcon,
  Hammer,
  Landmark,
  BookOpenCheck,
} from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import { RESEARCH_FIELDS } from '@/config/research';
import { RESEARCH_LICENSE_VALUES, REVIEW_VERDICT_VALUES } from '@/config/open-science';
import { getApiEndpoint } from '@/config/entity-registry';
import { EVENT_COVER_SOURCES, EVENT_TYPES } from '@/config/events';
import { ASSET_TYPES } from '@/config/assets';
import { CAUSE_CATEGORIES } from '@/config/causes';
import { CURRENCY_CODES } from '@/config/currencies';
import { INVESTMENT_TYPES } from '@/config/investments';
import { GROUP_LABEL_IDS } from '@/config/group-labels';
import { PROPOSAL_TYPES } from '@/config/proposal-constants';
import { ARTICLE_ACTIONS } from './cat-actions-articles';
import { INVESTOR_ROOM_ACTIONS } from './cat-actions-room';
import { TOGETHER_ACTIONS } from './cat-actions-together';

// ==================== ACTION TYPES ====================

export type ActionCategory =
  | 'entities' // Create/manage products, services, projects, etc.
  | 'communication' // Timeline posts, messages
  | 'payments' // Bitcoin transactions
  | 'organization' // Group/org management
  | 'context'; // Managing My Cat's context
// 'settings' was a category with ZERO actions in it — a switch in the
// permissions UI that governed nothing. Removed from the app (ADR-0006 D5).
// The Postgres enum public.cat_action_category still carries the value; an
// enum value cannot be dropped in place and no row references it, so it is
// left orphaned rather than migrated. Do not add it back without an action.

export type ActionRiskLevel = 'low' | 'medium' | 'high';

interface ActionParameter {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'entity_id' | 'user_id' | 'btc' | 'array' | 'object';
  required: boolean;
  description: string;
  default?: unknown;
}

export interface CatAction {
  id: string;
  name: string;
  /** For the model: when to call this tool and how to report it. Never shown to people. */
  description: string;
  /**
   * For people: one plain sentence on the permissions page. Needed wherever
   * `description` addresses the model ("say SENT", "NOT add_wallet").
   */
  summary?: string;
  category: ActionCategory;
  icon: LucideIcon;
  riskLevel: ActionRiskLevel;
  requiresConfirmation: boolean; // Always ask user before executing
  parameters: ActionParameter[];
  examples: string[]; // Example user requests that trigger this action
  apiEndpoint?: string; // If action calls an API
  enabled: boolean; // Can be disabled globally
}

// ==================== ACTION DEFINITIONS ====================

const CURRENCY_PARAMETER: ActionParameter = {
  name: 'currency',
  type: 'string',
  required: false,
  description: `${CURRENCY_CODES.join('/')} (default: the user's own; never assume BTC)`,
};

export const CAT_ACTIONS: Record<string, CatAction> = {
  ...INVESTOR_ROOM_ACTIONS,
  ...TOGETHER_ACTIONS,
  ...ARTICLE_ACTIONS,
  // ---------- ENTITY ACTIONS ----------

  create_product: {
    id: 'create_product',
    name: 'Create Product',
    description: 'Create a new product listing for sale',
    category: 'entities',
    icon: Package,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Product title' },
      { name: 'description', type: 'string', required: false, description: 'Product description' },
      { name: 'price', type: 'number', required: true, description: 'Price in `currency`' },
      CURRENCY_PARAMETER,
      { name: 'category', type: 'string', required: false, description: 'Product category' },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
    ],
    examples: [
      'Create a product for my ebook, 20 francs',
      'List my consulting package for sale',
      'Set up a product page for my artwork',
    ],
    apiEndpoint: getApiEndpoint('product'),
    enabled: true,
  },

  create_service: {
    id: 'create_service',
    name: 'Create Service',
    description: 'Create a new service offering',
    category: 'entities',
    icon: Briefcase,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Service title' },
      { name: 'description', type: 'string', required: false, description: 'Service description' },
      {
        name: 'hourly_rate',
        type: 'number',
        required: false,
        description: 'Hourly rate in `currency`',
      },
      {
        name: 'fixed_price',
        type: 'number',
        required: false,
        description: 'Fixed price in `currency`',
      },
      CURRENCY_PARAMETER,
      {
        name: 'category',
        type: 'string',
        required: false,
        description: 'e.g. Teaching & Tutoring, Consulting (default: Other)',
      },
      {
        name: 'duration_minutes',
        type: 'number',
        required: false,
        description: 'Service duration',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
    ],
    examples: [
      'Create a consulting service',
      'Offer my design services',
      'Set up a coaching session service',
    ],
    apiEndpoint: getApiEndpoint('service'),
    enabled: true,
  },

  create_project: {
    id: 'create_project',
    name: 'Create Project',
    description:
      'Create a community-funded project with a funding goal. Not for repeats: routine_add.',
    summary: 'Create a project with a funding goal.',
    category: 'entities',
    icon: Rocket,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Project title' },
      { name: 'description', type: 'string', required: false, description: 'Project description' },
      {
        // Optional, like create_project_for_person's: a required goal made the
        // model invent a number to get past validation, against the rule that
        // amounts come only from the user. The handler stores null and the
        // owner sets the goal when they know it.
        name: 'goal_amount',
        type: 'number',
        required: false,
        description: 'Goal in `currency`, ONLY if the user named an amount; never invent one',
      },
      CURRENCY_PARAMETER,
      { name: 'category', type: 'string', required: false, description: 'Project category' },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
    ],
    examples: [
      'Start a funded project',
      'Launch my network state project',
      'Raise 5000 CHF for my book',
    ],
    apiEndpoint: getApiEndpoint('project'),
    enabled: true,
  },

  create_cause: {
    id: 'create_cause',
    name: 'Create Cause',
    description: 'Create an ongoing cause for supporters',
    category: 'entities',
    icon: Heart,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Cause title' },
      { name: 'description', type: 'string', required: false, description: 'Cause description' },
      {
        name: 'category',
        type: 'string',
        required: false,
        description: `One of: ${CAUSE_CATEGORIES.join(', ')} (default: Other)`,
      },
      {
        name: 'goal_amount',
        type: 'number',
        required: false,
        description: 'Goal in `currency`, ONLY if the user named an amount',
      },
      CURRENCY_PARAMETER,
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
    ],
    examples: [
      'Create a cause for Bitcoin education',
      'Start a movement for digital sovereignty',
      'Set up ongoing support for my work',
    ],
    apiEndpoint: getApiEndpoint('cause'),
    enabled: true,
  },

  create_event: {
    id: 'create_event',
    name: 'Create Event',
    description: 'Create an event from one sentence; it is mapped and its crew posted',
    category: 'entities',
    icon: Calendar,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Event title' },
      { name: 'description', type: 'string', required: false, description: 'Event description' },
      {
        name: 'start_date',
        type: 'string',
        required: true,
        description: 'Start as wall-clock time at the venue, ISO without offset: 2026-10-09T22:00',
      },
      {
        name: 'end_date',
        type: 'string',
        required: false,
        description: 'End, same form, when said or obvious',
      },
      {
        name: 'location',
        type: 'string',
        required: false,
        description:
          'Street address or venue and city, as said (mapped); omit when to be announced',
      },
      {
        name: 'venue',
        type: 'string',
        required: false,
        description: 'Name of the place (bar, club, studio) when it has a page the user runs',
      },
      {
        name: 'event_type',
        type: 'string',
        required: false,
        description: `One of: ${EVENT_TYPES.map(t => t.value).join(', ')} (default: meetup)`,
        default: 'meetup',
      },
      {
        name: 'music_genres',
        type: 'array',
        required: false,
        description: 'Music genres people can expect, e.g. ["House", "Disco"]',
      },
      {
        name: 'vibe',
        type: 'string',
        required: false,
        description: 'One line on the feel: crowd, dress, energy',
      },
      {
        name: 'crew',
        type: 'array',
        required: false,
        description:
          'People needed to run it, one per item with a count, e.g. ["1 DJ", "2 bartenders", "sound tech"]',
      },
      {
        name: 'ticket_price',
        type: 'number',
        required: false,
        description: 'Ticket price in `currency`; omit or 0 for free entry',
      },
      {
        name: 'currency',
        type: 'string',
        required: false,
        description: `Currency of ticket_price: ${CURRENCY_CODES.join(', ')} (default: the user's)`,
      },
      {
        name: 'is_free',
        type: 'boolean',
        required: false,
        description: 'Free entry (default: true unless a ticket price is set)',
        default: true,
      },
      {
        name: 'max_attendees',
        type: 'number',
        required: false,
        description: 'How many people fit',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately (when the user says post / publish / make it live)',
        default: false,
      },
      {
        name: 'cover',
        type: 'string',
        required: false,
        description: `Cover picture: ${EVENT_COVER_SOURCES.join(' (the photo they just sent) | ')} (made with their AI key)`,
      },
    ],
    examples: [
      'Create a party at Langstrasse 120, Zürich on Saturday 10pm — house and disco, I need a DJ and 2 bartenders, 20 CHF entry',
      'Set up a Bitcoin meetup next Thursday at 7pm at Hive Zürich',
      'Throw a birthday party on Saturday',
      'Run a ticketed conference in Basel',
      'Organize a community gathering',
    ],
    apiEndpoint: getApiEndpoint('event'),
    enabled: true,
  },

  create_asset: {
    id: 'create_asset',
    name: 'Create Asset',
    description: 'Register a rentable or sellable asset',
    category: 'entities',
    icon: Building2,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Asset title' },
      { name: 'description', type: 'string', required: false, description: 'Asset description' },
      {
        name: 'asset_type',
        type: 'string',
        required: false,
        description: `One of: ${ASSET_TYPES.map(t => t.value).join(', ')} (default: other)`,
      },
      { name: 'location', type: 'string', required: false, description: 'Asset location' },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
    ],
    examples: [
      'Register my rental equipment',
      'List my co-working space',
      'Add my property as an asset',
    ],
    apiEndpoint: getApiEndpoint('asset'),
    enabled: true,
  },

  create_venue: {
    id: 'create_venue',
    name: 'Create a Venue Page',
    description: 'A page for a bar, club or studio; events can then be listed at it',
    category: 'entities',
    icon: Store,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'name', type: 'string', required: true, description: 'Name of the place' },
      { name: 'address', type: 'string', required: true, description: 'Street and town' },
      {
        name: 'owner_name',
        type: 'string',
        required: false,
        description: 'Its owner, ONLY if not the user — they get a link to take it over',
      },
    ],
    examples: [
      'Make a page for my bar, Espresso Bar, Bahnhofstrasse 5, Landquart',
      'Set up Espresso Bar in Landquart for its owner Marco',
    ],
    apiEndpoint: getApiEndpoint('asset'),
    enabled: true,
  },

  create_investment: {
    id: 'create_investment',
    name: 'Create Investment',
    description: 'Create an investment others can put money into',
    category: 'entities',
    icon: TrendingUp,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'title',
        type: 'string',
        required: true,
        description: 'Investment opportunity title',
      },
      {
        name: 'description',
        type: 'string',
        required: true,
        description: 'What the money is for, at least one sentence',
      },
      {
        name: 'investment_type',
        type: 'string',
        required: false,
        description: `One of: ${INVESTMENT_TYPES.map(t => t.value).join(', ')}`,
        default: 'revenue_share',
      },
      {
        name: 'target_amount',
        type: 'number',
        required: true,
        description: 'Funding target in `currency`',
      },
      {
        name: 'minimum_investment',
        type: 'number',
        required: true,
        description: 'Smallest amount one investor can put in, in `currency`; ask, never invent',
      },
      CURRENCY_PARAMETER,
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Open for investment immediately (status: open)',
        default: false,
      },
    ],
    examples: [
      'Create a revenue-share investment for my startup',
      'Set up an equity round for my project',
      'Raise 100000 CHF for my bakery, from 500 CHF each',
    ],
    apiEndpoint: getApiEndpoint('investment'),
    enabled: true,
  },

  create_loan: {
    id: 'create_loan',
    name: 'Create Loan Request',
    description: 'Ask people for a loan',
    category: 'entities',
    icon: Coins,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Loan request title' },
      {
        name: 'description',
        type: 'string',
        required: false,
        description: 'Loan purpose and details',
      },
      {
        name: 'amount',
        type: 'number',
        required: true,
        description: 'Loan amount in `currency`',
      },
      CURRENCY_PARAMETER,
      {
        name: 'interest_rate',
        type: 'number',
        required: false,
        description: 'Desired interest rate as a percentage (e.g., 5 for 5%)',
      },
      {
        name: 'loan_type',
        type: 'string',
        required: false,
        description: 'Type: new_request (default) or existing_refinance',
        default: 'new_request',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
    ],
    examples: [
      'Ask for a loan of 5000 CHF for my oven',
      'Borrow 0.05 BTC for equipment at 5% interest',
      'Refinance my existing loan at a lower rate',
    ],
    apiEndpoint: getApiEndpoint('loan'),
    enabled: true,
  },

  create_research: {
    id: 'create_research',
    name: 'Create Research',
    description: 'Create a decentralized science (DeSci) research entity with Bitcoin funding',
    category: 'entities',
    icon: FileText,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Research title' },
      {
        name: 'description',
        type: 'string',
        required: false,
        description: 'Research description and goals',
      },
      {
        name: 'field',
        type: 'string',
        required: false,
        // Derived, not typed: this used to list "physics", which the table's
        // CHECK rejects (the value is fundamental_physics).
        description: `Research field: ${RESEARCH_FIELDS.map(f => f.value).join(', ')} (default: other)`,
        default: 'other',
      },
      {
        name: 'funding_goal_btc',
        type: 'btc',
        required: false,
        description: 'Funding goal in BTC. Leave out when nobody named one',
      },
      {
        name: 'methodology',
        type: 'string',
        required: false,
        description:
          'Research methodology: experimental, theoretical, computational, empirical, mixed_methods. Leave out when nobody said',
      },
      {
        name: 'lead_researcher',
        type: 'string',
        required: false,
        description: 'A name or a pseudonym (default: the name on their profile)',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
      {
        name: 'license',
        type: 'string',
        required: false,
        description: `Licence for the outputs: ${RESEARCH_LICENSE_VALUES.join(', ')} (default: CC-BY-4.0)`,
        default: 'CC-BY-4.0',
      },
      {
        name: 'output_links',
        type: 'array',
        required: false,
        description:
          'Where the outputs live (preprints, datasets, code): https://, ipfs://, ipns:// or ar:// links',
      },
      {
        name: 'preregistration',
        type: 'string',
        required: false,
        description:
          'Hypothesis and analysis plan, committed before results. It is hashed, timestamped and can never be edited — only include it when the user has written it and agreed to lock it.',
      },
    ],
    examples: [
      'Start a DeSci research project on AI safety',
      'Start an open-science study under CC0 with the code on GitHub',
      'Create a Bitcoin-funded biology research entity',
      'Launch a decentralized science study on climate',
    ],
    apiEndpoint: getApiEndpoint('research'),
    enabled: true,
  },

  review_research: {
    id: 'review_research',
    name: 'Review Research',
    description:
      "Post an open peer review on someone else's research. Public, permanent, hashed; a changed mind is a new review.",
    category: 'entities',
    icon: FileText,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'research_id', type: 'entity_id', required: true, description: 'Research id' },
      {
        name: 'verdict',
        type: 'string',
        required: true,
        description: REVIEW_VERDICT_VALUES.join(', '),
      },
      { name: 'body', type: 'string', required: true, description: 'What was checked and found' },
      { name: 'output_link', type: 'string', required: false, description: 'Output reviewed' },
    ],
    examples: ['Review that soil study: I re-ran the code and it reproduces'],
    enabled: true,
  },

  create_wishlist: {
    id: 'create_wishlist',
    name: 'Create Wishlist',
    description: 'Create a gift registry or wishlist others can fund',
    category: 'entities',
    icon: Gift,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'title',
        type: 'string',
        required: true,
        description: 'Wishlist title (e.g., "My Birthday List")',
      },
      { name: 'description', type: 'string', required: false, description: 'Wishlist description' },
      {
        name: 'type',
        type: 'string',
        required: false,
        description:
          'Wishlist type: general, birthday, wedding, baby_shower, graduation, personal (default: general)',
        default: 'general',
      },
      {
        name: 'visibility',
        type: 'string',
        required: false,
        description: 'public, unlisted (link-only), private (default: unlisted)',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Publish immediately',
        default: false,
      },
      {
        name: 'event_date',
        type: 'string',
        required: false,
        description: 'Optional event date (e.g., birthday or wedding date)',
      },
    ],
    examples: [
      'Create a birthday wishlist',
      'Set up a wedding registry',
      'Make a personal wishlist for my followers',
    ],
    apiEndpoint: getApiEndpoint('wishlist'),
    enabled: true,
  },

  create_ai_assistant: {
    id: 'create_ai_assistant',
    name: 'Create Bot',
    description: 'Build a bot — define its personality, capabilities, and pricing',
    category: 'entities',
    icon: Bot,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'title',
        type: 'string',
        required: true,
        description: 'Assistant name (e.g., "Bitcoin Tax Advisor", "Code Reviewer")',
      },
      {
        name: 'description',
        type: 'string',
        required: false,
        description: 'What the assistant does, who it helps, and how',
      },
      {
        name: 'system_prompt',
        type: 'string',
        required: true,
        description:
          "Core instruction that defines the AI's behavior — the software you're creating",
      },
      {
        name: 'pricing_model',
        type: 'string',
        required: false,
        description:
          'Pricing model: free, per_message, per_token, subscription (default: per_message)',
        default: 'per_message',
      },
      {
        name: 'category',
        type: 'string',
        required: false,
        description:
          'Category: Writing & Content, Code & Development, Customer Support, Education & Tutoring, Business & Consulting, Research & Analysis, Entertainment, Other',
        default: 'Other',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Let other people use it at once; without it only its owner can',
        default: false,
      },
    ],
    examples: [
      'Create a Bitcoin tax advisor bot',
      'Build a code reviewer that charges per message',
      'Launch a free educational assistant about Lightning Network',
    ],
    apiEndpoint: getApiEndpoint('ai_assistant'),
    enabled: true,
  },

  create_circle: {
    id: 'create_circle',
    name: 'Create Circle',
    description: 'Start a lightweight community circle around a shared interest',
    category: 'entities',
    icon: Users,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Circle name' },
      {
        name: 'description',
        type: 'string',
        required: false,
        description: 'What the circle is about',
      },
      { name: 'category', type: 'string', required: false, description: 'Circle category' },
      {
        name: 'visibility',
        type: 'string',
        required: false,
        description: 'public | unlisted | private (default: public)',
        default: 'public',
      },
      {
        name: 'publish',
        type: 'boolean',
        required: false,
        description: 'Make it live immediately',
        default: false,
      },
    ],
    examples: [
      'Start a circle for Zurich makers',
      'Create a community for Bitcoin beginners',
      'Set up an interest circle for ceramics',
    ],
    apiEndpoint: getApiEndpoint('circle'),
    enabled: true,
  },

  /**
   * Commission a real, deployed website from Loki's site factory.
   *
   * `high` risk and always confirmed, and the reason is not that it spends
   * money — it does not. It creates a repository, a public subdomain and a TLS
   * certificate, in the open, under the studio's name. Those are externally
   * visible and cannot be un-spent against the rate limits they consume, which
   * is precisely the shape of thing a user should see named before it happens.
   * The autonomy ladder refuses `auto` for high risk, so this can never become
   * a thing Cat does unattended.
   */
  build_site: {
    id: 'build_site',
    name: 'Build a Website',
    description:
      'Commission Loki to build and deploy a real website on its own subdomain. Queued, not instant: the reply must say a build was STARTED, never that a site is ready.',
    summary:
      'Ask Loki to build and publish a website for you. The build starts when you confirm and takes a while.',
    category: 'entities',
    icon: Hammer,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'slug',
        type: 'string',
        required: true,
        description: 'Subdomain to build on, lowercase letters/digits/hyphens (e.g. "kraftwerk")',
      },
      { name: 'title', type: 'string', required: true, description: 'What the site is called' },
      {
        name: 'kind',
        type: 'string',
        required: false,
        description: 'demo | product | client-site (default: product)',
        default: 'product',
      },
    ],
    examples: [
      'Build me a website for my bakery',
      'Can you make a real site for this project?',
      'Set up a landing page on its own domain',
    ],
    enabled: true,
  },

  /**
   * Write a task once and send it to several of the user's Loki projects —
   * a change that spans repositories (e.g. OrangeCat AND Loki).
   *
   * `high` and always confirmed: it starts AI agents that change code in the
   * user's repositories. The autonomy ladder refuses `auto` for high risk, so
   * Cat never dispatches agents unattended.
   */
  send_task_to_loki: {
    id: 'send_task_to_loki',
    name: 'Send a Task to Loki',
    description:
      'Send one coding task to several Loki projects at once. Dispatched, not done: say SENT. A question is ask_loki.',
    summary: 'Send one coding task to several of your Loki projects at once.',
    category: 'entities',
    icon: Hammer,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'task',
        type: 'string',
        required: true,
        description: 'Verbatim, not summarised',
      },
      {
        name: 'projects',
        type: 'array',
        required: true,
        description: 'Loki project names',
      },
      {
        name: 'builder',
        type: 'string',
        required: false,
        description: '"cloud" = the always-on runner',
      },
      {
        name: 'queue_if_busy',
        type: 'boolean',
        required: false,
        description: 'Queue behind a running session',
      },
      {
        name: 'fresh_session',
        type: 'boolean',
        required: false,
        description: 'Separate session for a one-off',
      },
      {
        name: 'ref',
        type: 'string',
        required: false,
        description: '"todo:<task_id>" when it is one of their to-dos',
      },
    ],
    examples: [
      'Send this to OrangeCat and Loki: make it so I can post prompts in both',
      'Have the agents on solon and loki fix the shared header',
      'Post this task to my orangecat project',
    ],
    enabled: true,
  },

  ask_loki: {
    id: 'ask_loki',
    name: 'Ask Loki',
    description:
      "A question to the user's own Loki (what is live, built, queued), answered as them. Read-only, NOT send_task_to_loki.",
    summary: 'Ask your Loki what is live, built or queued. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'question',
        type: 'string',
        required: true,
        description: 'In their words',
      },
    ],
    examples: [
      'Ask Loki what is live on my sites',
      'What did the agents do on orangecat yesterday?',
      'Is the build for my shop finished?',
    ],
    enabled: true,
  },

  loki_sessions: {
    id: 'loki_sessions',
    name: 'Read Loki Sessions',
    description:
      "Read the user's Loki agent sessions: state, task, run, PR. With project: what its agent last said. Read-only.",
    summary: 'Read what your Loki agents are working on and what they last said. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'project',
        type: 'string',
        required: false,
        description: 'One project, to read its transcript',
      },
    ],
    examples: [
      'What are my Loki sessions doing?',
      'Read what the agent on orangecat answered',
      'Which of my projects is waiting on me in Loki?',
    ],
    enabled: true,
  },

  project_status: {
    id: 'project_status',
    name: 'Read Project Status',
    description:
      "User's Loki projects: work, latest run and PR, inbox, live site up or down. Read-only.",
    summary:
      'Read how your Loki projects are doing: current work, latest run, inbox, and whether the live site is up. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'project', type: 'string', required: false, description: 'Only this one' },
    ],
    examples: ['How are my projects doing?', 'Is anything down?', 'What is orangecat working on?'],
    enabled: true,
  },

  loki_run_status: {
    id: 'loki_run_status',
    name: 'Read a Loki Run',
    description: 'Where one Loki run is: working, PR, merged, live. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'run_id',
        type: 'string',
        required: true,
        description: 'The runId a sent task returned',
      },
    ],
    examples: ['Where is run 70d1a78d?', 'Did that task open a pull request yet?'],
    enabled: true,
  },

  github_read: {
    id: 'github_read',
    name: 'Read GitHub',
    description: 'Connected GitHub: repos, open issues, pulls, a file. Read-only.',
    summary:
      'Read your connected GitHub: your repositories, open issues and pull requests, or a file. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'what', type: 'string', required: true, description: 'repos|issues|pulls|file' },
      { name: 'repo', type: 'string', required: false, description: 'owner/name' },
      { name: 'path', type: 'string', required: false, description: 'File or folder, for file' },
    ],
    examples: ['What is assigned to me on GitHub?', 'Which pull requests are open in loki?'],
    enabled: true,
  },

  gmail_read: {
    id: 'gmail_read',
    name: 'Read Mail',
    description: 'Connected Gmail: search, or one message by id. Read-only.',
    summary: 'Search your connected Gmail and read a message. Read-only: nothing is sent.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'query', type: 'string', required: false, description: 'Gmail search words' },
      { name: 'message_id', type: 'string', required: false, description: 'Read this one' },
    ],
    examples: ['Any mail from the landlord this week?', 'What is unread in my inbox?'],
    enabled: true,
  },

  calendar_read: {
    id: 'calendar_read',
    name: 'Read Calendar',
    description:
      "The user's coming days: own calendar, tasks and reminders due, connected Google calendar. Read-only.",
    summary:
      'Read your coming days: your own calendar, tasks and reminders that fall due, and your Google calendar if you connected it. Read-only.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'days', type: 'number', required: false, description: 'Days ahead, 1 to 62' },
    ],
    examples: ['What is on my calendar this week?', 'What do I have tomorrow?'],
    enabled: true,
  },

  calendar_add: {
    id: 'calendar_add',
    name: 'Add to Calendar',
    description: "Put an entry in the user's own calendar (private to them).",
    summary: 'Put an entry in your own calendar. Only you see it.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'What it is' },
      {
        name: 'start',
        type: 'string',
        required: true,
        description: 'YYYY-MM-DDTHH:MM in their time, or a date alone for all day',
      },
      { name: 'minutes', type: 'number', required: false, description: 'How long' },
      { name: 'location', type: 'string', required: false, description: 'Where' },
      {
        name: 'repeats',
        type: 'string',
        required: false,
        description: 'How often: "every day", "every Monday", "every month"',
      },
    ],
    examples: [
      'Put dentist on Monday at 9 in my calendar',
      'Block Friday afternoon for the tax form',
    ],
    enabled: true,
  },

  calendar_move: {
    id: 'calendar_move',
    name: 'Move in Calendar',
    description:
      'Move or change an own calendar entry, by entry_id. Keeps its length. A repeating one changes as a whole.',
    summary:
      'Change an entry in your own calendar: its time, length, title, place, notes or repeat.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'entry_id',
        type: 'string',
        required: true,
        description: 'From calendar_read, or its title',
      },
      {
        name: 'start',
        type: 'string',
        required: false,
        description: 'New time, as for calendar_add',
      },
      { name: 'minutes', type: 'number', required: false, description: 'New length' },
      { name: 'title', type: 'string', required: false, description: 'New title' },
      { name: 'location', type: 'string', required: false, description: 'New place' },
      { name: 'end', type: 'string', required: false, description: 'New end, or the last day' },
      { name: 'notes', type: 'string', required: false, description: 'New notes' },
      {
        name: 'repeats',
        type: 'string',
        required: false,
        description: 'How often, as for calendar_add; empty for once',
      },
    ],
    examples: ['Move the dentist to 10', 'Reschedule Visit Anja to 7pm'],
    enabled: true,
  },

  calendar_remove: {
    id: 'calendar_remove',
    name: 'Remove from Calendar',
    description: "Remove an entry from the user's own calendar, by its entry_id.",
    summary: 'Take an entry out of your own calendar.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'entry_id', type: 'string', required: true, description: 'From calendar_read' },
      {
        name: 'day',
        type: 'string',
        required: false,
        description: 'YYYY-MM-DD: only this day of a repeating entry. Left out: all of it',
      },
    ],
    examples: ['Take the dentist entry out of my calendar', 'No yoga this Monday'],
    enabled: true,
  },

  tasks_read: {
    id: 'tasks_read',
    name: 'Read To-do List',
    description:
      "The user's open tasks and reminders, with the task_id each change needs. Read-only.",
    summary: 'Read what is open on your to-do list. Read-only.',
    category: 'context',
    icon: FileText,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'page',
        type: 'number',
        required: false,
        description: 'The next page, when the list says there are more',
      },
    ],
    examples: ['What is on my to-do list?', 'What is overdue?'],
    enabled: true,
  },

  routine_add: {
    id: 'routine_add',
    name: 'Add Routine',
    description: 'Repeat on a schedule ("every morning at 8…", "each Monday"). NOT create_project.',
    summary: 'Do something for you on its own at a time of day, and send it to you in Messages.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'instruction', type: 'string', required: true, description: 'What to do each time' },
      { name: 'time', type: 'string', required: true, description: 'HH:MM, their time' },
      { name: 'days', type: 'string', required: false, description: 'daily|weekdays|mon,thu' },
    ],
    examples: [
      'Every morning at 8, send me the weather in Zurich',
      'Each Monday at 9, list my week',
    ],
    enabled: true,
  },

  routine_list: {
    id: 'routine_list',
    name: 'Read Routines',
    description: "The user's routines, with routine_id. Read-only.",
    summary: 'Read the routines your Cat keeps for you. Read-only.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [],
    examples: ['What routines do you run for me?'],
    enabled: true,
  },

  routine_remove: {
    id: 'routine_remove',
    name: 'Remove Routine',
    description: 'Stop a routine by routine_id.',
    summary: 'Stop one of the routines your Cat keeps for you.',
    category: 'context',
    icon: Calendar,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'routine_id', type: 'string', required: true, description: 'From routine_list' },
    ],
    examples: ['Stop the morning weather'],
    enabled: true,
  },

  file_loki_finding: {
    id: 'file_loki_finding',
    name: 'File a Finding in Loki',
    description:
      "File a defect found on a live app into that Loki project's feedback inbox. Filed, not fixed.",
    category: 'communication',
    icon: Bot,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'project', type: 'string', required: true, description: 'Loki project name' },
      { name: 'finding', type: 'string', required: true, description: 'What is wrong, and where' },
      { name: 'url', type: 'string', required: false, description: 'The page' },
      { name: 'filed_by', type: 'string', required: false, description: 'Your own name' },
    ],
    examples: [
      'File that broken link on orangecat as a finding in Loki',
      'Report this to the loki project inbox',
    ],
    enabled: true,
  },

  loki_finding_status: {
    id: 'loki_finding_status',
    name: 'Read a Loki Finding',
    description: 'Where one filed finding is: waiting, working, done. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      { name: 'report_id', type: 'string', required: true, description: 'The id filing returned' },
    ],
    examples: ['What happened to the finding I filed?'],
    enabled: true,
  },

  walk_site: {
    id: 'walk_site',
    name: 'Walk a Live Site',
    description:
      'Check up to three live pages in a phone-size browser: what is wrong on each. Read-only.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'urls',
        type: 'string',
        required: true,
        description: 'Full addresses, comma-separated',
      },
      {
        name: 'must_show',
        type: 'string',
        required: false,
        description: 'Phrases each page must show; ;-separated',
      },
    ],
    examples: [
      'Check orangecat.ch on a phone',
      'Walk the pricing and sign-in pages and tell me what is broken',
    ],
    enabled: true,
  },

  use_browser: {
    id: 'use_browser',
    name: 'Use Your Own Browser',
    description:
      'One step in your own browser; the result shows the page with its elements numbered. Never types passwords or cards.',
    category: 'communication',
    icon: Bot,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'do',
        type: 'string',
        required: true,
        description: 'open|click|type|press|scroll|back|look|close',
      },
      { name: 'url', type: 'string', required: false, description: 'for open' },
      { name: 'n', type: 'number', required: false, description: 'element number, for click/type' },
      { name: 'label', type: 'string', required: false, description: 'click by its words' },
      { name: 'text', type: 'string', required: false, description: 'for type' },
      { name: 'submit', type: 'boolean', required: false, description: 'Enter after typing' },
      {
        name: 'key',
        type: 'string',
        required: false,
        description: 'for press: Enter, Tab, Escape…',
      },
      { name: 'by', type: 'string', required: false, description: 'for scroll: down|up' },
    ],
    examples: [
      'Open example.com and tell me what the pricing page says',
      'Search that site for opening hours',
    ],
    enabled: true,
  },

  use_connection: {
    id: 'use_connection',
    name: 'Use a Connection',
    description: 'A tool of a server the person connected. Each call asks first.',
    summary: 'Use a tool of a connection you added. Asks first unless set to "On its own".',
    category: 'communication',
    icon: Bot,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'connection', type: 'string', required: true, description: 'its name' },
      { name: 'tool', type: 'string', required: true, description: 'one of its tools' },
      {
        name: 'arguments',
        type: 'string',
        required: false,
        description: 'as JSON',
      },
    ],
    examples: ['Look that up in my notes', 'Add this to the board I connected'],
    enabled: true,
  },

  create_project_for_person: {
    id: 'create_project_for_person',
    name: 'Set Up a Project for Someone Else',
    description:
      'Page for a person with no account + a project owned by THEM; returns the link they take it over with. No money until they accept.',
    summary:
      'Set up a page and project for someone without an account, and give you the link they take it over with. No money moves until they accept.',
    category: 'entities',
    icon: Gift,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'person_name',
        type: 'string',
        required: true,
        description: 'Who it is for, e.g. "Annushka"',
      },
      { name: 'title', type: 'string', required: true, description: 'Project title' },
      {
        name: 'description',
        type: 'string',
        required: false,
        description: 'What it is, in their voice',
      },
      {
        name: 'goal_btc',
        type: 'btc',
        required: false,
        description: 'Funding goal in BTC — ONLY if the user named an amount; never invent one',
      },
      { name: 'category', type: 'string', required: false, description: 'Project category' },
      {
        name: 'person_bio',
        type: 'string',
        required: false,
        description: 'A line about them, for their page',
      },
      {
        name: 'person_website',
        type: 'string',
        required: false,
        description: 'Their website, if any',
      },
    ],
    examples: [
      'My friend Maria wants to open an art studio — set it up for her',
      'This project is for Annushka, she is not registered yet',
      "Create a page for my mother's bakery, she does not use computers",
    ],
    apiEndpoint: API_ROUTES.PROFILE_CLAIMS.BASE,
    enabled: true,
  },

  create_profile_for_person: {
    id: 'create_profile_for_person',
    name: 'Make a Profile for Someone',
    description:
      'Profile only (no project) for someone with no account, e.g. "JD"; returns the claim link the USER sends. Sends nothing.',
    summary:
      'Make a profile for someone who is not on OrangeCat yet and give you the link they claim it with. Nothing is sent to them; you send the link yourself.',
    category: 'entities',
    icon: Gift,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'person_name',
        type: 'string',
        required: true,
        description: 'Their display name, e.g. "JD"',
      },
    ],
    examples: [
      'Make a profile for my friend JD, he will claim it later',
      'Create a page for my sister Anna so she can take it over',
    ],
    apiEndpoint: API_ROUTES.PROFILE_CLAIMS.BASE,
    enabled: true,
  },

  add_event_co_manager: {
    id: 'add_event_co_manager',
    name: 'Add an Event Co-manager',
    description:
      'Let someone help run YOUR event (edit, crew, door; not delete, refunds, payouts). By username, or a new name (makes a profile + claim link).',
    summary:
      'Let a person help run one of your events. They can edit it, change its status and work the crew and door, but not delete it, refund or take payouts.',
    category: 'entities',
    icon: Users,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'event_id',
        type: 'string',
        required: false,
        description: 'The event id (title works too)',
      },
      {
        name: 'event_title',
        type: 'string',
        required: false,
        description: 'Title of the event, when the id is not known',
      },
      {
        name: 'username',
        type: 'string',
        required: false,
        description: 'Their OrangeCat username, if they have one',
      },
      {
        name: 'person_name',
        type: 'string',
        required: false,
        description:
          'A name for someone with no account, e.g. "JD"; makes a claim link for the user to send',
      },
    ],
    examples: [
      'Add @maria as a co-manager of my Winter Night event',
      'My friend JD helps me run the meetup, he is not on OrangeCat yet',
    ],
    enabled: true,
  },

  remove_event_co_manager: {
    id: 'remove_event_co_manager',
    name: 'Remove an Event Co-manager',
    description: 'Take a co-manager off YOUR event.',
    summary: 'Take someone off the people who help run your event.',
    category: 'entities',
    icon: Users,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'event_id',
        type: 'string',
        required: false,
        description: 'The event id (title works too)',
      },
      {
        name: 'event_title',
        type: 'string',
        required: false,
        description: 'Title of the event, when the id is not known',
      },
      {
        name: 'who',
        type: 'string',
        required: true,
        description: 'Their username or the name shown',
      },
    ],
    examples: ['Remove JD from the co-managers of my meetup'],
    enabled: true,
  },

  send_to_loki: {
    id: 'send_to_loki',
    name: 'Send to Loki',
    description:
      'Hand an entity to Loki, where AI agents build it (site, app, launch). Returns a 10-minute link. Works for pages set up for someone else.',
    category: 'entities',
    icon: Hammer,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'title',
        type: 'string',
        required: false,
        description: 'Title of the entity (id preferred when known)',
      },
      { name: 'entity_id', type: 'entity_id', required: false, description: 'Entity id' },
      {
        name: 'entity_type',
        type: 'string',
        required: false,
        description: 'project (default), product, service…',
        default: 'project',
      },
    ],
    examples: [
      'Can she build this with Loki?',
      'Send the networking platform to Loki',
      'Build the website for this project',
    ],
    apiEndpoint: API_ROUTES.INTEGRATIONS.LOKI_BUILD_INTENTS,
    enabled: true,
  },

  update_entity: {
    id: 'update_entity',
    name: 'Update Entity',
    description: 'Change any field its form has, on anything they own',
    category: 'entities',
    icon: Settings,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'entity_type', type: 'string', required: true, description: 'Type of entity' },
      { name: 'entity_id', type: 'entity_id', required: true, description: 'Entity ID to update' },
      // An object, and always was — callers pass `{ title: '…' }`. Declaring
      // it 'string' was harmless only while nothing validated the
      // declaration; the moment something did, every update failed.
      {
        name: 'updates',
        type: 'object',
        required: true,
        description: 'Form fields to change, as an object: { "price": 25, "currency": "CHF" }',
      },
    ],
    examples: [
      'Make my ebook 25 francs',
      'Change the description of my service',
      'Update the funding goal',
    ],
    enabled: true,
  },

  publish_entity: {
    id: 'publish_entity',
    name: 'Publish Entity',
    description: 'Publish a draft, or open a private thing to others. Articles: publish_article.',
    summary: 'Make one of your drafts live, or let others see something private.',
    category: 'entities',
    icon: Megaphone,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'entity_type', type: 'string', required: true, description: 'Type of entity' },
      { name: 'entity_id', type: 'entity_id', required: true, description: 'Entity ID to publish' },
    ],
    examples: ['Publish my product', 'Make my project live', 'Launch my service'],
    enabled: true,
  },

  archive_entity: {
    id: 'archive_entity',
    name: 'Archive Entity',
    description: 'Take something out of public view; it is kept and can be published again',
    category: 'entities',
    icon: Settings,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'entity_type',
        type: 'string',
        required: true,
        description: 'Type of entity (product, service, project, cause, event, etc.)',
      },
      { name: 'entity_id', type: 'entity_id', required: true, description: 'Entity ID to archive' },
    ],
    examples: [
      'Delete my old product',
      'Remove that service from my profile',
      'Archive the project we cancelled',
    ],
    enabled: true,
  },

  // ---------- COMMUNICATION ACTIONS ----------

  post_to_timeline: {
    id: 'post_to_timeline',
    name: 'Post to Timeline',
    description: 'Create a post on your timeline',
    category: 'communication',
    icon: Megaphone,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'content', type: 'string', required: true, description: 'Post content' },
      {
        name: 'visibility',
        type: 'string',
        required: false,
        description: 'public (default), followers or private',
        default: 'public',
      },
      {
        name: 'entity_id',
        type: 'entity_id',
        required: false,
        description: 'Entity to link/promote (pass entity_type too)',
      },
      {
        name: 'entity_type',
        type: 'string',
        required: false,
        description:
          'Type of the linked entity (project, product, cause, event, …) — required when entity_id is set',
      },
    ],
    examples: [
      'Post about my new product',
      'Announce my project launch',
      'Share an update with my followers',
    ],
    enabled: true,
  },

  send_message: {
    id: 'send_message',
    name: 'Send Message',
    description: 'Send a private message to another user',
    category: 'communication',
    icon: MessageSquare,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      { name: 'recipient_id', type: 'user_id', required: false, description: 'User to message' },
      {
        name: 'recipient',
        type: 'string',
        required: true,
        description: '@username — the only handle Cat can know; the handler resolves it to an id',
      },
      { name: 'content', type: 'string', required: true, description: 'Message content' },
    ],
    examples: [
      'Message John about collaboration',
      'Send a thank you to my supporter',
      'Reach out to that Bitcoin developer',
    ],
    apiEndpoint: API_ROUTES.MESSAGES.BASE,
    enabled: true,
  },

  reply_to_message: {
    id: 'reply_to_message',
    name: 'Reply to Message',
    description: 'Reply to a message in an existing conversation',
    category: 'communication',
    icon: Send,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'conversation_id', type: 'string', required: true, description: 'Conversation ID' },
      { name: 'content', type: 'string', required: true, description: 'Reply content' },
    ],
    examples: ['Reply to that message', 'Respond to the inquiry', 'Answer their question'],
    enabled: true,
  },

  follow_user: {
    id: 'follow_user',
    name: 'Follow User',
    description: 'Follow another user on OrangeCat (their posts appear in the timeline feed)',
    category: 'communication',
    icon: Users,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'username', type: 'string', required: true, description: 'The @username to follow' },
    ],
    examples: ['Follow @alice', 'Follow that designer we found'],
    enabled: true,
  },

  unfollow_user: {
    id: 'unfollow_user',
    name: 'Unfollow User',
    description: 'Stop following a user',
    category: 'communication',
    icon: Users,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'username',
        type: 'string',
        required: true,
        description: 'The @username to unfollow',
      },
    ],
    examples: ['Unfollow @bob'],
    enabled: true,
  },

  like_post: {
    id: 'like_post',
    name: 'Like Post',
    description: 'Like a timeline post (pass the post id from context or search results)',
    category: 'communication',
    icon: Heart,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'post_id', type: 'string', required: true, description: 'Timeline post/event id' },
    ],
    examples: ['Like that post', "Like @alice's update"],
    enabled: true,
  },

  comment_on_post: {
    id: 'comment_on_post',
    name: 'Comment on Post',
    description: 'Comment on a timeline post on behalf of the user (their words, confirmed)',
    summary: 'Comment on a post in your name, with words you confirm.',
    category: 'communication',
    icon: MessageSquare,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'post_id', type: 'string', required: true, description: 'Timeline post/event id' },
      { name: 'content', type: 'string', required: true, description: 'The comment text' },
    ],
    examples: ['Comment "congrats!" on that post', 'Reply to their update with my thoughts'],
    enabled: true,
  },

  mark_notifications_read: {
    id: 'mark_notifications_read',
    name: 'Mark Notifications Read',
    description: 'Clear the unread notification badge — marks all notifications as read',
    category: 'context',
    icon: Bell,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [],
    examples: ['Mark my notifications as read', 'Clear my inbox badge'],
    enabled: true,
  },

  request_introduction: {
    id: 'request_introduction',
    name: 'Request Introduction',
    description:
      "Put the user in touch with the person behind an entity they discovered: opens a direct conversation and sends their intro message. Use after explore_topic when the user wants to connect ('introduce me', 'put me in touch', 'reach out to them'). Draft the message in the USER's voice — who they are and why they're reaching out — and show it to them before sending.",
    summary:
      'Put you in touch with the person behind something you found: open a conversation and send your introduction.',
    category: 'communication',
    icon: Users,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'entity_type',
        type: 'string',
        required: true,
        description:
          'Type of the entity from the discovery results (project, research, service, …)',
      },
      {
        name: 'entity_id',
        type: 'entity_id',
        required: true,
        description: 'Id of that entity — its owner is who gets the message',
      },
      {
        name: 'message',
        type: 'string',
        required: true,
        description:
          "The intro to send, written in the user's first person. Say who they are and why this work interests them. Min 10 chars.",
      },
    ],
    examples: [
      'Introduce me to whoever is running that longevity study',
      'Put me in touch with the person behind that project',
    ],
    enabled: true,
  },

  publish_interest: {
    id: 'publish_interest',
    name: 'Publish Interest',
    description:
      "Add a topic to the user's PUBLIC INTERESTS LIST so other people searching that topic can find them. This is NOT update_profile — it does not touch their bio or background, it adds a searchable topic tag. Use this, never update_profile, whenever the goal is being findable by topic. Offer it when they express an interest ('I'm into longevity') or when explore_topic finds nothing — being findable is the fix for an empty result. It makes something public: say plainly that the topic becomes visible to anyone signed in, and wait for a clear yes. Never publish a topic they only mentioned in passing, and never publish anything sensitive (health, finances, relationships, politics, anything they asked you to keep private).",
    summary: 'Add a topic to your public interests, so people searching for it can find you.',
    category: 'context',
    icon: Users,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'topic',
        type: 'string',
        required: true,
        description:
          'Short topic in the user\'s own words, 2–80 chars, no lead-in ("longevity research", not "I am interested in longevity research")',
      },
    ],
    examples: [
      'Make my interest in longevity discoverable',
      'Add Bitcoin education to my interests',
    ],
    enabled: true,
  },

  unpublish_interest: {
    id: 'unpublish_interest',
    name: 'Remove Interest',
    description:
      'Remove a topic from the user\'s public interests — they stop being discoverable for it. This is NOT forget_memories: it removes a PUBLIC listing and touches no private memory. Use it, never forget_memories, whenever the user says "remove my interest(s)", "stop being findable for X", or names something they published. Always honour it immediately and without argument.',
    summary: 'Remove a topic from your public interests. Your private memories are not touched.',
    category: 'context',
    icon: Users,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'topic',
        type: 'string',
        required: true,
        description: 'The interest to remove (matched loosely against what they published)',
      },
    ],
    examples: ['Remove longevity from my interests', 'Stop showing that I am into tattoo art'],
    enabled: true,
  },

  watch_topic: {
    id: 'watch_topic',
    name: 'Watch Topic',
    description:
      "Notify the user when someone new appears on OrangeCat working on a topic. Offer this whenever explore_topic comes back empty — it turns 'nothing here yet' into a standing subscription instead of a dead end.",
    summary: 'Tell you when someone new on OrangeCat works on a topic you care about.',
    category: 'context',
    icon: Eye,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'topic',
        type: 'string',
        required: true,
        description: 'The topic to watch, 2–80 chars',
      },
    ],
    examples: [
      'Tell me when someone posts about longevity',
      'Let me know if anyone starts a Bitcoin meetup here',
    ],
    enabled: true,
  },

  book_service: {
    id: 'book_service',
    name: 'Book Service',
    description:
      "Request a booking for someone's service at a specific time (the provider must confirm). Take service_id from context or search results.",
    summary:
      "Request a booking for someone's service at a time you choose. The provider confirms it.",
    category: 'payments',
    icon: Calendar,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      { name: 'service_id', type: 'entity_id', required: true, description: 'The service to book' },
      {
        name: 'starts_at',
        type: 'string',
        required: true,
        description: 'Start date-time (ISO 8601)',
      },
      {
        name: 'ends_at',
        type: 'string',
        required: false,
        description: 'End date-time (default: 1 hour after start)',
      },
      { name: 'notes', type: 'string', required: false, description: 'Note for the provider' },
    ],
    examples: ['Book that consultation for Tuesday 10:00', "Book @alice's design session"],
    enabled: true,
  },

  accept_booking: {
    id: 'accept_booking',
    name: 'Accept Booking',
    description: 'Confirm an incoming booking request on one of your services/assets',
    category: 'payments',
    icon: Calendar,
    riskLevel: 'medium',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'booking_id',
        type: 'string',
        required: true,
        description: 'The booking id (from your bookings context)',
      },
    ],
    examples: ['Accept the booking from @bob', 'Confirm that booking'],
    enabled: true,
  },

  decline_booking: {
    id: 'decline_booking',
    name: 'Decline Booking',
    description: 'Decline an incoming booking request',
    category: 'payments',
    icon: Calendar,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'booking_id', type: 'string', required: true, description: 'The booking id' },
      { name: 'reason', type: 'string', required: false, description: 'Optional reason' },
    ],
    examples: ['Decline that booking', "Reject the request — I'm away that week"],
    enabled: true,
  },

  // ---------- PAYMENT ACTIONS ----------

  send_payment: {
    id: 'send_payment',
    name: 'Send Payment',
    description: 'Send Bitcoin to another user or lightning address',
    category: 'payments',
    icon: Wallet,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'amount_btc',
        type: 'btc',
        required: true,
        description: 'Amount in BTC (e.g., 0.0001)',
      },
      {
        name: 'recipient',
        type: 'string',
        required: true,
        description: 'Username or lightning address',
      },
      { name: 'memo', type: 'string', required: false, description: 'Payment memo' },
    ],
    examples: [
      'Send 0.0001 BTC to @alice',
      'Pay for the service I ordered',
      'Tip a small amount to that creator',
    ],
    enabled: true,
  },

  connect_wallet: {
    id: 'connect_wallet',
    name: 'Connect Wallet',
    description:
      'Make the user able to RECEIVE Bitcoin — store the Lightning address, Bitcoin address/xpub or NWC string they paste. The setup step, NOT add_wallet (a savings goal on top of a rail they already have). No wallet at all? Point them at a provider first, then run this.',
    summary: 'Save the Lightning or Bitcoin address you paste so you can get paid.',
    category: 'payments',
    icon: Zap,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'wallet_string',
        type: 'string',
        required: true,
        description:
          'Exactly what the user pasted — a Lightning address (you@provider.com), a Bitcoin address or xpub/ypub/zpub, or a nostr+walletconnect:// string. Do not reformat it.',
      },
      {
        name: 'label',
        type: 'string',
        required: false,
        description: 'Name for the wallet if a new one has to be created (default "Main wallet")',
      },
    ],
    examples: [
      'My lightning address is me@primal.net',
      'Here is my wallet: bc1q…',
      'Connect this wallet: nostr+walletconnect://…',
      'Set me up so people can pay me',
    ],
    enabled: true,
  },

  add_wallet: {
    id: 'add_wallet',
    name: 'Add Wallet',
    description:
      "Create a savings goal or budget wallet on the user's profile — a bucket to save toward, NOT a way to get paid. Use connect_wallet to give the user a receiving rail; this action reuses one they already have.",
    summary:
      'Create a savings goal or budget on your profile, using a wallet you already connected.',
    category: 'payments',
    icon: Wallet,
    riskLevel: 'medium',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'label',
        type: 'string',
        required: true,
        description: 'Wallet name (e.g. "Vacation Fund", "Food Budget")',
      },
      {
        name: 'behavior_type',
        type: 'string',
        required: true,
        description:
          '"one_time_goal" (save toward a target) | "recurring_budget" (periodic spending limit) | "general"',
      },
      {
        name: 'category',
        type: 'string',
        required: false,
        description:
          'general | rent | food | medical | education | emergency | transportation | utilities | projects | legal | entertainment',
      },
      {
        name: 'description',
        type: 'string',
        required: false,
        description: 'What this wallet is for',
      },
      {
        name: 'goal_amount',
        type: 'number',
        required: false,
        description: 'Target amount in BTC (for one_time_goal)',
      },
      {
        name: 'goal_currency',
        type: 'string',
        required: false,
        description: 'Currency for the goal (e.g. BTC, CHF, USD)',
      },
      {
        name: 'goal_deadline',
        type: 'string',
        required: false,
        description: 'ISO date for the goal deadline (e.g. 2026-12-31)',
      },
      {
        name: 'budget_amount',
        type: 'number',
        required: false,
        description: 'Budget amount in BTC per period (for recurring_budget)',
      },
      {
        name: 'budget_period',
        type: 'string',
        required: false,
        description: 'daily | weekly | monthly | quarterly | yearly',
      },
      {
        name: 'lightning_address',
        type: 'string',
        required: false,
        description: "Lightning address to associate (uses primary wallet's address if omitted)",
      },
    ],
    examples: [
      'Set up a vacation savings goal for 0.05 BTC by December',
      'Create a monthly food budget of 0.002 BTC',
      'Start an emergency fund',
      'I want to save for a new laptop — 0.1 BTC by end of year',
    ],
    enabled: true,
  },

  note_transaction: {
    id: 'note_transaction',
    name: 'Explain Transaction',
    description: "Owner's note on what a Bitcoin transaction was for; public if the ledger is.",
    category: 'payments',
    icon: BookOpenCheck,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'txid',
        type: 'string',
        required: true,
        description: 'From query_my_data("wallets"); 8+ leading characters suffice',
      },
      {
        name: 'note',
        type: 'string',
        required: true,
        description: "What it was for, in the user's words (max 500 characters)",
      },
      {
        name: 'wallet',
        type: 'string',
        required: false,
        description: 'Wallet label, if they have several',
      },
    ],
    examples: [
      'The 0.002 that came in on Tuesday was the laptop for Amina',
      'Explain my fund wallet transactions',
      'That payment out was the rent for the workshop space',
    ],
    enabled: true,
  },

  fund_project: {
    id: 'fund_project',
    name: 'Fund Project',
    description: 'Contribute Bitcoin to a project',
    category: 'payments',
    icon: Rocket,
    riskLevel: 'high',
    requiresConfirmation: true,
    parameters: [
      { name: 'project_id', type: 'entity_id', required: true, description: 'Project to fund' },
      {
        name: 'amount_btc',
        type: 'btc',
        required: true,
        description: 'Amount in BTC (e.g., 0.001)',
      },
      { name: 'message', type: 'string', required: false, description: 'Support message' },
    ],
    examples: [
      'Fund that network state project with 0.001 BTC',
      'Support the Bitcoin education project',
      'Contribute to their project',
    ],
    enabled: true,
  },

  // ---------- ORGANIZATION ACTIONS ----------

  create_organization: {
    id: 'create_organization',
    name: 'Create Organization',
    description: 'Create a new organization or group',
    category: 'organization',
    icon: Users,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      { name: 'name', type: 'string', required: true, description: 'Organization name' },
      { name: 'description', type: 'string', required: false, description: 'Description' },
      {
        name: 'type',
        type: 'string',
        required: false,
        description: `Kind: ${GROUP_LABEL_IDS.join(', ')}`,
      },
    ],
    examples: [
      'Create an organization for my project',
      'Set up a group for collaborators',
      'Start a company on OrangeCat',
    ],
    apiEndpoint: API_ROUTES.GROUPS.BASE,
    enabled: true,
  },

  propose_governance_change: {
    id: 'propose_governance_change',
    name: 'Propose Governance Change',
    description:
      'Propose new platform spending ceilings for the Cat via a Solon vote — files only, voters decide',
    category: 'organization',
    icon: ShieldCheck,
    riskLevel: 'high',
    requiresConfirmation: true, // a human okays the filing before it leaves the system
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Proposal title' },
      {
        name: 'rationale',
        type: 'string',
        required: true,
        description: 'Why — shown to voters',
      },
      {
        name: 'max_cat_daily_spend_btc',
        type: 'btc',
        required: true,
        description: 'Proposed platform daily ceiling (BTC)',
      },
      {
        name: 'max_cat_btc_per_action',
        type: 'btc',
        required: true,
        description: 'Proposed per-payment ceiling (BTC)',
      },
    ],
    examples: ['Propose raising your daily spending ceiling to 0.002 BTC'],
    enabled: true,
  },

  /**
   * Put a decision about a group's shared money to the group. The OrangeCat
   * group vote by default; when the group governs with Solon, a prefilled
   * Solon proposal link instead — Solon holds no money and has no agent
   * surface, so filing there is the members' act, not the Cat's.
   */
  propose_to_group: {
    id: 'propose_to_group',
    name: 'Propose to Group',
    description: 'Put a shared-money decision to a group vote (here, or prefilled for Solon)',
    category: 'organization',
    icon: Landmark,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'group_id',
        type: 'entity_id',
        required: true,
        description: 'Group id, shown as "(id: ...)" in "Group Memberships" context',
      },
      { name: 'title', type: 'string', required: true, description: 'What is being decided' },
      {
        name: 'description',
        type: 'string',
        required: true,
        description: 'What, why, and how much — shown to the members who vote',
      },
      {
        name: 'proposal_type',
        type: 'string',
        required: false,
        description: `One of: ${Object.values(PROPOSAL_TYPES).join(', ')} (default: treasury)`,
        default: PROPOSAL_TYPES.TREASURY,
      },
      {
        name: 'decide_on',
        type: 'string',
        required: false,
        description:
          'orangecat (default — the group votes here) | solon (the group is a Verein/co-op that governs with Solon)',
        default: 'orangecat',
      },
    ],
    examples: [
      'Ask the flat whether we use the shared purse for the party',
      'Put the summer party budget to the Verein',
    ],
    enabled: true,
  },

  invite_to_organization: {
    id: 'invite_to_organization',
    name: 'Invite to Organization',
    description: 'Invite a user to join your organization',
    category: 'organization',
    icon: Users,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'organization_id',
        type: 'entity_id',
        required: true,
        description: 'Organization ID',
      },
      { name: 'user_id', type: 'user_id', required: false, description: 'User to invite' },
      {
        name: 'username',
        type: 'string',
        required: true,
        description: '@username of the invitee — what Cat can know; the handler resolves it',
      },
      {
        name: 'role',
        type: 'string',
        required: false,
        description: 'Role in organization',
        default: 'member',
      },
    ],
    examples: [
      'Invite Alice to my organization',
      'Add Bob as an admin to the group',
      'Bring in that developer as a contributor',
    ],
    enabled: true,
  },

  // ---------- CONTEXT ACTIONS ----------

  save_economic_profile: {
    id: 'save_economic_profile',
    name: 'Save Economic Profile',
    description:
      'Save latent economic value the user reveals — skills, things they own to rent/sell, goals, constraints, what people come to them for, engagement scope they are not taking on, motivation, or stage — into their structured economic profile so Cat can suggest better offers. Skills, assets, asked-for, and not-available-for stay private unless the owner explicitly enables public offerings on their profile. Saving here never changes that sharing choice. Goals, constraints, motivation, and stage stay private.',
    summary:
      'Keep what you tell Cat about your skills, things you own and goals, so it can suggest better.',
    category: 'context',
    icon: TrendingUp,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'skills',
        type: 'array',
        required: false,
        description: 'Skills — strings, or {name, level?, years?}',
      },
      {
        name: 'assets',
        type: 'array',
        required: false,
        description: 'Things they own that could be rented/sold — strings, or {name, type?}',
      },
      {
        name: 'goals',
        type: 'array',
        required: false,
        description: 'Goals — strings, or {text, kind: earn|fund|learn|connect|build}',
      },
      {
        name: 'constraints',
        type: 'array',
        required: false,
        description: 'Constraints, e.g. "only evenings", "no upfront capital"',
      },
      {
        name: 'asked_for',
        type: 'array',
        required: false,
        description: 'What people come to them for (the richest signal)',
      },
      {
        name: 'not_available_for',
        type: 'array',
        required: false,
        description:
          'PUBLIC — engagements they explicitly do not take on right now, shown on their profile next to what they offer. E.g. "full-time roles", "backend-only gigs", "advisory only, no hands-on coding", "nothing under 3 months". Only for engagement scope, not private life constraints (those go in constraints).',
      },
      {
        name: 'motivation',
        type: 'string',
        required: false,
        description: 'Why they are here: earn / community / meaning / learn / unsure',
      },
      {
        name: 'stage',
        type: 'string',
        required: false,
        description: 'exploring / has-offers / scaling',
      },
    ],
    examples: [
      "I'm a translator and I fix bikes on weekends",
      'I have a spare workshop I could rent out',
      'I want to earn from my design skills',
      "I do fractional CTO work — technical advisory and product strategy, but I'm not taking on full-time roles or hands-on coding right now",
    ],
    enabled: true,
  },
  forget_memories: {
    id: 'forget_memories',
    name: 'Forget About Me',
    description:
      "Delete stored facts the user says are wrong or wants removed — clears BOTH Cat's memories and the matching economic-profile entries. Use when the user says something you know about them is incorrect ('I don't speak French', 'remove the photography thing'). NOT for interests: 'remove my interests' or 'stop being findable for X' means unpublish_interest, a public listing — deleting memories there destroys private data the user never asked you to touch.",
    summary: 'Delete facts Cat stored about you that are wrong or that you want gone.',
    category: 'context',
    icon: Shield,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'facts',
        type: 'array',
        required: true,
        description:
          'The wrong or unwanted facts, one short phrase each, close to the user\'s wording (e.g. ["photography skills", "speaks French"]).',
      },
    ],
    examples: [
      "I don't actually speak French — remove that",
      'The weekend availability thing is wrong, forget it',
    ],
    enabled: true,
  },
  remember_fact: {
    id: 'remember_fact',
    name: 'Remember Fact',
    description:
      'Store facts the user explicitly asks Cat to remember ("remember that I…"). Overrides any earlier forget of the same fact — a deliberate statement outranks a past deletion.',
    summary: 'Remember something you explicitly ask Cat to keep.',
    category: 'context',
    icon: FileText,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'facts',
        type: 'array',
        required: true,
        description:
          'Short third-person facts to store (e.g. ["Speaks Italian", "Prefers morning meetings"]). Max 5 per call.',
      },
    ],
    examples: [
      'Remember that I speak Italian',
      'Note that my workshop is in Basel',
      "Don't forget I prefer Lightning payments",
    ],
    enabled: true,
  },
  edit_memory: {
    id: 'edit_memory',
    name: 'Edit Memory',
    description:
      'Correct ONE stored memory in place when the user says a remembered fact is slightly wrong ("it\'s 45 CHF, not 40"). Use forget_memories instead when the fact should simply be removed.',
    summary: 'Correct a fact Cat remembered that is slightly wrong.',
    category: 'context',
    icon: Settings,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'match',
        type: 'string',
        required: true,
        description: 'A short phrase identifying WHICH memory to change, close to its wording.',
      },
      {
        name: 'new_content',
        type: 'string',
        required: true,
        description: 'The corrected fact, written in the third person.',
      },
    ],
    examples: [
      'Actually my mug costs 45 CHF, not 40 — fix that',
      "I moved — I'm in Bern now, not Zurich",
    ],
    enabled: true,
  },
  add_context: {
    id: 'add_context',
    name: 'Add Context',
    description: 'Add new context document for your Cat to know about',
    category: 'context',
    icon: FileText,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Document title' },
      { name: 'content', type: 'string', required: true, description: 'Document content' },
      {
        name: 'document_type',
        type: 'string',
        required: false,
        description: 'Type of document',
        default: 'notes',
      },
    ],
    examples: [
      'Remember that I want to focus on Bitcoin education',
      'Add to my context that my budget is 0.01 BTC',
      'Note that my goal is to launch by March',
    ],
    apiEndpoint: getApiEndpoint('document'),
    enabled: true,
  },

  // ---------- PRODUCTIVITY ACTIONS ----------

  create_task: {
    id: 'create_task',
    name: 'Create Task',
    description: 'Create a task or to-do item',
    category: 'context',
    icon: FileText,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'Task title' },
      { name: 'notes', type: 'string', required: false, description: 'Task notes / description' },
      {
        name: 'priority',
        type: 'string',
        required: false,
        description: 'Priority: low, normal, high, urgent (not medium — DB enum uses normal)',
        default: 'normal',
      },
      {
        name: 'due_date',
        type: 'string',
        required: false,
        description: 'A date (2026-12-28), a date and time, or words ("Friday")',
      },
      {
        name: 'repeats',
        type: 'string',
        required: false,
        description: 'How often: "every day", "every Monday", "every month"',
      },
    ],
    examples: [
      'Create a task to review my project proposal',
      'Add a high priority task to follow up with investors',
      'Remind me to update my service listing by Friday',
    ],
    apiEndpoint: API_ROUTES.TASKS.BASE,
    enabled: true,
  },

  complete_task: {
    id: 'complete_task',
    name: 'Complete Task',
    description: 'Mark a task or reminder as completed',
    category: 'context',
    icon: Bell,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'task_id',
        type: 'string',
        required: true,
        description: 'The task UUID from context (shown as [task_id: ...])',
      },
      {
        name: 'notes',
        type: 'string',
        required: false,
        description: 'Optional completion notes',
      },
    ],
    examples: [
      'Mark the call dentist reminder as done',
      'I finished the invoice task, mark it complete',
      'Done with that — check it off',
    ],
    apiEndpoint: API_ROUTES.TASKS.COMPLETE(':id'),
    enabled: true,
  },

  update_task: {
    id: 'update_task',
    name: 'Update Task',
    description: 'Update a task or reminder — reschedule, rename, or change priority',
    category: 'context',
    icon: Settings,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'task_id',
        type: 'string',
        required: true,
        description: 'The task UUID from context (shown as [task_id: ...])',
      },
      {
        name: 'title',
        type: 'string',
        required: false,
        description: 'New title (omit to keep existing)',
      },
      {
        name: 'due_date',
        type: 'string',
        required: false,
        description: 'New due date — ISO 8601 or natural language ("next week", "in 2 hours")',
      },
      {
        name: 'notes',
        type: 'string',
        required: false,
        description: 'New notes/description (omit to keep existing)',
      },
      {
        name: 'priority',
        type: 'string',
        required: false,
        description: 'New priority: low, normal, high, urgent',
      },
      {
        name: 'repeats',
        type: 'string',
        required: false,
        description: 'How often: "every day", "every Monday", "every month"',
      },
      {
        name: 'reminder',
        type: 'boolean',
        required: false,
        description: 'true: ring at the due time; false: do not',
      },
    ],
    examples: [
      'Move that reminder to next Monday',
      'Reschedule the dentist reminder to next week',
      'Change the task title to something clearer',
      'Make that task high priority',
    ],
    enabled: true,
  },

  create_watch: {
    id: 'create_watch',
    name: 'Create Watch',
    description:
      'Notify the user when something happens. Once: funding_reached (funding hits target_btc), sale_received, booking_received. Per new public post until cancelled: person_posts (username posts; topic optional) or following_topic (anyone they follow posts about topic). Checked every 15 min.',
    summary:
      'Tell you when something happens: a goal is funded, a sale or booking comes in, or someone you follow posts.',
    category: 'context',
    icon: Bell,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'kind',
        type: 'string',
        required: true,
        description:
          'funding_reached | sale_received | booking_received | person_posts | following_topic',
      },
      {
        name: 'label',
        type: 'string',
        required: true,
        description:
          'What to tell the user when it fires, in their words (e.g. "Your project reached 0.05 BTC!")',
      },
      {
        name: 'entity_id',
        type: 'entity_id',
        required: false,
        description: 'Entity being funded (required for funding_reached — take it from context)',
      },
      {
        name: 'entity_type',
        type: 'string',
        required: false,
        description: 'Type of that entity (project, cause, …)',
      },
      {
        name: 'target_btc',
        type: 'btc',
        required: false,
        description: 'Funding target in BTC (required for funding_reached)',
      },
      {
        name: 'username',
        type: 'string',
        required: false,
        description:
          'person_posts: the @username whose posts to watch — a post author in context or a handle the user typed, never a guess',
      },
      {
        name: 'topic',
        type: 'string',
        required: false,
        description:
          'following_topic: what the people they follow should be posting about (required). person_posts: optional keyword to narrow to',
      },
    ],
    examples: [
      'Tell me when my project reaches 0.05 BTC',
      'Let me know when someone books me',
      'Notify me on my next sale',
      'Watch her posts for me',
      'Tell me when @alice posts about Lightning',
      'Let me know when anyone I follow posts about Bitcoin education',
    ],
    enabled: true,
  },

  cancel_watch: {
    id: 'cancel_watch',
    name: 'Cancel Watch',
    description:
      'Stop an active watch. Pass watch_id when known; without it, the single active watch is cancelled, or the result lists the active watches to choose from.',
    summary: 'Stop one of the alerts Cat set up for you.',
    category: 'context',
    icon: Bell,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      {
        name: 'watch_id',
        type: 'string',
        required: false,
        description: 'The watch UUID (from an earlier create_watch result or cancel_watch listing)',
      },
    ],
    examples: ['Stop watching my project funding', 'Cancel that watch'],
    enabled: true,
  },

  // ---------- NOTIFICATION ACTIONS ----------

  set_reminder: {
    id: 'set_reminder',
    name: 'Set Reminder',
    description: 'Set a reminder for yourself',
    category: 'context',
    icon: Bell,
    riskLevel: 'low',
    requiresConfirmation: false,
    parameters: [
      { name: 'title', type: 'string', required: true, description: 'What to be reminded about' },
      {
        name: 'due_date',
        type: 'string',
        required: true,
        description: 'When — ISO 8601 or natural language ("tomorrow", "in 2 hours")',
      },
      {
        name: 'notes',
        type: 'string',
        required: false,
        description: 'Optional additional context',
      },
      {
        name: 'repeats',
        type: 'string',
        required: false,
        description: 'How often: "every day", "every Monday", "every month"',
      },
    ],
    examples: [
      'Remind me to check on my project tomorrow',
      'Set a reminder for the meeting next week',
      'Notify me when funding reaches 50%',
    ],
    enabled: true,
  },

  // ---------- CIVIC ACTIONS ----------

  set_civic_split: {
    id: 'set_civic_split',
    name: 'Set Civic Split',
    description:
      'How the user would split their public money between locality, region and nation — a statement, never a tax setting. Merges over the split on file; one share rebalances the rest.',
    summary:
      'Record how you would split your public money between locality, region and nation. A statement, not a tax setting.',
    category: 'context',
    icon: Landmark,
    riskLevel: 'low',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'locality_share',
        type: 'number',
        required: false,
        description: 'Whole percent to their locality (e.g. 60)',
      },
      {
        name: 'region_share',
        type: 'number',
        required: false,
        description: 'Whole percent to their region',
      },
      {
        name: 'nation_share',
        type: 'number',
        required: false,
        description: 'Whole percent to their nation',
      },
      {
        name: 'country_code',
        type: 'string',
        required: false,
        description: 'Two-letter country code (e.g. CH). Required the first time.',
      },
      {
        name: 'region',
        type: 'string',
        required: false,
        description: 'Their region, e.g. Zürich. Required the first time.',
      },
      {
        name: 'locality',
        type: 'string',
        required: false,
        description: 'Their locality, e.g. Witikon. Required the first time.',
      },
      {
        name: 'is_public',
        type: 'boolean',
        required: false,
        description: 'Show it on their public profile',
      },
      { name: 'note', type: 'string', required: false, description: 'Why, in a sentence' },
    ],
    examples: [
      'Send 60% of my public money to Witikon',
      'Set my civic split to 50 local, 30 canton, 20 federal',
      'Show my civic split on my profile',
    ],
    enabled: true,
  },

  // ---------- PROFILE ACTIONS ----------

  draft_promotion: {
    id: 'draft_promotion',
    name: 'Draft Promotion',
    description:
      "Get the real posting rules for one or more channels before writing promotional copy, so the draft cannot get the user banned. Returns each channel's hard limits, prohibitions and required disclosures, and says which channels Cat may post to on its own (only Nostr and the user's own OrangeCat timeline). Use it whenever the user wants to promote, announce or share a project anywhere off-platform.",
    summary:
      "Look up a channel's posting rules before drafting a promotion, so the draft follows them.",
    category: 'communication',
    icon: Megaphone,
    riskLevel: 'low',
    // Nothing is published and nothing leaves the account, so there is nothing
    // to confirm. The refusal is the point: the user still does the posting.
    requiresConfirmation: false,
    parameters: [
      {
        name: 'subject',
        type: 'string',
        required: true,
        description: 'What is being promoted — a project title, or its id.',
      },
      {
        name: 'channels',
        type: 'array',
        required: true,
        description:
          'Where the user wants to promote it: orangecat, nostr, x, linkedin, reddit, hackernews, email.',
      },
    ],
    examples: [
      'help me promote my roof repair project on X and Reddit',
      'write a Show HN for this',
      'how should I announce this on LinkedIn',
    ],
    enabled: true,
  },

  update_profile: {
    id: 'update_profile',
    name: 'Update Profile',
    description:
      "Update the user's public profile — handle, name, bio, background, location, or website. Changing the @handle IS supported: the old one keeps redirecting and still receives payments. To make someone findable for a TOPIC use publish_interest instead, which adds a searchable interest rather than rewriting their bio.",
    // ADR-0006 D5. This sat in 'context' (granted by default) with no
    // confirmation, so a brand-new user's Cat could rewrite their public
    // @handle and bio on the strength of a stray sentence. A public profile is
    // an entity of the user's, not Cat's context: default-off, confirm each
    // time. First use goes through grant-on-confirm like any other entity
    // action — one tap allows it, still confirmed every time.
    summary: 'Change your public profile: handle, name, bio, background, location or website.',
    category: 'entities',
    icon: Settings,
    riskLevel: 'medium',
    requiresConfirmation: true,
    parameters: [
      {
        name: 'username',
        type: 'string',
        required: false,
        description: 'New @handle (without the @). The old handle keeps resolving.',
      },
      { name: 'name', type: 'string', required: false, description: 'Display name' },
      {
        name: 'bio',
        type: 'string',
        required: false,
        description: 'Short bio (appears on profile)',
      },
      {
        name: 'background',
        type: 'string',
        required: false,
        description: 'Longer background / about section',
      },
      {
        name: 'website',
        type: 'string',
        required: false,
        description: 'Personal or business website URL',
      },
      { name: 'location_city', type: 'string', required: false, description: 'City' },
      {
        name: 'location_country',
        type: 'string',
        required: false,
        description: 'Country (ISO 2-letter code, e.g. CH, US, DE)',
      },
    ],
    examples: [
      'Change my handle to @catomean',
      "Update my bio to say I'm a freelance photographer",
      'Set my location to Zurich, Switzerland',
      'My website is example.com, add it to my profile',
      "Write a background section based on what I've told you",
    ],
    enabled: true,
  },
};

// Categories with metadata
export const ACTION_CATEGORIES: Record<
  ActionCategory,
  { name: string; description: string; icon: LucideIcon }
> = {
  entities: {
    // The sidebar's own word for what a person owns here.
    name: 'My things',
    description: 'Create and manage your products, services, projects, causes and events',
    icon: Package,
  },
  communication: {
    name: 'Communication',
    description: 'Post to timeline and send messages',
    icon: MessageSquare,
  },
  payments: {
    name: 'Payments',
    // Most of this category is wallets and bookings; "Send Bitcoin" told a new
    // account with two harmless defaults on that Cat could spend.
    description: 'Wallets, bookings and payments',
    icon: Wallet,
  },
  organization: {
    name: 'Organizations',
    description: 'Create and manage organizations',
    icon: Users,
  },
  context: {
    name: 'Memory and notes',
    description: 'What Cat remembers about you, your tasks and reminders',
    icon: FileText,
  },
};

// Export category keys as a tuple for Zod validation (DRY - single source of truth)
export const ACTION_CATEGORY_KEYS = Object.keys(ACTION_CATEGORIES) as [
  ActionCategory,
  ...ActionCategory[],
];

export const RISK_COLORS: Record<ActionRiskLevel, string> = {
  low: 'text-status-positive bg-status-positive-subtle',
  medium: 'text-status-warning bg-status-warning-subtle',
  high: 'text-status-negative bg-status-negative-subtle',
};

/**
 * The actions that move a person's own Bitcoin out of their wallet. Settings
 * keep the warning tone for these; every other high-risk action gets a plain
 * note, because "something high-risk is on" said about Connect Wallet alarmed
 * brand-new accounts for no reason.
 */
export const CAT_SPENDING_ACTION_IDS: readonly string[] = ['send_payment', 'fund_project'];

export const RISK_ICONS: Record<ActionRiskLevel, LucideIcon> = {
  low: ShieldCheck,
  medium: Shield,
  high: ShieldAlert,
};

export default CAT_ACTIONS;
