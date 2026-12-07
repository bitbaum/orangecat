// @vitest-environment jsdom
/**
 * Edit is edit (journey review 2026-12-07, O5): editing used the create
 * screen's words — tab "New Project", "Create a project and start receiving
 * funding…", "Edit Project" twice, and the AI panel above the fields.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/components/create/AIPrefillBar', () => ({
  AIPrefillBar: ({ mode, bare }: { mode: string; bare?: boolean }) => (
    <div data-testid="ai-bar" data-mode={mode} data-bare={String(Boolean(bare))} />
  ),
}));

import {
  FormHeader,
  editDocumentTitle,
  formHeaderSubtitle,
} from '@/components/create/EntityForm/components/FormHeader';
import { FormActions, submitLabel } from '@/components/create/EntityForm/components/FormActions';
import { AIEditFold } from '@/components/create/EntityForm/components/AIEditFold';

describe('edit wording', () => {
  it('the subtitle and tab say edit, not create', () => {
    expect(formHeaderSubtitle('create', 'Project', 'Create a project.')).toBe('Create a project.');
    expect(formHeaderSubtitle('edit', 'Project', 'Create a project.')).not.toMatch(/create/i);
    expect(editDocumentTitle('Cause')).toBe('Edit Cause | OrangeCat');
  });

  it('the header on edit has one heading and no create pitch', () => {
    render(
      <FormHeader
        name="Project"
        namePlural="Projects"
        pageDescription="Create a project and start receiving funding."
        backUrl="/dashboard/projects"
        mode="edit"
      />
    );
    expect(screen.getAllByRole('heading', { name: 'Edit Project' })).toHaveLength(1);
    expect(screen.queryByText(/start receiving funding/)).toBeNull();
  });

  it('the button saves changes', () => {
    expect(submitLabel('edit', 'Project', false)).toBe('Save changes');
    expect(submitLabel('edit', 'Project', true)).toBe('Saving...');
    expect(submitLabel('create', 'Project', false)).toBe('Create Project');
    render(<FormActions isSubmitting={false} mode="edit" entityName="Loan" backUrl="/x" />);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });
});

describe('the AI helper on edit', () => {
  it('is one closed line, and opens to the bar in edit mode without its own frame', () => {
    const { container } = render(<AIEditFold formType="project" onPrefill={() => undefined} />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    expect(screen.getByText('Change with AI')).toBeInTheDocument();
    const bar = screen.getByTestId('ai-bar');
    expect(bar.dataset.mode).toBe('edit');
    expect(bar.dataset.bare).toBe('true');
  });
});
