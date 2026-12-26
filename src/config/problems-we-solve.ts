/**
 * "What it solves" — the homepage's answer to "what is this actually for?"
 *
 * Each entry is a concrete situation a real person or community is in, then
 * what happens on OrangeCat, then the ONE entity type that does it. The type is
 * the link: its name, icon, verb and create path all come from
 * ENTITY_REGISTRY, so the card can never point at a feature that does not
 * exist or describe it in words the rest of the product does not use.
 *
 * Honesty rule: every `solution` describes something that works today. A
 * roadmap item (other payment rails, E2E messaging) does not belong here.
 */

import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { FEATURE_CAPABILITIES } from '@/config/capability-map';
import { DISCOVER_TYPE_SLUGS } from '@/config/discover-tabs';
import { ROUTES } from '@/config/routes';

/** The capabilities that are not entities but answer a problem (barter is a contract). */
export type ProblemFeature = 'barter';

interface ProblemBase {
  id: string;
  /** The situation, in the words of the person in it. */
  problem: string;
  /** What happens here — who does what, where the money goes. */
  solution: string;
  /**
   * Set for the giver's side: the action is not "make one of these" but "find
   * one to back", so it opens Discover on this type with this label.
   */
  browse?: string;
}

/**
 * Exactly one of: the entity type that does it, or the feature capability
 * that does it. Either drives the icon, the verb and the link.
 */
export type ProblemWeSolve = ProblemBase &
  ({ entityType: EntityType; feature?: never } | { feature: ProblemFeature; entityType?: never });

/** The icon, verb and start link of whatever answers a problem. */
export function problemDoer(item: ProblemWeSolve) {
  if (item.entityType) {
    const meta = ENTITY_REGISTRY[item.entityType];
    return { icon: meta.icon, verb: meta.plain.verb, startHref: meta.createPath };
  }
  const feature = FEATURE_CAPABILITIES.find(c => c.id === item.feature);
  if (!feature) {
    throw new Error(`problems-we-solve: no capability "${item.feature}"`);
  }
  return { icon: feature.icon, verb: feature.verb, startHref: feature.startHref };
}

/** Where an answer's one action goes: make the thing, or — for a giver — find one. */
export function problemAction(item: ProblemWeSolve): { href: string; label: string } | null {
  return item.browse && item.entityType
    ? { href: ROUTES.DISCOVER_TYPE(DISCOVER_TYPE_SLUGS[item.entityType]), label: item.browse }
    : null;
}

export interface ProblemScale {
  id: 'people' | 'society' | 'helping';
  title: string;
  subtitle: string;
  items: readonly ProblemWeSolve[];
}

export const PROBLEMS_SECTION = {
  title: 'What it solves',
  subtitle:
    'Real problems, small and large. In each one your Cat does the setup, people pay each other directly, and nobody in the middle takes a cut or can freeze the money.',
} as const;

export const PROBLEM_SCALES: readonly ProblemScale[] = [
  {
    id: 'people',
    title: 'For you',
    subtitle: 'The problems a single person runs into this month.',
    items: [
      {
        id: 'skills-no-income',
        problem: '“I can do something useful, but I don’t know how to get paid for it.”',
        solution:
          'Tell your Cat what you can do. It writes the service page, sets a price and gives you one link to share. Clients pay you directly, from anywhere.',
        entityType: 'service',
      },
      {
        id: 'short-month',
        problem: '“I need 500 to get through the month, and the bank says no.”',
        solution:
          'Borrow from people who know you, on terms you both agree: how much, how long, how it is repaid. The terms are written down where you both can see them.',
        entityType: 'loan',
      },
      {
        id: 'specific-need',
        problem: '“My kid needs a laptop for school, and asking for money feels wrong.”',
        solution:
          'List the exact things you need and share the link. Someone buys one, and you see it arrive. Nobody has to wonder where the money went.',
        entityType: 'wishlist',
      },
      {
        id: 'idle-things',
        problem: '“I own things that sit unused most of the week.”',
        solution:
          'A spare room, a camera or a car can earn rent, or back a loan. Your Cat lists it, so people nearby can find it and pay to use it.',
        entityType: 'asset',
      },
      {
        id: 'shared-purse',
        problem: '“Four of us are saving together, and someone always ends up holding the money.”',
        solution:
          'Start a group and set up a savings circle in it. Each time, all of you pay the one whose turn it is, so there is no pot to hold, and everyone sees who has paid.',
        entityType: 'group',
      },
      {
        // Exchange, beside gift, loan and investment: no money at all.
        id: 'paid-in-kind',
        problem: '“They can’t pay me in money, but they have something I need.”',
        solution:
          'Barter. Build a winery’s website and be paid one bottle a month for three years. You both agree to the terms, and each delivery is marked by the giver and confirmed by the receiver, like a payment.',
        feature: 'barter',
      },
      {
        id: 'locked-out',
        problem: '“I have no bank account, or no papers, or my account was frozen.”',
        solution:
          'Use any name. Connect a wallet you control, and money lands there directly. It never sits with us, so there is nothing for anyone to freeze.',
        entityType: 'wallet',
      },
    ],
  },
  {
    id: 'society',
    title: 'For everyone',
    subtitle: 'The problems a street, a town or a field has, and nobody owns.',
    items: [
      {
        id: 'public-goods',
        problem: 'Work everyone relies on, and nobody pays for.',
        solution:
          'An open-source library, a soup kitchen or a community garden gets ongoing support straight from the people who rely on it. All of it reaches the recipient.',
        entityType: 'cause',
      },
      {
        id: 'local-outcome',
        problem:
          'A school roof, a village well. Everyone agrees it’s needed, and nobody has the money.',
        solution:
          'Set a target and milestones that backers can hold you to. Money arrives as people give, and you report on each milestone in public.',
        entityType: 'project',
      },
      {
        id: 'unasked-questions',
        problem: 'Questions nobody is paid to answer.',
        solution:
          'Soil health in your valley, or the off-label use of a cheap drug. The people who want the answer pay for the research, and the findings are published openly.',
        entityType: 'research',
      },
      {
        id: 'small-capital',
        problem: 'Small businesses can’t get capital, and neighbours can’t invest in them.',
        solution:
          'A bakery raises money for a second oven in exchange for 5% of profits, from the people who buy its bread. No bank and no fund in between.',
        entityType: 'investment',
      },
      {
        id: 'shared-decisions',
        problem: 'Groups argue over shared money, and nobody trusts how the decision was made.',
        solution:
          'A Verein, co-op or neighbourhood fund keeps a shared treasury and its members decide together how it is spent, and by which rules.',
        entityType: 'group',
      },
      {
        id: 'bring-people-together',
        problem: 'Repair cafés and meetups fold because nobody covers the costs.',
        solution:
          'Set a date and a place, free or ticketed. The tickets cover the costs before anyone arrives, so the organiser isn’t left paying the difference.',
        entityType: 'event',
      },
    ],
  },
  {
    // The other side of every problem above: someone who can help. Money comes
    // with no strings (a gift), some strings (a loan, paid back) or more (a
    // share in what it earns) — the spectrum the platform exists for. Each
    // answer opens real listings to back, not a form.
    id: 'helping',
    title: 'To help',
    subtitle:
      'Share what you have: as a gift with no strings attached, a loan you get back, or a share in what it earns. Every franc goes straight from you to them.',
    items: [
      {
        id: 'give-directly',
        problem: '“I have more than I need this month, and I want it to reach someone directly.”',
        solution:
          'Back a person or a cause you choose, as a gift: nothing is owed back. It goes from your wallet to theirs, nobody takes a cut, and a cause can publish where every payment went.',
        entityType: 'cause',
        browse: 'See causes to back',
      },
      {
        id: 'give-things',
        problem: '“I’d rather give the thing than the money.”',
        solution:
          'A wishlist names exact things: a laptop for school, winter tyres. Pay for one and the person sees it arrive, so nobody wonders what the money became.',
        entityType: 'wishlist',
        browse: 'See wishlists',
      },
      {
        id: 'give-to-a-goal',
        problem: '“I want to help something get built, and see that it was.”',
        solution:
          'A project has a target and milestones. Back it, and follow each milestone as the team reports on it in public.',
        entityType: 'project',
        browse: 'See projects to back',
      },
      {
        id: 'lend',
        problem: '“I’d help, but I need the money back.”',
        solution:
          'Lend instead of giving. How much, for how long and how it is repaid are agreed and written where both of you can see them. Some strings: you get it back.',
        entityType: 'loan',
        browse: 'See who needs a loan',
      },
      {
        id: 'invest',
        problem: '“If it works out, I’d like a share.”',
        solution:
          'Invest in something you believe in, like a bakery’s second oven for 5% of its profits. More strings: a share of what it earns, on terms both sides agreed to.',
        entityType: 'investment',
        browse: 'See investments',
      },
      {
        id: 'fund-a-question',
        problem: '“I want an answer nobody is paid to find.”',
        solution:
          'Fund research directly, with the people who want the same answer. The findings are published for everyone.',
        entityType: 'research',
        browse: 'See research to fund',
      },
    ],
  },
] as const;
