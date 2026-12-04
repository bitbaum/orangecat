/**
 * G's turn, 2026-12-04 at 390px: "Let's set this up for my friend Kelly Goy.
 * But from my account." with a photo. The turn must reach the profile-for-
 * someone action (#1877): a claimable profile made from the user's account,
 * its claim link returned to the user only, nothing sent, no email asked for.
 */
import { describe, it, expect } from 'vitest';
import {
  BASE_SYSTEM_PROMPT_FOR_TEST,
  selectSectionsFromPrompt,
} from '@/services/cat/system-prompt';
import { buildTurnDescriptor } from '@/services/cat/turn-descriptor';
import { CAT_ACTIONS } from '@/config/cat-actions';

const ASK = "Let's set this up for my friend Kelly Goy. But from my account.";

describe('"set this up for my friend X, from my account"', () => {
  const prompt = selectSectionsFromPrompt(
    BASE_SYSTEM_PROMPT_FOR_TEST,
    buildTurnDescriptor({ message: ASK, historyLength: 0 })
  );

  it('loads the someone-else section, which leads with the profile for X', () => {
    expect(prompt).toContain('## Setting Up for Someone Else');
    const section = prompt.slice(prompt.indexOf('## Setting Up for Someone Else'));
    const line = section.split('\n').find(l => l.includes('`create_profile_for_person`'));
    expect(line).toMatch(/set this up for my friend X/);
    expect(line).toMatch(/from my account/);
    expect(line).toMatch(/Never ask for X's email/);
    // The worked example the model copies is this very turn.
    expect(section).toContain('set this up for my friend Kelly Goy, but from my account');
    expect(section).toContain('"actionId": "create_profile_for_person"');
  });

  it('the action is live, confirmed, and sends nothing', () => {
    const action = CAT_ACTIONS.create_profile_for_person;
    expect(action.enabled).toBe(true);
    expect(action.requiresConfirmation).toBe(true);
    expect(action.description).toMatch(/Sends nothing/);
    expect(action.parameters.map(p => p.name)).toEqual(['person_name']);
  });
});
