import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

/**
 * This repository is public, so everything tracked in it is published. A folder
 * called "non-public" was committed by a sweep of the whole working tree and
 * stayed readable for months. `.gitignore` stops the next sweep; this fails when
 * such a folder is tracked anyway (`git add -f`, or a rename).
 */
const PRIVATE_FOLDER =
  /(^|\/)(non-public|not-public|internal-only|confidential|private-notes)\//i;

const privatePaths = (paths: string[]) => paths.filter(path => PRIVATE_FOLDER.test(path));

describe('no private folder is published', () => {
  it('recognises one at any depth, and not a word inside another name', () => {
    expect(
      privatePaths(['docs/non-public/a.md', 'Confidential/b.txt', 'docs/confidentiality/c.md'])
    ).toEqual(['docs/non-public/a.md', 'Confidential/b.txt']);
  });

  it('finds none among the tracked files', () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);
    expect(tracked.length).toBeGreaterThan(100);
    expect(privatePaths(tracked)).toEqual([]);
  });
});
