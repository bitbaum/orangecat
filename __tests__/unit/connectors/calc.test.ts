import { describe, expect, it } from 'vitest';
import { calculate } from '@/services/connectors/calc';

describe('arithmetic in code (dogfooded 2026-11-15)', () => {
  it('gets the sum the model got wrong', () => {
    expect(calculate('What is 17.5% of 2,348.60? Show the result only.')).toEqual({
      expression: '17.5% of 2348.60',
      value: '411.005',
    });
  });

  it('reads the ways people write sums', () => {
    expect(calculate('2348.6 × 0.175')?.value).toBe('411.005');
    expect(calculate('how much is (1200 + 350) / 4')?.value).toBe('387.5');
    expect(calculate("Was sind 17,5 Prozent von 2'348.60?")?.value).toBe('411.005');
    expect(calculate('2 ^ 10')?.value).toBe('1024');
    expect(calculate('0.1 + 0.2')?.value).toBe('0.3');
  });

  it('leaves messages without a sum alone', () => {
    expect(calculate('What is my favourite food?')).toBeNull();
    expect(calculate('Meeting on 2026-11-15 at 9')).toBeNull();
    expect(calculate('Call me on 079 123 45 67')).toBeNull();
    expect(calculate('divide by zero: 5 / 0')).toBeNull();
  });
});
