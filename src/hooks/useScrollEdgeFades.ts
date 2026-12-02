'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Which edges of a horizontally scrolling strip have more to show.
 *
 * A strip that scrolls but paints nothing at its edge reads as clipped: a tab
 * cut at the screen edge looks like a bug, not an invitation. Attach `ref` and
 * `onScroll` to the scroller, and paint a fade on each edge that is `true`.
 * The fade on an edge with nothing beyond it must go away, or it dims the
 * last tab for good.
 */
export function useScrollEdgeFades<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
    setEdges(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  return { ref, onScroll: measure, remeasure: measure, ...edges };
}
