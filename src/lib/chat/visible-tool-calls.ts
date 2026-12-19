import type { ToolCallEvent, ToolCallResultRef } from '@/services/cat/tool-use-types';

/** Show web search as one activity, keeping the original events for citations. */
export function visibleToolCalls(calls: readonly ToolCallEvent[]): ToolCallEvent[] {
  const searches = calls.filter(call => call.name === 'web_search');
  const [first] = searches;
  if (searches.length < 2) {
    return [...calls];
  }

  const sources = new Map<string, ToolCallResultRef>();
  for (const search of searches) {
    if (search.status === 'completed') {
      for (const source of search.results) {
        sources.set(source.url, source);
      }
    }
  }
  const running = searches.find(search => search.status === 'running');
  const last = searches[searches.length - 1];
  const summary: ToolCallEvent =
    running ??
    (sources.size
      ? { ...first, status: 'completed', resultCount: sources.size, results: [...sources.values()] }
      : last);
  return calls
    .filter(call => call === first || call.name !== 'web_search')
    .map(call => (call === first ? { ...summary, id: first.id } : call));
}
