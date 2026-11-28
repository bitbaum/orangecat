// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { FormField } from '@/components/create/FormField';
import { AIFillPanel } from '@/components/create/AIFillPanel';

// Voice in the AI fill panel is env-gated behind FEATURES.voiceInput,
// evaluated at module-load time — mock the flag ON so the voice path is
// exercised regardless of the deployment default.
vi.mock('@/config/features', () => ({ FEATURES: { voiceInput: true } }));

/**
 * Anywhere a person types words there is a microphone (fleet AGENTS.md, "The
 * experience belongs to the package"). The microphone is chatkit's, inside the
 * box (DictationField), not a separate button beside it: a text area carries
 * one, a one-line field for a name or a number does not.
 */
const mics = () => screen.queryAllByRole('button', { name: /dictat|speak|microphone|voice/i });

describe('voice placement', () => {
  it('a text-area form field is a DictationField with its one microphone', () => {
    const { container } = render(
      <FormField
        config={{ name: 'description', label: 'Description', type: 'textarea' } as any}
        value={''}
        error={undefined}
        onChange={() => {}}
        onFocus={() => {}}
        disabled={false}
      />
    );
    expect(container.querySelector('.ck-field-wrap')).not.toBeNull();
    expect(screen.getByRole('textbox', { name: /Description/ })).toBeInTheDocument();
  });

  it('a one-line text field has no microphone', () => {
    render(
      <FormField
        config={{ name: 'title', label: 'Title', type: 'text' } as any}
        value={''}
        error={undefined}
        onChange={() => {}}
        onFocus={() => {}}
        disabled={false}
      />
    );
    expect(mics()).toHaveLength(0);
  });

  it('the AI fill panel is one DictationField and draws no mic of its own', () => {
    const { container } = render(
      <AIFillPanel
        description="sell my bike"
        onDescriptionChange={() => {}}
        examples={[]}
        onSubmit={() => {}}
        busy={false}
        disabled={false}
      />
    );
    expect(container.querySelectorAll('.ck-field-wrap')).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: /what you want to create/i })).toHaveValue(
      'sell my bike'
    );
    // Any microphone present lives inside chatkit's field, not beside it.
    for (const mic of mics()) expect(mic.closest('.ck-field-wrap')).not.toBeNull();
  });
});
