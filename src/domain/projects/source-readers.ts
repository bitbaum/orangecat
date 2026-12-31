/**
 * How OrangeCat reaches a project's source (src/lib/source-sync does the
 * reading). Every address a person typed goes through the pinned fetch, whose
 * socket refuses private addresses however a name resolves.
 */

import { getFleetProjectBySlug, type FleetProject } from '@/domain/projectRooms/evidence/loki';
import type { SourceReaders } from '@/lib/source-sync';
import { fetchWebsiteText, type FetchLike } from '@/services/cat/website-analysis';
import { pinnedFetch } from '@/services/connections/pinned-fetch';

const GITHUB_API = 'https://api.github.com';
const GITHUB_TIMEOUT_MS = 8_000;
/** The map holds more; what a page needs is what happened lately. */
const CHANGES_READ = 5;

async function github(
  path: string,
  accept: string
): Promise<{ status: number; body: string } | null> {
  const token = process.env.GITHUB_TOKEN;
  let url = new URL(path, GITHUB_API);
  try {
    // A renamed repository answers with its new address, once.
    for (let hop = 0; hop < 2; hop++) {
      const res = await pinnedFetch(url, {
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
        headers: {
          Accept: accept,
          'User-Agent': 'orangecat-project-source',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const moved = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!moved) {
        return { status: res.status, body: await res.text() };
      }
      url = new URL(moved, url);
      if (url.origin !== GITHUB_API) {
        return null;
      }
    }
  } catch {
    // Reported as "did not answer": nothing here is the owner's to fix.
  }
  return null;
}

/** What Loki's map says about a project, as text. Exported for tests. */
export function fleetProjectText(project: FleetProject): string {
  const { identity } = project;
  return (
    [
      `NAME: ${project.name}`,
      project.what && `WHAT IT IS: ${project.what}`,
      project.status && `STATUS: ${project.status}`,
      project.urls.live && `WEBSITE: ${project.urls.live}`,
      identity.problem && `PROBLEM: ${identity.problem}`,
      identity.solution && `SOLUTION: ${identity.solution}`,
      identity.mission && `MISSION: ${identity.mission}`,
      identity.vision && `VISION: ${identity.vision}`,
      ...project.roadmap.map(
        item => `ROADMAP (${item.status}): ${item.title}${item.line ? `. ${item.line}` : ''}`
      ),
      ...project.changelog
        .slice(0, CHANGES_READ)
        .map(change => `CHANGE ${change.date}: ${change.done}`),
    ]
      .filter(Boolean)
      .join('\n')
      // The anchors a roadmap line carries for links ("{#lexicon}") are not words.
      .replace(/ ?\{#[\w-]+\}/g, '')
  );
}

export const projectSourceReaders: SourceReaders = {
  github,
  async page(url) {
    // The pinned fetch speaks https only; a site that still has http has https too.
    const result = await fetchWebsiteText(url.replace(/^http:/i, 'https:'), {
      fetchFn: pinnedFetch as unknown as FetchLike,
    });
    return result.ok ? { ok: true, text: result.text } : result;
  },
  async listing(_listing, slug) {
    const project = await getFleetProjectBySlug(slug);
    return project ? fleetProjectText(project) : null;
  },
};
