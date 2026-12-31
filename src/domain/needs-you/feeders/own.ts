/**
 * What is this person's own to settle, with nobody else held up: a question
 * from their Cat or a bot, a project whose source changed, a match they were
 * never shown, and a draft nobody touched.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_STATUS } from '@/config/database-constants';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import {
  NEEDS_YOU_COPY,
  NEEDS_YOU_GROUP,
  NEEDS_YOU_PER_KIND,
  NEEDS_YOU_TIMES,
} from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import { ownerPathFor } from '@/domain/entities/reach';
import { sourceState } from '@bitbaum/bip-kit/source';
import { fromTable } from '@/lib/supabase/untyped';
import { readWaiting } from '@/services/planner/waiting';
import { rowsOf, type FeedContext, type NeedsYouItem } from '../types';

/** The Cat's and the bots' questions: the list they already had, as rows of this one. */
export async function questions(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const waiting = await readWaiting(ctx.db, ctx.userId, ctx.now);
  return waiting.map(item => ({
    key: `question:${item.id}`,
    kind: 'question' as const,
    group: NEEDS_YOU_GROUP.question,
    text: item.sentence || item.yesDoes,
    detail: NEEDS_YOU_COPY.questionFrom(item.bot?.title ?? null),
    since: item.askedAt,
    action: {
      label: NEEDS_YOU_COPY.act.answer,
      href: item.bot ? ROUTES.AI_ASSISTANTS.TALK_WITH(item.bot.id) : ROUTES.DASHBOARD.CAT,
    },
  }));
}

interface ProjectRow {
  id: string;
  title: string;
  source_url: string | null;
}

interface CheckRow {
  project_id: string;
  source_url: string | null;
  read_fingerprint: string | null;
  read_at: string | null;
  confirmed_fingerprint: string | null;
  confirmed_at: string | null;
}

/** A project whose source says something else than when its owner last confirmed the page. */
export async function changedSources(ctx: FeedContext): Promise<NeedsYouItem[]> {
  if (ctx.actorIds.length === 0) {
    return [];
  }
  const projects = await rowsOf<ProjectRow>(
    fromTable(ctx.db, ENTITY_REGISTRY.project.tableName)
      .select('id, title, source_url')
      .in('actor_id', ctx.actorIds)
      .not('source_url', 'is', null)
      .limit(NEEDS_YOU_PER_KIND)
  );
  if (projects.length === 0) {
    return [];
  }
  const checks = await rowsOf<CheckRow>(
    fromTable(ctx.db, DATABASE_TABLES.PROJECT_SOURCE_CHECKS)
      .select(
        'project_id, source_url, read_fingerprint, read_at, confirmed_fingerprint, confirmed_at'
      )
      .in(
        'project_id',
        projects.map(p => p.id)
      )
  );
  const checkOf = new Map(checks.map(c => [c.project_id, c]));
  const items: NeedsYouItem[] = [];
  for (const project of projects) {
    const check = checkOf.get(project.id);
    if (!check || !project.source_url) {
      continue;
    }
    const state = sourceState(
      {
        sourceUrl: check.source_url ?? '',
        confirmedFingerprint: check.confirmed_fingerprint,
        confirmedAt: check.confirmed_at,
        readFingerprint: check.read_fingerprint,
      },
      project.source_url
    );
    if (state.state !== 'changed') {
      continue;
    }
    items.push({
      // A source that changes again after this is a new thing to look at.
      key: `source:${project.id}:${(check.read_fingerprint ?? '').slice(0, 12)}`,
      kind: 'source',
      group: NEEDS_YOU_GROUP.source,
      text: NEEDS_YOU_COPY.source(project.title),
      since: check.read_at ?? state.at,
      action: {
        label: NEEDS_YOU_COPY.act.source,
        // The owner's block on the project's page, where the button is.
        href: `${ROUTES.PROJECTS.VIEW(project.id)}#source-heading`,
      },
    });
  }
  return items;
}

interface MatchRow {
  id: string;
  message: string | null;
  action_url: string | null;
  created_at: string;
}

/** Matches shown at once. */
const MATCHES_SHOWN = 3;

/**
 * A wish and an offer were matched, and the note about it sits unread in the
 * bell. Matches never reach a phone or a mailbox, so this is where the person
 * first meets one. Opening it reads the note.
 */
export async function untoldMatches(ctx: FeedContext): Promise<NeedsYouItem[]> {
  const rows = await rowsOf<MatchRow>(
    fromTable(ctx.db, DATABASE_TABLES.NOTIFICATIONS)
      .select('id, message, action_url, created_at')
      .eq('user_id', ctx.userId)
      .eq('type', 'match')
      .eq('is_read', false)
      .gte('created_at', new Date(ctx.now.getTime() - NEEDS_YOU_TIMES.matchFreshMs).toISOString())
      .order('created_at', { ascending: false })
      .limit(MATCHES_SHOWN)
  );
  return rows
    .filter(row => row.message && row.action_url)
    .map(row => ({
      key: `match:${row.id}`,
      kind: 'match' as const,
      group: NEEDS_YOU_GROUP.match,
      text: row.message as string,
      since: row.created_at,
      action: { label: NEEDS_YOU_COPY.act.match, href: row.action_url as string },
      act: { type: 'seen' as const, id: row.id },
    }));
}

/** The kinds a person drafts and publishes, each with a title, a status and a last change. */
const LISTED_KINDS: readonly EntityType[] = [
  'project',
  'product',
  'service',
  'cause',
  'asset',
  'event',
];

interface DraftRow {
  id: string;
  title: string | null;
  updated_at: string | null;
  created_at: string | null;
}

/** A title nobody meant for anyone: a try-out is not a thing to nag about. */
const isTryOut = (title: string): boolean =>
  /\b(test(ing)?|demo|sample|example|untitled|placeholder|dummy|asdf|foo|lorem)\b/i.test(title);

/**
 * Drafts untouched for three days and less than a month: ONE row for the
 * oldest, the rest counted in its sentence. It opens that draft, not a list
 * to find it in.
 */
export async function staleDrafts(ctx: FeedContext): Promise<NeedsYouItem[]> {
  if (ctx.actorIds.length === 0) {
    return [];
  }
  const before = new Date(ctx.now.getTime() - NEEDS_YOU_TIMES.draftUntouchedMs).toISOString();
  // Past a month a draft is put away, not forgotten: it stays in My things and is not raised.
  const after = new Date(ctx.now.getTime() - NEEDS_YOU_TIMES.draftPutAwayMs).toISOString();
  const perKind = await Promise.all(
    LISTED_KINDS.map(async type => {
      const rows = await rowsOf<DraftRow>(
        fromTable(ctx.db, ENTITY_REGISTRY[type].tableName)
          .select('id, title, updated_at, created_at')
          .in('actor_id', ctx.actorIds)
          .eq('status', ENTITY_STATUS.DRAFT)
          .lt('updated_at', before)
          .gte('updated_at', after)
          .order('updated_at', { ascending: true })
          .limit(NEEDS_YOU_PER_KIND)
      ).catch((): DraftRow[] => []);
      return rows.map(row => ({ type, row }));
    })
  );
  const stale = perKind
    .flat()
    .filter(({ row }) => row.title && !isTryOut(row.title))
    .sort((a, b) => (a.row.updated_at ?? '').localeCompare(b.row.updated_at ?? ''));
  const oldest = stale[0];
  if (!oldest) {
    return [];
  }
  return [
    {
      key: `draft:${oldest.row.id}`,
      kind: 'draft',
      group: NEEDS_YOU_GROUP.draft,
      text: NEEDS_YOU_COPY.draft(oldest.row.title as string, stale.length - 1),
      since: oldest.row.updated_at ?? oldest.row.created_at ?? ctx.now.toISOString(),
      action: {
        label: NEEDS_YOU_COPY.act.draft,
        href: ownerPathFor(oldest.type, { id: oldest.row.id }),
      },
    },
  ];
}
