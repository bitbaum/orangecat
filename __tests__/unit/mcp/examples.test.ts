/**
 * The example answers are what programs outside are built against. Each one
 * must be exactly what its tool says it answers: nothing missing, nothing more.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('@/services/ai/sendMessage', () => ({ sendAiMessage: vi.fn() }));

import { PLANNER_TOOLS } from '@/services/mcp/planner';

const DIR = join(process.cwd(), 'src/services/mcp/examples');
const files = readdirSync(DIR).filter(f => f.endsWith('.json'));
const toolOf = (file: string) => PLANNER_TOOLS.find(t => t.name === file.split('.')[0]);

describe('the example answers', () => {
  it('are there for every tool', () => {
    const shown = new Set(files.map(f => f.split('.')[0]));
    expect(PLANNER_TOOLS.map(t => t.name).filter(n => !shown.has(n))).toEqual([]);
  });

  it.each(files)('%s is what the tool answers', file => {
    const example = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
    const shape = toolOf(file)?.outputSchema;
    expect(shape, 'no tool of that name').toBeDefined();
    // Reading drops what the shape does not know, so a field too many shows as a difference.
    expect(z.object(shape as z.ZodRawShape).parse(example)).toEqual(example);
  });

  it('take back with calls the named tool accepts', () => {
    for (const file of files) {
      const { undo } = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
      if (undo) {
        const tool = PLANNER_TOOLS.find(t => t.name === undo.tool);
        expect(tool, file).toBeDefined();
        const read = z.strictObject(tool?.inputSchema ?? {}).safeParse(undo.arguments);
        expect(read.success, `${file}: ${read.error?.message}`).toBe(true);
      }
    }
  });
});

describe('what the tools say about themselves', () => {
  it('marks only what takes away or runs for good, and what can reach others', () => {
    const those = (is: (t: (typeof PLANNER_TOOLS)[number]) => boolean | undefined) =>
      PLANNER_TOOLS.filter(is).map(t => t.name);
    expect(those(t => t.destructive)).toEqual([
      'orangecat_remove_todo',
      'orangecat_remove_calendar_entry',
      'orangecat_decide',
    ]);
    expect(those(t => t.openWorld)).toEqual([
      'orangecat_give_to_bot',
      'orangecat_talk',
      'orangecat_decide',
    ]);
    expect(those(t => t.readOnly)).toEqual([
      'orangecat_agenda',
      'orangecat_todos',
      'orangecat_bots',
      'orangecat_job',
      'orangecat_conversation',
      'orangecat_waiting',
    ]);
  });
});
