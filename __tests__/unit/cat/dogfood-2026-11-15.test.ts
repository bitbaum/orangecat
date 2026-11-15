import { describe, expect, it } from 'vitest';
import { stripLeakedToolCall } from '@/services/cat/response-parser';
import { todayLine } from '@/services/cat/today-line';

describe('found by asking the live Cat to write a refund request (2026-11-15)', () => {
  it('drops a tool call the model wrote out as XML, closed or not', () => {
    const reply =
      'Want me to help you pull the exact bill lines? <tool_call> <function=web_search> <parameter=query> Google Cloud Gemini alias </parameter> </function> </tool_call>';
    expect(stripLeakedToolCall(reply)).toBe('Want me to help you pull the exact bill lines?');
    expect(
      stripLeakedToolCall('Done.\n<tool_call>\n<function=web_search>\n<parameter=query> x')
    ).toBe('Done.');
  });

  it('leaves prose alone', () => {
    expect(stripLeakedToolCall('Open a billing case first.')).toBe('Open a billing case first.');
  });

  it('tells the model the date and year in the person’s clock', () => {
    const line = todayLine(new Date('2026-11-15T00:10:00Z'), 'Europe/Zurich');
    expect(line).toContain('November 15, 2026');
    expect(line).toContain('01:10');
    expect(line).toContain('Europe/Zurich');
    expect(todayLine(new Date('2026-11-15T00:10:00Z'), 'Not/AZone')).toContain('(UTC)');
  });
});
