/**
 * The map — everything a person can do here, in their words, in one place.
 *
 * Two sources feed it and nothing else does:
 *  - the entity registry (fifteen types, each with `plain` copy), grouped by
 *    the intent each type declares;
 *  - FEATURE_CAPABILITIES below, for the handful of things that are not
 *    entities (moving money, the civic split, talking to the Cat).
 *
 * The map page, the create hub's "or browse" link, the how-it-works page and
 * the empty states all render THIS. A capability that is not on the map does
 * not exist as far as a newcomer is concerned, so the test beside this file
 * fails when a registry type is missing from it, when an intent heading has
 * nothing under it, or when copy uses a word the platform does not use.
 */
import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  HandCoins,
  HandHeart,
  Gift,
  Landmark,
  Repeat,
  Route,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { ENTITY_REGISTRY, ENTITY_TYPES, type EntityType } from '@/config/entity-registry';
import { INTENT_LIST, type Intent, type IntentId, type PlainCopy } from '@/config/intents';
import { ROUTES } from '@/config/routes';

export interface Capability extends PlainCopy {
  /** Stable id: the entity type, or a feature key. */
  id: string;
  icon: LucideIcon | typeof BrandMarkIcon;
  /** Where "Start" goes. */
  startHref: string;
  /** Where "See yours" goes, when the capability produces things of yours. */
  mineHref?: string;
  /** Set for registry-backed capabilities, so a consumer can reach the type's metadata. */
  entityType?: EntityType;
  /** Listed first in its section: the door its heading promises. */
  leads?: boolean;
}

export interface CapabilitySection {
  intent: Intent;
  capabilities: Capability[];
}

/**
 * Capabilities that are not entities. Each carries the same plain copy an
 * entity does, so a card on the map is one shape whatever it is backed by.
 */
export const FEATURE_CAPABILITIES: readonly Capability[] = [
  {
    // The giver's door. "Give & raise" listed only ways to ASK for money, so
    // someone who came to help found nothing addressed to them.
    id: 'give',
    intent: 'fund',
    icon: HandHeart,
    leads: true,
    verb: 'Help someone directly',
    what: 'Find a person, a cause or a wishlist and give — straight to their wallet, nothing taken in between, nothing owed back.',
    example: 'A neighbour’s vet bill, a soup kitchen, a laptop for school.',
    steps: [
      'Find them on Discover, or open their page',
      'Choose an amount in your currency',
      'Pay from your wallet — it lands in theirs',
    ],
    startHref: ROUTES.DISCOVER,
  },
  {
    id: 'give_away',
    intent: 'fund',
    icon: Gift,
    verb: 'Give something away',
    what: 'A thing you no longer need, or an hour of your help. No price and nothing owed: you choose who gets it.',
    example: 'A child’s bike, a sofa, help with a tax form.',
    steps: ['Say what you give', 'Choose from those who would like it', 'They say thank you'],
    startHref: ROUTES.GIFTS,
  },
  {
    id: 'matching',
    intent: 'fund',
    icon: UsersRound,
    verb: 'Add to what others give',
    what: 'Promise a sum on top for a few projects. It is divided by how many people gave to each, more than by how much, and you pay the projects yourself.',
    example: 'CHF 1,000 on top for three local projects until the end of March.',
    steps: ['Choose the projects and the sum', 'People give', 'See each project’s part and pay it'],
    startHref: ROUTES.MATCHING,
  },
  {
    // Exchange beside gift, loan and investment: no money at all. Not an
    // entity (it holds nothing in a wallet) — a contract between two people.
    id: 'barter',
    intent: 'earn',
    icon: Repeat,
    verb: 'Trade without money',
    what: 'Your work for their goods, on terms you both agree. Each delivery is marked by the giver and confirmed by the receiver, like a payment.',
    example: 'A website for a winery, paid one bottle a month for three years.',
    steps: [
      'Name the person and what each of you gives',
      'They agree to the terms',
      'Mark each delivery; they confirm it',
    ],
    startHref: ROUTES.BARTER_NEW,
    mineHref: ROUTES.BARTER,
  },
  {
    id: 'ways_to_pay',
    intent: 'money',
    icon: Route,
    verb: 'See every way to pay',
    what: 'Bitcoin, wallets, the apps and banks people already use, currencies, other coins and barter: what each is, who runs it, where to start.',
    example: 'Twint in Zürich, M-Pesa in Nairobi, Pix in São Paulo.',
    steps: ['Open the list', 'Find yours, or search it', 'Tap its start step'],
    startHref: ROUTES.WAYS_TO_PAY,
  },
  {
    id: 'receive',
    intent: 'money',
    icon: ArrowDownToLine,
    verb: 'Get paid by anyone',
    what: 'A link or a QR code that lands money in your wallet — from a friend, a customer, a stranger.',
    example: 'A pay link on your invoice, or a QR code by the till.',
    steps: [
      'Open your pay page',
      'Show the code or send the link',
      'It arrives in your wallet, no fee to us',
    ],
    startHref: ROUTES.RECEIVE,
  },
  {
    id: 'send',
    intent: 'money',
    icon: ArrowUpFromLine,
    verb: 'Send money to anyone',
    what: 'To a person here by name, or to any Lightning address in the world.',
    example: 'Your share of dinner, or paying the plumber.',
    steps: [
      'Pick the person or paste the address',
      'Enter the amount in your currency',
      'Confirm — it settles in seconds',
    ],
    startHref: ROUTES.SEND,
  },
  {
    id: 'request',
    intent: 'money',
    icon: HandCoins,
    verb: 'Ask someone for money',
    what: 'A request that waits until they open it, and turns into a payment when they do.',
    example: '"You owe me 30 for the tickets."',
    steps: [
      'Name the person and the amount',
      'They see it and pay in one tap',
      'Both of you see it settled',
    ],
    startHref: ROUTES.REQUESTS,
    mineHref: ROUTES.REQUESTS,
  },
  {
    id: 'civic_split',
    intent: 'money',
    icon: Landmark,
    verb: 'Say where your public money should go',
    what: 'How you would divide what you owe the public between your locality, your region and your nation — a statement, and where your voluntary giving goes.',
    example: '60% Witikon, 30% Zürich, 10% Switzerland.',
    steps: [
      'Name your three places',
      'Move three sliders',
      'See what the people of your place would choose',
    ],
    startHref: ROUTES.DASHBOARD.CIVIC_SPLIT,
    mineHref: ROUTES.DASHBOARD.CIVIC_SPLIT,
  },
  {
    id: 'cat',
    intent: 'cat',
    icon: BrandMarkIcon,
    verb: 'Ask your Cat to do it',
    what: 'Say what you want in a sentence; the Cat proposes the one thing, you confirm. Every action shows you a card before it happens.',
    example: '"Help me raise money for the school roof."',
    steps: ['Type or say it', 'Read the card', 'Confirm — or change it'],
    startHref: ROUTES.DASHBOARD.CAT,
  },
];

function fromEntity(type: EntityType): Capability {
  const entity = ENTITY_REGISTRY[type];
  return {
    id: type,
    entityType: type,
    icon: entity.icon,
    startHref: entity.createPath,
    mineHref: entity.basePath,
    ...entity.plain,
  };
}

/** Every capability, registry first in registry order, then features. */
export function allCapabilities(): Capability[] {
  return [...ENTITY_TYPES.map(fromEntity), ...FEATURE_CAPABILITIES];
}

/** The map: one section per intent, in intent order, each with its capabilities. */
export function buildCapabilityMap(): CapabilitySection[] {
  const all = allCapabilities();
  return INTENT_LIST.map(intent => ({
    intent,
    capabilities: leadsFirst(all.filter(c => c.intent === intent.id)),
  }));
}

/** The capabilities under one intent — for a surface that shows a single group. */
export function capabilitiesFor(intent: IntentId): Capability[] {
  return leadsFirst(allCapabilities().filter(c => c.intent === intent));
}

function leadsFirst(list: Capability[]): Capability[] {
  return [...list.filter(c => c.leads), ...list.filter(c => !c.leads)];
}

export const CAPABILITY_MAP_PAGE = {
  title: 'What you can do here',
  lede: 'Everything on this page works today, for anyone, under any name, priced in any currency you like and paid to you directly. Start with a sentence, or find the thing you came for.',
} as const;
