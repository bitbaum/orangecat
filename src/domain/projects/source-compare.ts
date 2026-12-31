/**
 * "Update from source": read the place a project's facts are kept and propose
 * new text. Asks a model, so only the owner's click may lead here
 * (__tests__/unit/ci/no-background-ai.test.ts). Saves nothing on the page.
 */

import { projectFactRefs, SOURCE_TEXT_FIELDS, type SourceCheck } from '@/config/project-source';
import { refuse, type ActResult } from '@/lib/act-result';
import {
  proposalPrompt,
  readProposal,
  readSources,
  sourceAddress,
  sourceState,
  type ProfileText,
  type ReadAllResult,
  type SourceReaders,
} from '@/lib/source-sync';
import { fingerprint } from '@/lib/source-sync/fingerprint';
import {
  callPlatformJson,
  hasPlatformProviders,
  parseJsonLoose,
} from '@/services/cat/platform-llm';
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
  facts: Extract<ReadAllResult, { ok: true }>,
  row: Row,
  read: string
): Promise<Extract<SourceCheck, { outcome: 'compared' | 'failed' }>> {
  if (!hasPlatformProviders()) {
    return { outcome: 'failed', code: 'provider_unavailable' };
  }
  const texts = textsOf(row);
  const { system, user } = proposalPrompt(facts.reading, texts);
  const answer = await callPlatformJson(system, user, MODEL);
  if (!answer) {
    return { outcome: 'failed', code: 'provider_unavailable' };
  }
  const proposal = readProposal(parseJsonLoose(answer), facts.reading, texts);
  return proposal
    ? {
        outcome: 'compared',
        fingerprint: read,
        ...proposal,
        read: facts.read.map(sourceAddress),
        notRead: facts.notRead.map(sourceAddress),
      }
    : { outcome: 'failed', code: 'unparseable_response' };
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
  const result = await readSources(refs.source, refs.website, readers);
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
  return { ok: true, data: await compare(result, row, read) };
}
