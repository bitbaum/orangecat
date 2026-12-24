import { CalendarPlus, FileText, ListChecks, MessageSquare, type LucideIcon } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { getEntitiesForCreateMenu, type EntityMetadata } from '@/config/entity-registry';
import { INTENT_IDS, INTENTS, type IntentId } from '@/config/intents';

/** Writing ("content") first, then the registry's intents in their order. */
export type CreateOptionCategory = 'content' | IntentId;

export interface CreateOption {
  /** What the person came to do: the registry's `plain.verb` for an entity. */
  name: string;
  /** One concrete line: the registry's `plain.example` for an entity. */
  description: string;
  /** The type's name, shown small so the row still matches the page it opens. */
  typeLabel?: string;
  href: string;
  icon: LucideIcon;
  category: CreateOptionCategory;
}

export const CREATE_PAGE = {
  title: 'Create',
  lede: 'Write something, plan something, or start something new.',
  /** The field on top: the words go to the Cat, which prepares it. */
  say: 'Say what you want to make',
  sayPlaceholder: 'Sell my old bike for 200 francs',
  /** The way out for the person the list does not answer: the map. */
  browseAll: 'Not sure which one? See everything you can do, explained.',
  /** Heading over the row for the kind of thing the page shows. */
  forThisPage: 'For this page',
  /** Heading over the one row that makes a bot. */
  bot: 'A helper of your own',
  more: 'More options: loans, investments, wallets, documents',
} as const;

/** Group headings: the daily things, then the intents' own titles. */
export const CREATE_CATEGORY_LABELS: Record<CreateOptionCategory, string> = {
  content: 'Every day',
  ...(Object.fromEntries(INTENT_IDS.map(id => [id, INTENTS[id].title])) as Record<
    IntentId,
    string
  >),
};

/** The row for the person who arrives with a need rather than a type. */
export const CREATE_RAISE_ROW = {
  title: 'Need money for something?',
  description: 'Say what you need — the Cat prices it and writes the page.',
  href: ROUTES.RAISE,
} as const;

/** What the sheet hands the Cat: a bare "old bike, 200" would read as small talk. */
export const createAskFor = (words: string): string => `Make this for me: ${words}`;

/** A to-do and a calendar entry: added right in the sheet, by the planner's own form. */
export type PlannerCreateKind = 'task' | 'calendar';

export interface PlannerCreateRow {
  kind: PlannerCreateKind;
  name: string;
  description: string;
  icon: LucideIcon;
  /** Its page, for a visitor: adding needs an account, and the page asks for one. */
  href: string;
}

export const CREATE_PLANNER_ROWS: readonly PlannerCreateRow[] = [
  {
    kind: 'task',
    name: 'To-do',
    description: 'Something you mean to do, with a day if it has one',
    icon: ListChecks,
    href: ROUTES.DASHBOARD.TASKS,
  },
  {
    kind: 'calendar',
    name: 'Calendar entry',
    description: 'Somewhere to be, with a day and a time',
    icon: CalendarPlus,
    href: ROUTES.DASHBOARD.CALENDAR,
  },
];

// Every human-facing create surface reads the registry's plain copy, never
// the type name alone (entity-registry.ts, `plain`), and groups by intent
// (intents.ts). The three choosers used to show "Product" / "Sell products"
// grouped by an internal category.
function optionFromEntity(entity: EntityMetadata): CreateOption {
  return {
    name: entity.plain.verb,
    description: entity.plain.example,
    typeLabel: entity.name,
    href: entity.createPath,
    icon: entity.icon,
    category: entity.plain.intent,
  };
}

function byIntent(entities: EntityMetadata[]): EntityMetadata[] {
  return INTENT_IDS.flatMap(intent => entities.filter(entity => entity.plain.intent === intent));
}

export function buildCreateOptions(): CreateOption[] {
  const post: CreateOption = {
    name: 'Post',
    description: 'A short update on your timeline',
    href: `${ROUTES.TIMELINE}?compose=true`,
    icon: MessageSquare,
    category: 'content',
  };
  const article: CreateOption = {
    name: 'Article',
    description: 'Something longer, a draft until you publish it',
    href: ROUTES.ARTICLES_NEW,
    icon: FileText,
    category: 'content',
  };
  return [post, article, ...byIntent(getEntitiesForCreateMenu()).map(optionFromEntity)];
}

export const CREATE_OPTIONS = buildCreateOptions();

export interface CreateOptionGroup {
  category: CreateOptionCategory;
  label: string;
  items: CreateOption[];
}

/** Consecutive options of one category, with the heading each group shows. */
export function groupCreateOptions(options: CreateOption[] = CREATE_OPTIONS): CreateOptionGroup[] {
  const groups: CreateOptionGroup[] = [];
  for (const option of options) {
    const last = groups[groups.length - 1];
    if (last && last.category === option.category) {
      last.items.push(option);
    } else {
      groups.push({
        category: option.category,
        label: CREATE_CATEGORY_LABELS[option.category],
        items: [option],
      });
    }
  }
  return groups;
}
