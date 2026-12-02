'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArticleBody } from '@bitbaum/bip-kit/react';
import { MermaidBlock } from '@bitbaum/bip-kit/react/mermaid';
import type { ContentBlock } from '@bitbaum/bip-kit';
import { parseLongform } from './parse';
import { LongformChart, toSegments } from './DeepBlock';

/**
 * Client-side live preview for the composer: the SAME parse, the same
 * segmenting into "Under the hood" sections, and the same reference renderer
 * as the published page (LongformBody), so what the author sees is what
 * readers get. The one honest difference: no shiki here (no highlighter loader
 * is registered in the client bundle), so code blocks preview in the clean
 * mono fallback and gain highlighting on publish — a styling upgrade, never a
 * content difference.
 *
 * Before 2026-11-20 the preview skipped `toSegments`, so every ```deep section
 * showed as a raw code box while the published page showed a closed
 * <details>: an author could not see what they were about to publish.
 *
 * ArticleBody is an async server component by design (it pre-awaits the
 * optional peers); with no peers registered it resolves immediately, so on
 * the client we call it as a function and render the resolved tree. That is
 * also why DeepBlock (which nests ArticleBody) is mirrored here rather than
 * reused: its markup must stay identical to DeepBlock's.
 */
function renderBlocks(blocks: ContentBlock[]): Promise<ReactNode> {
  return Promise.resolve(
    ArticleBody({ blocks, components: { mermaid: MermaidBlock }, lightbox: false })
  );
}

export default function LongformPreviewBody({ body }: { body: string }) {
  const [tree, setTree] = useState<ReactNode>(null);

  useEffect(() => {
    let live = true;
    const segments = toSegments(parseLongform(body).blocks);
    // A chart is drawn by chartkit, not rendered through ArticleBody.
    void Promise.all(
      segments.map(segment =>
        segment.kind === 'chart' ? Promise.resolve(null) : renderBlocks(segment.blocks)
      )
    ).then(nodes => {
      if (!live) {
        return;
      }
      setTree(
        segments.map((segment, i) =>
          segment.kind === 'article' ? (
            <div key={i}>{nodes[i]}</div>
          ) : segment.kind === 'chart' ? (
            <LongformChart key={i} source={segment.source} showProblem />
          ) : (
            <div key={i} className="bp-article">
              <details className="bp-deep">
                <summary className="bp-deep-summary">{segment.title}</summary>
                <div className="bp-deep-body">{nodes[i]}</div>
              </details>
            </div>
          )
        )
      );
    });
    return () => {
      live = false;
    };
  }, [body]);

  return tree;
}
