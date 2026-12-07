/**
 * When Home asks for a name (DashboardNameCard). It replaced the checklist's
 * "Add your display name" row, which asked the accounts swept on 2026-08-26.
 *
 * The negative case matters most: someone who chose a readable handle and
 * simply has not filled in a name is not broken, and must not be nagged.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/stores/auth', () => ({ useAuthStore: () => undefined }));

import { needsRealName } from '@/components/dashboard/sections/DashboardNameCard';
import { TASK_DEFINITIONS } from '@/services/recommendations/tasks';

describe('needsRealName', () => {
  it('asks an account left nameless behind a minted handle', () => {
    expect(needsRealName(null, 'user_a3eaa53c23cd')).toBe(true);
  });

  it('does NOT ask someone who picked a readable handle and skipped the name', () => {
    expect(needsRealName(null, 'adelina')).toBe(false);
  });

  it('stops asking once a name exists', () => {
    expect(needsRealName('Metal Music', 'user_a3eaa53c23cd')).toBe(false);
  });

  it('treats whitespace, an empty string and "User" as no name', () => {
    expect(needsRealName('   ', 'user_a3eaa53c23cd')).toBe(true);
    expect(needsRealName('', 'user_b4c9f3272af7')).toBe(true);
    expect(needsRealName('User', 'adelina')).toBe(true);
  });

  it('treats a name that is itself a minted handle as no name', () => {
    expect(needsRealName('user_a3eaa53c', 'user_a3eaa53c')).toBe(true);
  });

  it('does not match a handle that merely starts with user_', () => {
    expect(needsRealName(null, 'user_smith')).toBe(false);
  });
});

describe('the setup checklist', () => {
  it('no longer asks for the name: Home asks once, in its own card', () => {
    expect(TASK_DEFINITIONS.find(t => t.id === 'set-display-name')).toBeUndefined();
  });
});
