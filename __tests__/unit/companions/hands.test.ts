import { describe, expect, it } from 'vitest';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { canGrantOnConfirm } from '@/services/cat/action-types';
import {
  ACT_HANDS,
  COMPANION_HANDS,
  HANDS_SECTION_HEADING,
  PROPOSAL_FENCE,
  endsWithProposal,
  extractProposal,
  handsActions,
  handsSection,
  proposalFromMetadata,
  withProposal,
} from '@/services/companions/hands';

/**
 * A bot's hands: it proposes, the person taps. The set is the person's own
 * entities and their own Loki, never money; the only high-risk hands are the
 * named act hands, which a tap can never grant. The fence is read only at
 * the very end of a reply, unless it is tagged `propose`.
 */
describe('the launch set', () => {
  it('names real, enabled actions, never payments, high risk only for the act hands', () => {
    expect(COMPANION_HANDS.length).toBeGreaterThanOrEqual(4);
    for (const id of COMPANION_HANDS) {
      const action = CAT_ACTIONS[id];
      expect(action, id).toBeDefined();
      expect(action.enabled, id).toBe(true);
      expect(action.category, id).not.toBe('payments');
      expect(action.riskLevel === 'high', id).toBe(ACT_HANDS.includes(id));
    }
    for (const id of ACT_HANDS) {
      expect(COMPANION_HANDS, id).toContain(id);
      // One tap must never unlock an act hand (canGrantOnConfirm).
      expect(canGrantOnConfirm(CAT_ACTIONS[id], 'permission_denied'), id).toBe(false);
    }
    // Steering Loki is the platform's, for every bot: read, ask, task.
    expect(COMPANION_HANDS).toEqual(
      expect.arrayContaining([
        'ask_loki',
        'loki_sessions',
        'loki_run_status',
        'send_task_to_loki',
        'file_loki_finding',
        'loki_finding_status',
        'walk_site',
        'use_browser',
      ])
    );
    expect(handsActions().map(a => a.id)).toEqual([...COMPANION_HANDS]);
    expect(handsActions(['nope', 'create_event']).map(a => a.id)).toEqual(['create_event']);
  });
});

describe('the prompt section', () => {
  it('lists each action with its parameters and the one way to propose', () => {
    const text = handsSection(handsActions(['create_event', 'send_to_loki']))!;
    expect(text.startsWith(HANDS_SECTION_HEADING)).toBe(true);
    expect(text).toContain('- create_event — ');
    expect(text).toContain('title: string');
    expect(text).toContain('start_date: string');
    expect(text).toContain('description?: string');
    expect(text).toContain('```' + PROPOSAL_FENCE);
    // A worked example for a real offered action, not a template with <id>.
    expect(text).toContain('{"action":"create_event","parameters":{');
    expect(text).toContain('"title":"<title>"');
    expect(text).not.toContain('<id>');
    expect(text).toContain('never say it is done');
    expect(text).toContain('Never propose anything in a group chat');
  });

  it('is nothing when the person has no hands', () => {
    expect(handsSection([])).toBeUndefined();
  });
});

describe('extractProposal', () => {
  const block =
    '```propose\n{"action": "create_event", "parameters": {"title": "Dentist", "start_date": "2026-11-03T09:00"}}\n```';

  it('takes the fence off the end and returns it as data', () => {
    const out = extractProposal(
      `I will set up the dentist appointment for Monday at 9.\n\n${block}`
    );
    expect(out.text).toBe('I will set up the dentist appointment for Monday at 9.');
    expect(out.proposal).toEqual({
      action: 'create_event',
      parameters: { title: 'Dentist', start_date: '2026-11-03T09:00' },
    });
  });

  it('reads a fence with trailing whitespace or a closing line after it as the end', () => {
    expect(extractProposal(`Ready.\n${block}\n\n`).proposal?.action).toBe('create_event');
  });

  it('asks about a tagged proposal with words after it, and never runs that one by itself', () => {
    // As a bot wrote it on 2026-12-25; no card came, and it then said it was made.
    const mid = `I will set it up.\n\n${block}\n\nTap approve to create it.`;
    const out = extractProposal(mid);
    expect(out.text).toBe('I will set it up.\n\nTap approve to create it.');
    expect(out.proposal?.action).toBe('create_event');
    expect(extractProposal(mid.replace('propose\n', 'propose ')).proposal?.action).toBe(
      'create_event'
    );
    expect(endsWithProposal(mid)).toBe(false);
    expect(endsWithProposal(`Ready.\n${block}`)).toBe(true);
    const json = `Look:\n${block.replace('propose', 'json')}\nThat is the shape.`;
    expect(extractProposal(json)).toEqual({ text: json, proposal: null });
  });

  it('leaves bad JSON or no action alone', () => {
    const noAction = 'Sure.\n```propose\n{"parameters": {}}\n```';
    expect(extractProposal(noAction).proposal).toBeNull();
    expect(extractProposal('Plain words.')).toEqual({ text: 'Plain words.', proposal: null });
  });

  it('reads a json or untagged fence the same way, and names the action from the fields', () => {
    const offered = handsActions(['create_event', 'ask_loki', 'send_to_loki']);
    const json =
      'Here is the query I will send to Loki:\n```json\n{"question":"Which of my sites are live?"}\n```';
    expect(extractProposal(json, offered)).toEqual({
      text: 'Here is the query I will send to Loki:',
      proposal: { action: 'ask_loki', parameters: { question: 'Which of my sites are live?' } },
    });
    expect(
      extractProposal('Ready.\n```\n{"action": "ask_loki", "parameters": {"question": "x"}}\n```')
        .proposal?.action
    ).toBe('ask_loki');
    // No candidates, or fields no single offered action owns: no guess.
    expect(extractProposal(json).proposal).toBeNull();
    expect(extractProposal('x\n```json\n{"colour":"blue"}\n```', offered).proposal).toBeNull();
    // A lone "description" belongs to more than one offered action: no guess either.
    expect(extractProposal('x\n```json\n{"description":"x"}\n```', offered).proposal).toBeNull();
  });

  it('takes a propose fence off even when it said nothing usable', () => {
    expect(extractProposal('Sure.\n```propose\n{not json}\n```')).toEqual({
      text: 'Sure.',
      proposal: null,
    });
    const json = 'Sure.\n```json\n{not json}\n```';
    expect(extractProposal(json)).toEqual({ text: json, proposal: null });
  });

  it('reads missing or odd parameters as an empty object', () => {
    expect(extractProposal('x\n```propose\n{"action": "send_to_loki"}\n```').proposal).toEqual({
      action: 'send_to_loki',
      parameters: {},
    });
    expect(
      extractProposal('x\n```propose\n{"action": "send_to_loki", "parameters": [1]}\n```').proposal
        ?.parameters
    ).toEqual({});
  });
});

describe('a proposal in the history', () => {
  const proposal = { action: 'ask_loki', parameters: { question: 'which sites are live' } };

  it('is written back the way the model wrote it, and reads back the same', () => {
    const shown = withProposal('I can ask Loki for you.  \n', proposal);
    expect(shown).toBe(
      'I can ask Loki for you.\n\n```propose\n{"action":"ask_loki","parameters":{"question":"which sites are live"}}\n```'
    );
    expect(extractProposal(shown)).toEqual({ text: 'I can ask Loki for you.', proposal });
  });

  it('comes out of stored metadata only when well-formed', () => {
    expect(proposalFromMetadata({ used_byok: false, proposal })).toEqual(proposal);
    expect(proposalFromMetadata({ proposal: { action: 'ask_loki' } })).toEqual({
      action: 'ask_loki',
      parameters: {},
    });
    expect(proposalFromMetadata({ proposal: { parameters: {} } })).toBeNull();
    expect(proposalFromMetadata({ proposal: 'ask_loki' })).toBeNull();
    expect(proposalFromMetadata(null)).toBeNull();
    expect(proposalFromMetadata({ used_byok: true })).toBeNull();
  });
});
