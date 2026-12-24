import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hasActiveByok, isInUse } from '@/services/ai/api-key-service';

/**
 * "Keep it, but don't use it": a saved key its owner set aside is spent by
 * nothing. Every reader that looks for a valid key must also pass over a
 * resting one, so a new reader cannot spend it by accident.
 */
describe('a key that is kept and not used', () => {
  it('does not count as a key in use', () => {
    expect(isInUse({ is_valid: true, resting: false })).toBe(true);
    expect(isInUse({ is_valid: true, resting: true })).toBe(false);
    expect(isInUse({ is_valid: false, resting: false })).toBe(false);
    expect(hasActiveByok([{ is_valid: true, resting: true }])).toBe(false);
  });

  it('is passed over wherever a valid key is looked for', () => {
    const files = execFileSync('git', ['grep', '-l', 'is_valid', '--', 'src'], { encoding: 'utf8' })
      .split('\n')
      .filter(f => f && !f.endsWith('.generated.ts'));
    let asked = 0;
    for (const file of files) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (line.includes(".eq('is_valid', true)")) {
          asked += 1;
          expect(lines[i + 1], `${file}:${i + 1}`).toContain(".eq('resting', false)");
        }
      });
    }
    expect(asked).toBeGreaterThan(5);
  });
});
