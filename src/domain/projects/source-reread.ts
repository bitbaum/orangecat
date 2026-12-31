/**
 * Has a project's source changed since its owner confirmed the page?
 *
 * Read the source again and keep its fingerprint: that is all. No model is
 * asked, nothing is proposed and nothing on the page changes; the owner still
 * presses "Update from source" to see what is different (source-compare.ts,
 * which this file must never import: it asks a model).
 *
 * A project is read at most once a day, and only once its owner has confirmed
 * the page: without a confirmation there is nothing a new reading could differ
 * from. The day is taken BEFORE the source is read, so two open tabs read it
 * once, and a source that does not answer is tried again tomorrow, not on
 * every page view.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { NEEDS_YOU_TIMES } from '@/config/needs-you';
import { projectFactRefs } from '@/config/project-source';
import { readSources, sameAddress, type SourceReaders } from '@/lib/source-sync';
import { fingerprint } from '@/lib/source-sync/fingerprint';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import type { SourceView } from '@/config/project-source';
import type { ActResult } from '@/lib/act-result';
import { createAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/utils/logger';
import { readOwnRow, text, viewSource, type Caller } from './source';
import { projectSourceReaders } from './source-readers';

export type Reread =
  /** Read now, and it says something else than what was confirmed. */
  | 'changed'
  /** Read now, and it says the same. */
  | 'same'
  /** Not read: no source, never confirmed, read within the day, or it did not answer. */
  | 'skipped';

interface CheckRow {
  source_url: string | null;
  read_at: string | null;
  confirmed_fingerprint: string | null;
  confirmed_at: string | null;
}

/**
 * Read one project's source again if its day has passed. `admin` is the
 * server's client (the table has no policies); the caller has already made
 * sure the project is this person's.
 *
 * What is read is what the owner's comparison reads (source-compare.ts): the
 * source, and the project's website with it. If the website does not answer
 * this time, the source by itself can only be judged against a confirmation
 * that was made without the website too; otherwise nothing is said, and
 * tomorrow it is read again. A website having a bad day is not a changed source.
 */
export async function rereadSourceIfDue(
  admin: AnySupabaseClient,
  projectId: string,
  sourceUrl: string | null | undefined,
  now: Date = new Date(),
  readers: SourceReaders = projectSourceReaders,
  websiteUrl: string | null = null
): Promise<Reread> {
  const refs = projectFactRefs({ source_url: sourceUrl, website_url: websiteUrl });
  if (!refs || !sourceUrl) {
    return 'skipped';
  }
  const table = () => fromTable(admin, DATABASE_TABLES.PROJECT_SOURCE_CHECKS);
  const { data } = (await table()
    .select('source_url, read_at, confirmed_fingerprint, confirmed_at')
    .eq('project_id', projectId)
    .maybeSingle()) as { data: CheckRow | null };
  if (
    !data?.confirmed_fingerprint ||
    !data.confirmed_at ||
    !sameAddress(data.source_url ?? '', sourceUrl)
  ) {
    return 'skipped';
  }
  const dueBefore = new Date(now.getTime() - NEEDS_YOU_TIMES.sourceRereadMs).toISOString();
  if (data.read_at && data.read_at > dueBefore) {
    return 'skipped';
  }
  // Take the day first: only the request whose update finds the old time reads.
  const { data: taken } = (await table()
    .update({ read_at: now.toISOString() })
    .eq('project_id', projectId)
    .or(`read_at.is.null,read_at.lt."${dueBefore}"`)
    .select('project_id')) as { data: Array<{ project_id: string }> | null };
  if (!taken || taken.length === 0) {
    return 'skipped';
  }
  const result = await readSources(refs.source, refs.website, readers);
  if (!result.ok) {
    return 'skipped';
  }
  const read = fingerprint(result.reading.text);
  if (result.notRead.length > 0 && read !== data.confirmed_fingerprint) {
    return 'skipped';
  }
  const { error } = (await table()
    .update({ read_fingerprint: read })
    .eq('project_id', projectId)) as { error: unknown };
  if (error) {
    throw error;
  }
  return read === data.confirmed_fingerprint ? 'same' : 'changed';
}

/** Projects read per visit: a person with more is looked at over several visits. */
const PROJECTS_PER_VISIT = 5;
/** How long a visit waits for sources; a slow one finishes by itself and shows next time. */
const VISIT_WAIT_MS = 6_000;

const waitAtMost = (work: Promise<unknown>, ms: number): Promise<unknown> =>
  Promise.race([work, new Promise(resolve => setTimeout(resolve, ms))]);

/**
 * The owner opened their project: read its source again if its day has
 * passed, then say where the page stands. Anybody else gets what
 * `viewSource` answers them, and nothing is read.
 */
export async function viewSourceOnOpen(
  caller: Caller,
  readers: SourceReaders = projectSourceReaders
): Promise<ActResult<SourceView>> {
  const row = await readOwnRow(caller);
  if (row) {
    const admin = createAdminClient() as unknown as AnySupabaseClient;
    const reread = rereadSourceIfDue(
      admin,
      caller.projectId,
      text(row.source_url),
      new Date(),
      readers,
      text(row.website_url) || null
    ).catch(error => {
      logger.warn('a project source could not be read again', { error }, 'SourceReread');
    });
    await waitAtMost(reread, VISIT_WAIT_MS);
  }
  return viewSource(caller);
}

/**
 * Opening Home: read again the sources of this person's projects whose day
 * has passed. Answers how many turned out changed within the wait. Never
 * throws: a source that cannot be read is not a reason for Home to fail.
 */
export async function rereadSourcesOf(
  admin: AnySupabaseClient,
  actorIds: readonly string[],
  now: Date = new Date(),
  readers: SourceReaders = projectSourceReaders
): Promise<number> {
  if (actorIds.length === 0) {
    return 0;
  }
  try {
    const { data } = (await fromTable(admin, ENTITY_REGISTRY.project.tableName)
      .select('id, source_url, website_url')
      .in('actor_id', [...actorIds])
      .not('source_url', 'is', null)
      .limit(PROJECTS_PER_VISIT * 4)) as {
      data: Array<{ id: string; source_url: string | null; website_url: string | null }> | null;
    };
    let changed = 0;
    let read = 0;
    const work = (async () => {
      for (const project of data ?? []) {
        if (read >= PROJECTS_PER_VISIT) {
          break;
        }
        const outcome = await rereadSourceIfDue(
          admin,
          project.id,
          project.source_url,
          now,
          readers,
          project.website_url
        );
        if (outcome !== 'skipped') {
          read += 1;
        }
        if (outcome === 'changed') {
          changed += 1;
        }
      }
    })().catch(error => {
      logger.warn('a project source could not be read again', { error }, 'SourceReread');
    });
    await waitAtMost(work, VISIT_WAIT_MS);
    return changed;
  } catch (error) {
    logger.warn('project sources could not be read again', { error }, 'SourceReread');
    return 0;
  }
}
