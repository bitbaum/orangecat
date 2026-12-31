/**
 * How OrangeCat reaches a project's source (@bitbaum/bip-kit/source does the
 * reading). Every address a person typed goes through the pinned fetch, whose
 * socket refuses private addresses however a name resolves.
 */

import type { SourceReaders } from '@bitbaum/bip-kit/source';
import { githubReader } from '@bitbaum/bip-kit/source/server';
import { getFleetProjectBySlug, type FleetProject } from '@/domain/projectRooms/evidence/loki';
import { fetchWebsiteText, type FetchLike } from '@/services/cat/website-analysis';
import { pinnedFetch } from '@/services/connections/pinned-fetch';

/** The map holds more; what a page needs is what happened lately. */
const CHANGES_READ = 5;

/**
 * GitHub's API through the pinned fetch: the package's reader (api.github.com
 * only, a renamed repository followed once), with this app's name and token.
 */
const github: SourceReaders['github'] = (path, accept) =>
  githubReader({
    fetch: pinnedFetch,
    token: process.env.GITHUB_TOKEN,
    userAgent: 'orangecat-project-source',
  })(path, accept);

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
