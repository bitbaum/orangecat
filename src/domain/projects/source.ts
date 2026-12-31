/**
 * "Update from source": read the place a project's facts are kept, propose new
 * text, and save only what the owner accepts.
 *
 * Reading changes nothing on the page. It leaves a fingerprint of what was read
 * in project_source_checks, and confirming leaves the fingerprint the owner
 * confirmed. When the two differ, the page may be out of date.
 */

import {
  projectSourceRef,
  SOURCE_TEXT_FIELDS,
  type SourceCheck,
  type SourceConfirmation,
  type SourceView,
} from '@/config/project-source';
import { DATABASE_TABLES } from '@/config/database-tables';
import { readEditableRow, updateEntityFields } from '@/domain/entities/update';
import { refuse, type ActResult } from '@/lib/act-result';
import {
  proposalPrompt,
  readProposal,
  readSource,
  sameAddress,
  sourceState,
  type ProfileText,
  type SourceReaders,
  type SourceReading,
  type SourceRecord,
} from '@/lib/source-sync';
import { fingerprint } from '@/lib/source-sync/fingerprint';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import {
  ActorNotPermittedError,
  resolveCreationActor,
} from '@/services/actors/resolveCreationActor';
import {
  callPlatformJson,
  hasPlatformProviders,
  parseJsonLoose,
} from '@/services/cat/platform-llm';
import { projectSourceReaders } from './source-readers';

type Row = Record<string, unknown>;

interface Caller {
  /** The person's own session: what they may not change, this does not change either. */
  supabase: AnySupabaseClient;
  userId: string;
  projectId: string;
}

const MODEL = { temperature: 0.2, maxTokens: 2000, timeoutMs: 30_000 } as const;

const NOT_YOURS = refuse(404, 'There is no project of yours at this address.');
const NO_SOURCE = refuse(400, 'This project has no source yet. Add one under Edit.');

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Whether this person speaks for the owner: a plain member of an organization does not. */
async function speaksForOwner(userId: string, row: Row): Promise<boolean> {
  if (typeof row.actor_id !== 'string') {
    return row.user_id === userId;
  }
  try {
    await resolveCreationActor(userId, row.actor_id);
    return true;
  } catch (error) {
    if (error instanceof ActorNotPermittedError) {
      return false;
    }
    throw error;
  }
}

async function readOwnRow({ supabase, userId, projectId }: Caller): Promise<Row | null> {
  const row = await readEditableRow(supabase, userId, 'project', projectId);
  return row && (await speaksForOwner(userId, row)) ? row : null;
}

const checks = () =>
  fromTable(
    createAdminClient() as unknown as AnySupabaseClient,
    DATABASE_TABLES.PROJECT_SOURCE_CHECKS
  );

async function readRecord(projectId: string): Promise<SourceRecord | null> {
  const { data, error } = await checks().select('*').eq('project_id', projectId).maybeSingle();
  if (error) {
    throw error;
  }
  const row = data as Record<string, string | null> | null;
  return row
    ? {
        sourceUrl: row.source_url ?? '',
        confirmedFingerprint: row.confirmed_fingerprint,
        confirmedAt: row.confirmed_at,
        readFingerprint: row.read_fingerprint,
      }
    : null;
}

/** Remember what was read. A confirmation of another address does not carry over. */
async function rememberReading(
  projectId: string,
  sourceUrl: string,
  read: string,
  before: SourceRecord | null
): Promise<void> {
  const same = before !== null && sameAddress(before.sourceUrl, sourceUrl);
  const { error } = await checks().upsert(
    {
      project_id: projectId,
      source_url: sourceUrl,
      read_fingerprint: read,
      read_at: new Date().toISOString(),
      confirmed_fingerprint: same ? before.confirmedFingerprint : null,
      confirmed_at: same ? before.confirmedAt : null,
    },
    { onConflict: 'project_id' }
  );
  if (error) {
    throw error;
  }
}

function textsOf(row: Row): ProfileText[] {
  return SOURCE_TEXT_FIELDS.map(field => ({ ...field, current: text(row[field.name]) }));
}

async function compare(
  reading: SourceReading,
  row: Row,
  read: string
): Promise<Extract<SourceCheck, { outcome: 'compared' | 'failed' }>> {
  if (!hasPlatformProviders()) {
    return { outcome: 'failed', code: 'provider_unavailable' };
  }
  const texts = textsOf(row);
  const { system, user } = proposalPrompt(reading, texts);
  const answer = await callPlatformJson(system, user, MODEL);
  if (!answer) {
    return { outcome: 'failed', code: 'provider_unavailable' };
  }
  const proposal = readProposal(parseJsonLoose(answer), reading, texts);
  return proposal
    ? { outcome: 'compared', fingerprint: read, ...proposal }
    : { outcome: 'failed', code: 'unparseable_response' };
}

/** Where the page stands against its source, without reading anything. */
export async function viewSource(caller: Caller): Promise<ActResult<SourceView>> {
  const row = await readOwnRow(caller);
  if (!row) {
    return NOT_YOURS;
  }
  const sourceUrl = text(row.source_url);
  if (!sourceUrl) {
    return NO_SOURCE;
  }
  return {
    ok: true,
    data: { state: sourceState(await readRecord(caller.projectId), sourceUrl) },
  };
}

/** Read the source and propose. Nothing on the page changes. */
export async function checkSource(
  caller: Caller,
  { again = false }: { again?: boolean } = {},
  readers: SourceReaders = projectSourceReaders
): Promise<ActResult<SourceCheck>> {
  const row = await readOwnRow(caller);
  if (!row) {
    return NOT_YOURS;
  }
  const sourceUrl = text(row.source_url);
  const ref = projectSourceRef(sourceUrl);
  if (!ref) {
    return NO_SOURCE;
  }
  const result = await readSource(ref, readers);
  if (!result.ok) {
    return refuse(400, result.message);
  }

  const read = fingerprint(result.reading.text);
  const before = await readRecord(caller.projectId);
  await rememberReading(caller.projectId, sourceUrl, read, before);

  const standing = sourceState(before && { ...before, readFingerprint: read }, sourceUrl);
  if (standing.state === 'confirmed' && !again) {
    return { ok: true, data: { outcome: 'unchanged', at: standing.at, fingerprint: read } };
  }
  return { ok: true, data: await compare(result.reading, row, read) };
}

/** Save what the owner accepted, which may be nothing, and note that the page was confirmed. */
export async function confirmSource(
  caller: Caller,
  { fingerprint: seen, accepted }: SourceConfirmation
): Promise<ActResult<{ saved: string[]; at: string }>> {
  const row = await readOwnRow(caller);
  if (!row) {
    return NOT_YOURS;
  }
  const sourceUrl = text(row.source_url);
  const record = await readRecord(caller.projectId);
  if (!record || record.readFingerprint !== seen || !sameAddress(record.sourceUrl, sourceUrl)) {
    return refuse(409, 'The source was read again since. Compare once more.');
  }
  if (accepted.some(({ field, from }) => text(row[field]) !== from)) {
    return refuse(409, 'The text of this page has changed since. Compare once more.');
  }

  if (accepted.length > 0) {
    const result = await updateEntityFields({
      supabase: caller.supabase,
      userId: caller.userId,
      entityType: 'project',
      id: caller.projectId,
      updates: Object.fromEntries(accepted.map(({ field, to }) => [field, to])),
    });
    if (!result.ok) {
      return refuse(400, result.message);
    }
  }
  const at = new Date().toISOString();
  // Only the reading the owner saw is confirmed, not one made in the meantime.
  const { error } = await checks()
    .update({ confirmed_fingerprint: seen, confirmed_at: at })
    .eq('project_id', caller.projectId)
    .eq('read_fingerprint', seen);
  if (error) {
    throw error;
  }
  return { ok: true, data: { saved: accepted.map(({ field }) => field), at } };
}
