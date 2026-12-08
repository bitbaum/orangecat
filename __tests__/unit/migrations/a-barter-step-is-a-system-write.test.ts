/**
 * Both sides of a barter have an interest in every delivery's status, so
 * neither may write one: the table is read-only to signed-in people, readable
 * only by a party, closed to visitors, and a contract can only be created as
 * a draft or a proposal (never already "active" in someone else's name).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(process.cwd(), 'supabase/migrations');
const file = readdirSync(dir).find(f => f.startsWith('20261208120000_'));
const sql = (file ? readFileSync(join(dir, file), 'utf8') : '').replace(/^[ \t]*--.*$/gm, '');

describe('barter deliveries', () => {
  it('exists', () => expect(file).toBeTruthy());

  it('gives signed-in people SELECT only, and visitors nothing', () => {
    expect(sql).toMatch(/REVOKE ALL ON public\.contract_deliveries FROM anon/);
    expect(sql).toMatch(
      /REVOKE INSERT, UPDATE, DELETE ON public\.contract_deliveries FROM authenticated/
    );
    expect(sql).not.toMatch(/CREATE POLICY[^;]*contract_deliveries[^;]*FOR (INSERT|UPDATE|DELETE)/);
  });

  it('lets only a party read, through a function closed to visitors', () => {
    expect(sql).toMatch(/FOR SELECT TO authenticated\s+USING \(public\.is_contract_party/);
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.is_contract_party\(uuid\) FROM public, anon/
    );
  });

  it('creates contracts only as drafts or proposals', () => {
    expect(sql).toMatch(/status IN \('draft', 'proposed'\)/);
  });

  it('keeps the other person their record when an account is deleted', () => {
    expect(sql).not.toMatch(/actors\(id\) ON DELETE CASCADE/);
  });
});
