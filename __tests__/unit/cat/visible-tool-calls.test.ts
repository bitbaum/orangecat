import { expect, it } from 'vitest';
import { visibleToolCalls } from '@/lib/chat/visible-tool-calls';
import type { ToolCallEvent } from '@/services/cat/tool-use-types';

const source = (name: string) => ({
  url: `https://example.com/${name}`,
  title: name,
  type: 'web',
});
const search = (id: string, ...results: ReturnType<typeof source>[]): ToolCallEvent => ({
  id,
  name: 'web_search',
  status: 'completed',
  resultCount: results.length,
  results,
});

it('shows one live search step and one summary of distinct sources when complete', () => {
  const read: ToolCallEvent = { id: 'page', name: 'read_page', status: 'no_results' };
  const first = search('first', source('listing'), source('portal'));
  const running: ToolCallEvent = { id: 'second', name: 'web_search', status: 'running' };

  expect(visibleToolCalls([first, read, running])).toEqual([{ ...running, id: 'first' }, read]);
  expect(
    visibleToolCalls([first, read, search('second', source('portal'), source('bank'))])
  ).toEqual([search('first', source('listing'), source('portal'), source('bank')), read]);
});
