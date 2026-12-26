/**
 * Public pages link to source a visitor can open.
 *
 * GitHub hides the bitbaum org from anyone signed out (since 2026-11-15), so
 * every github.com/bitbaum link on a public page was a 404 for the people it
 * was written for: the changelog's and roadmap's "the record is …", About,
 * careers, the docs, /steal and its `npx degit` copy command. Source links go
 * through SOURCE_ORG_URL in src/config/brand.ts (the Gitea mirror) instead.
 */
import { readFileSync } from 'fs';
import { execSync } from 'child_process';
import { describe, expect, it } from 'vitest';
import { SOURCE_ORG_URL, SOURCE_REPO_URL, sourceFileUrl } from '@/config/brand';
import { cloneCommand, repoUrl } from '@/config/steal';
import { CATBOT_DOWNLOADS, CATBOT_DOWNLOAD_PATH } from '@/config/catbot-desktop';

describe('public source links', () => {
  it('no source file hard-codes a github.com/bitbaum link', () => {
    const files = execSync('git ls-files "src/**/*.ts" "src/**/*.tsx"', { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
    const offenders = files.filter(f => {
      const code = readFileSync(f, 'utf8')
        .split('\n')
        // Comments may describe GitHub; only code produces links.
        .filter(line => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join('\n');
      return /['"`]https:\/\/github\.com\/bitbaum\b/.test(code);
    });
    // One address is not a link: where Catbot's download route fetches the
    // installers (CATBOT_RELEASE_SOURCE). Visitors get orangecat.ch/download/catbot.
    const kept = ['src/config/catbot-desktop.ts'];
    expect(offenders.filter(f => !kept.includes(f))).toEqual([]);
    expect(offenders).toEqual(kept);
  });

  it('visitors download Catbot from this site, not from GitHub', () => {
    for (const d of CATBOT_DOWNLOADS) {
      for (const f of d.files) {
        expect(f.href.startsWith(`${CATBOT_DOWNLOAD_PATH}/Catbot-`)).toBe(true);
      }
    }
  });

  it('source links, files and the copy command use the mirror visitors can open', () => {
    expect(SOURCE_REPO_URL).toBe(`${SOURCE_ORG_URL}/orangecat`);
    expect(sourceFileUrl('CHANGELOG.md')).toBe(`${SOURCE_REPO_URL}/src/branch/main/CHANGELOG.md`);
    expect(repoUrl('orangecat')).toBe(SOURCE_REPO_URL);
    expect(cloneCommand('orangecat')).toContain(`${SOURCE_REPO_URL}.git`);
    expect(cloneCommand('orangecat')).not.toMatch(/degit|github\.com/);
  });
});
