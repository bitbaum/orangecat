'use client';

import { ExternalLink } from 'lucide-react';
import { projectSourceRef } from '@/config/project-source';
import { sourceAddress, sourceLabel } from '@bitbaum/bip-kit/source';
import { ProjectSourceUpdate } from './ProjectSourceUpdate';

interface ProjectSourceProps {
  projectId: string;
  sourceUrl: string | null | undefined;
  isOwner: boolean;
}

/** Where the project's facts are kept: a link for everybody, and for its owner the comparison. */
export function ProjectSource({ projectId, sourceUrl, isOwner }: ProjectSourceProps) {
  const source = projectSourceRef(sourceUrl);
  if (!source) {
    return null;
  }
  return (
    <section aria-labelledby="source-heading">
      <h3 id="source-heading" className="text-lg font-semibold mb-2">
        Source
      </h3>
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 max-w-full items-center gap-2 text-fg-primary underline-offset-4 hover:underline"
      >
        <ExternalLink className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-all">{sourceAddress(source)}</span>
      </a>
      <p className="mb-0 text-sm text-fg-secondary">
        {sourceLabel(source)}, where the facts about this project are kept.
      </p>
      {isOwner && <ProjectSourceUpdate projectId={projectId} />}
    </section>
  );
}
