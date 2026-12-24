'use client';

import { useState, type ReactNode } from 'react';
import Link from '@/components/ui/Link';
import { ArrowRight, ChevronDown, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  CREATE_CATEGORY_LABELS,
  CREATE_OPTIONS,
  CREATE_PAGE,
  CREATE_PLANNER_ROWS,
  CREATE_RAISE_ROW,
  groupCreateOptions,
  type CreateOption,
  type CreateOptionCategory,
  type PlannerCreateKind,
} from '@/config/create-options';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';

interface CreateOptionListProps {
  /** Called after a row is chosen (a sheet closes itself). */
  onNavigate?: () => void;
  /**
   * Opens the small form for a to-do or a calendar entry where the list is.
   * Without it (a visitor) those two rows lead to their pages.
   */
  onPlan?: (kind: PlannerCreateKind) => void;
  /** Anything a surface adds of its own, drawn above the way to the full map. */
  extra?: ReactNode;
  /**
   * The create page for the kind of thing on screen (the phone tab bar passes
   * the page's own kind). That row is drawn right after the daily things.
   */
  suggestedHref?: string;
  className?: string;
}

const ROW = 'flex min-h-14 w-full items-center gap-3 px-3 py-3 text-left hover:bg-surface-overlay';
const LIST = 'divide-y divide-subtle rounded-lg border border-default bg-surface-base';
const HEADING = 'mb-2 text-xs font-semibold uppercase tracking-wider text-fg-secondary';

const BOT_HREF = ENTITY_REGISTRY.ai_assistant.createPath;
/** Shown up front, in this order; what is left waits under "More options". */
const SHOWN_CATEGORIES: readonly CreateOptionCategory[] = ['earn', 'fund'];
const TOGETHER_HIDDEN = new Set<string>([ENTITY_REGISTRY.circle.createPath]);

const inCategory = (category: CreateOptionCategory) =>
  CREATE_OPTIONS.filter(option => option.category === category);

/**
 * The one create list: the /create page and the Create sheet (the phone's plus
 * and the header's) render this, so they have one row anatomy (icon tile, what
 * you came to do, one example, the type's name) and one order. The daily
 * things come first: most of what a person makes is a post or a to-do. Then
 * what they can offer or raise money for, then a bot, then doing something
 * with others, then the rest and the way to the full map.
 */
export function CreateOptionList({
  onNavigate,
  onPlan,
  extra,
  suggestedHref,
  className,
}: CreateOptionListProps) {
  const [showMore, setShowMore] = useState(false);
  const suggested = suggestedHref
    ? CREATE_OPTIONS.find(option => option.href === suggestedHref)
    : undefined;
  const bot = CREATE_OPTIONS.find(option => option.href === BOT_HREF);
  const together = inCategory('together').filter(option => !TOGETHER_HIDDEN.has(option.href));

  const shown = new Set<string>([
    ...SHOWN_CATEGORIES.flatMap(inCategory).map(option => option.href),
    ...inCategory('content').map(option => option.href),
    ...together.map(option => option.href),
    BOT_HREF,
  ]);
  const moreGroups = groupCreateOptions(CREATE_OPTIONS.filter(option => !shown.has(option.href)));

  const row = (option: CreateOption) => (
    <li key={option.href}>
      <Link href={option.href} onClick={onNavigate} className={ROW}>
        <RowBody
          icon={option.icon}
          name={option.name}
          line={option.description}
          typeLabel={option.typeLabel}
        />
      </Link>
    </li>
  );

  return (
    <div className={cn('space-y-6', className)}>
      <Group id="content" label={CREATE_CATEGORY_LABELS.content}>
        {inCategory('content').map(row)}
        {CREATE_PLANNER_ROWS.map(({ kind, href, name, description, icon }) => (
          <li key={kind}>
            {onPlan ? (
              <button type="button" data-plan={kind} onClick={() => onPlan(kind)} className={ROW}>
                <RowBody icon={icon} name={name} line={description} />
              </button>
            ) : (
              <Link href={href} onClick={onNavigate} className={ROW}>
                <RowBody icon={icon} name={name} line={description} />
              </Link>
            )}
          </li>
        ))}
      </Group>

      {suggested && (
        <Group id="for-this-page" label={CREATE_PAGE.forThisPage}>
          {row(suggested)}
        </Group>
      )}

      {SHOWN_CATEGORIES.map(category => (
        <Group key={category} id={category} label={CREATE_CATEGORY_LABELS[category]}>
          {/* Most people who need money arrive with a need, not a type. */}
          {category === 'fund' && (
            <li>
              <Link href={CREATE_RAISE_ROW.href} onClick={onNavigate} className={ROW}>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-fg-primary">
                    {CREATE_RAISE_ROW.title}
                  </span>
                  <span className="block text-sm text-fg-secondary">
                    {CREATE_RAISE_ROW.description}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-fg-tertiary" aria-hidden />
              </Link>
            </li>
          )}
          {inCategory(category)
            .filter(option => option.href !== BOT_HREF)
            .map(row)}
        </Group>
      ))}

      {bot && (
        <Group id="bot" label={CREATE_PAGE.bot}>
          {row(bot)}
        </Group>
      )}

      <Group id="together" label={CREATE_CATEGORY_LABELS.together}>
        {together.map(row)}
      </Group>

      {moreGroups.length > 0 && (
        <div className="space-y-4">
          <button
            type="button"
            aria-expanded={showMore}
            onClick={() => setShowMore(open => !open)}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-default bg-surface-base px-3 py-2.5 text-left text-sm font-medium text-fg-secondary transition-colors hover:bg-surface-overlay hover:text-fg-primary"
          >
            <span>{CREATE_PAGE.more}</span>
            <ChevronDown
              className={cn('h-4 w-4 shrink-0 transition-transform', showMore && 'rotate-180')}
              aria-hidden
            />
          </button>
          {showMore &&
            moreGroups.map(group => (
              <Group key={group.category} id={`more-${group.category}`} label={group.label}>
                {group.items.map(row)}
              </Group>
            ))}
        </div>
      )}

      {extra}

      <div className={LIST}>
        <Link
          href={ROUTES.WHAT_YOU_CAN_DO}
          onClick={onNavigate}
          className={cn(ROW, 'min-h-11 rounded-lg text-sm text-fg-secondary')}
        >
          <span className="min-w-0 flex-1">{CREATE_PAGE.browseAll}</span>
          <ArrowRight className="h-4 w-4 shrink-0 text-fg-tertiary" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

function Group({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`create-${id}`}>
      <h2 id={`create-${id}`} className={HEADING}>
        {label}
      </h2>
      <ul className={LIST}>{children}</ul>
    </section>
  );
}

function RowBody({
  icon: Icon,
  name,
  line,
  typeLabel,
}: {
  icon: LucideIcon;
  name: string;
  line: string;
  typeLabel?: string;
}) {
  return (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-raised">
        <Icon className="h-5 w-5 text-fg-primary" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-fg-primary">{name}</span>
        <span className="block text-sm text-fg-secondary">{line}</span>
      </span>
      {typeLabel && <span className="shrink-0 text-xs text-fg-secondary">{typeLabel}</span>}
    </>
  );
}
