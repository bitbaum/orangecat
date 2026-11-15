'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArticleBody } from '@bitbaum/bip-kit/react';
import { MermaidBlock } from '@bitbaum/bip-kit/react/mermaid';
import type { ContentBlock } from '@bitbaum/bip-kit';
import { parseLongform } from './parse';
import { chartSource, LongformChart } from './DeepBlock';

/** Prose runs and chart blocks in order: charts draw, a broken one says why. */
function previewParts(blocks: ContentBlock[]) {
  const parts: ({ kind: 'blocks'; blocks: ContentBlock[] } | { kind: 'chart'; source: string })[] =
    [];
  for (const block of blocks) {
    const chart = chartSource(block);
    if (chart !== null) {
      parts.push({ kind: 'chart', source: chart });
      continue;
    }
    const last = parts[parts.length - 1];
    if (last?.kind === 'blocks') {
      last.blocks.push(block);
    } else {
      parts.push({ kind: 'blocks', blocks: [block] });
    }
  }
  return parts;
}

/**
 * Client-side live preview for the composer: the SAME parse + reference
 * renderer as the published page, so what the author sees is what readers
 * get. The one honest difference: no shiki here (no highlighter loader is
 * registered in the client bundle), so code blocks preview in the clean
 * mono fallback and gain highlighting on publish — a styling upgrade, never
 * a content difference.
 *
 * ArticleBody is an async server component by design (it pre-awaits the
 * optional peers); with no peers registered it resolves immediately, so on
 * the client we call it as a function and render the resolved tree.
 */
export default function LongformPreviewBody({ body }: { body: string }) {
  const [tree, setTree] = useState<ReactNode>(null);

  useEffect(() => {
    let live = true;
    const { blocks } = parseLongform(body);
    void Promise.all(
      previewParts(blocks).map((part, i) =>
        part.kind === 'chart' ? (
          <LongformChart key={i} source={part.source} showProblem />
        ) : (
          Promise.resolve(
            ArticleBody({
              blocks: part.blocks,
              components: { mermaid: MermaidBlock },
              lightbox: false,
            })
          ).then(node => <div key={i}>{node}</div>)
        )
      )
    ).then(nodes => {
      if (live) {
        setTree(nodes);
      }
    });
    return () => {
      live = false;
    };
  }, [body]);

  return tree;
}
