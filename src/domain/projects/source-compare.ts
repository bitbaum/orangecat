/**
 * "Update from source": read the place a project's facts are kept and propose
 * new text. Asks a model, so only the owner's click may lead here
 * (__tests__/unit/ci/no-background-ai.test.ts). Saves nothing on the page.
 */

import { projectFactRefs, SOURCE_TEXT_FIELDS, type SourceCheck } from '@/config/project-source';
import { refuse, type ActResult } from '@/lib/act-result';
import {
  propose,
  sourceAddress,
  sourceState,
  type ProfileText,
  type SourceReaders,
} from '@bitbaum/bip-kit/source';
import { read, type Facts } from '@bitbaum/bip-kit/source/server';
import { callPlatformJson, hasPlatformProviders } from '@/services/cat/platform-llm';
import {
  NO_SOURCE,
  NOT_YOURS,
  readOwnRow,
  readRecord,
  rememberReading,
  text,
  type Caller,
  type Row,
} from './source';
import { projectSourceReaders } from './source-readers';

const MODEL = { temperature: 0.2, maxTokens: 2000, timeoutMs: 30_000 } as const;

function textsOf(row: Row): ProfileText[] {
  return SOURCE_TEXT_FIELDS.map(field => ({ ...field, current: text(row[field.name]) }));
}

async function compare(
  now: Extract<Facts, { ok: true }>,
  row: Row
): Promise<Extract<SourceCheck, { outcome: 'compared' | 'failed' }>> {
  if (!hasPlatformProviders()) {
    return { outcome: 'failed', code: 'provider_unavailable' };
  }
  const proposal = await propose({
    fields: textsOf(row),
    facts: now.facts,
    // The platform's own models, through ai-kit: the package picks none.
    ask: ({ system, user }) => callPlatformJson(system, user, MODEL),
  });
  if (!proposal.ok) {
    return {
      outcome: 'failed',
      code: proposal.reason === 'no-answer' ? 'provider_unavailable' : 'unparseable_response',
    };
  }
  return {
    outcome: 'compared',
    fingerprint: now.fingerprint,
    changes: proposal.changes,
    leftOut: proposal.leftOut,
    read: now.read.map(sourceAddress),
    notRead: now.notRead.map(sourceAddress),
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
  const refs = projectFactRefs(row);
  if (!refs) {
    return NO_SOURCE;
  }
  // The source and the project's website together: the union is the facts.
  const now = await read(refs.source, { also: refs.website, readers });
  if (!now.ok) {
    return refuse(400, now.message);
  }

  const before = await readRecord(caller.projectId);
  await rememberReading(caller.projectId, sourceUrl, now.fingerprint, before);

  const standing = sourceState(
    before && { ...before, readFingerprint: now.fingerprint },
    sourceUrl
  );
  if (standing.state === 'confirmed' && !again) {
    return {
      ok: true,
      data: { outcome: 'unchanged', at: standing.at, fingerprint: now.fingerprint },
    };
  }
  return { ok: true, data: await compare(now, row) };
}
