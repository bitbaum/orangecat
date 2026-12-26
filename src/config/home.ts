/**
 * The public home page's words, chapter by chapter.
 *
 * The page is seven screens: the promise, the Cat, how money moves, what
 * people do together, what it solves, what people have listed, and the start. Each chapter says one thing
 * and holds one action. Every figure and claim here is read from the config
 * that makes it true (FEE_CLAIMS, PAYMENT_METHOD_IDS, CAT_FREE_DAILY_LIMIT),
 * so the page changes when the product does.
 *
 * The hero's own words are HERO_COPY (config/landing-page.ts), which is the
 * brand promise; "Made on OrangeCat" is HOME_MAKERS_COPY and "What it solves"
 * is PROBLEMS_SECTION, beside the data they title.
 */
import { CAT_FREE_DAILY_LIMIT } from '@/config/cat-plans';
import { FEE_CLAIMS } from '@/config/landing-page';
import { DISCOVER_TYPE_SLUGS } from '@/config/discover-tabs';
import { PAYMENT_METHOD_IDS, PAYMENT_METHODS } from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';

/** Named rails a page can list beside Bitcoin: every id but the free-text "other". */
const LISTED_RAILS = PAYMENT_METHOD_IDS.filter(id => id !== 'other');

export const HOME_COPY = {
  /** Under the fold's actions: three facts, each true of the product today. */
  facts: [
    { figure: FEE_CLAIMS.platformFee, label: 'Platform fee' },
    { figure: 'Yours', label: 'The wallet it lands in' },
    { figure: 'Open', label: 'Source code, MIT licence' },
  ],
  cat: {
    kicker: 'Your Cat',
    /** Over the composer: whose door this is. */
    door: 'The Cat',
    title: ['Say it once.', 'Your Cat sets it up.'],
    lede: `Every account comes with a Cat: an AI agent that writes the page, sets the price and gives you one link to share. Try it here. One real answer, no account, and ${CAT_FREE_DAILY_LIMIT} messages a day once you have one.`,
  },
  direct: {
    kicker: 'The money',
    title: ['Paid to you.', 'Not through us.'],
    lede: 'A payment goes from the person paying straight to your own wallet. OrangeCat takes no cut, never holds the money, and so has nothing to freeze.',
    from: 'They pay',
    to: 'Your wallet',
    between: 'Nobody in between',
    figures: [
      { figure: FEE_CLAIMS.platformFee, label: 'taken by OrangeCat' },
      { figure: FEE_CLAIMS.creatorShare, label: 'reaches your wallet' },
      { figure: String(LISTED_RAILS.length), label: 'other ways to pay you, on the same page' },
    ],
    rails: `Bitcoin and Lightning are built in. Your page can also list ${PAYMENT_METHODS.twint.name}, ${PAYMENT_METHODS.paypal.name}, a bank account and the rest, so nobody has to own Bitcoin to pay you.`,
    more: 'How it works',
  },
  together: {
    kicker: 'Together',
    title: ['Some things', 'take more than one.'],
    lede: 'Ways to use money with other people. You pay each other directly, and nobody holds the pot: not us, not one of you.',
    drawing: 'Five people each pay the sixth. Next time it is somebody else’s turn.',
    ways: [
      {
        title: 'Fund it together, or not at all',
        line: 'Say what you would give. Nobody pays until enough people are in. If it falls short, nobody pays.',
        href: ROUTES.DISCOVER_TYPE(DISCOVER_TYPE_SLUGS.project),
      },
      {
        title: 'Save in a circle',
        line: 'Each of you pays the same sum every month. Each month, another one of you receives it all.',
        href: ROUTES.DASHBOARD.GROUPS_CREATE,
      },
      {
        title: 'Add to what others give',
        line: 'Promise a sum for a few projects. The more people give to one, the larger its part.',
        href: ROUTES.MATCHING,
      },
      {
        title: 'Give something away',
        line: 'A bike, or an hour of help. No price, and nobody owes anything.',
        href: ROUTES.GIFTS,
      },
    ],
    more: { label: 'How each of them works', href: `${ROUTES.BLOG}/nobody-holds-the-pot` },
  },
  problems: {
    kicker: 'What it solves',
  },
  makers: {
    kicker: 'Live now',
  },
  final: {
    title: ['Free to start.', `${FEE_CLAIMS.platformFee} to sell.`],
    lede: 'An account, a page of your own and a Cat. Under any name you choose.',
    second: 'See what you can do',
  },
} as const;
