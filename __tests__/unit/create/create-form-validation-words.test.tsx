// @vitest-environment jsdom
/**
 * Create forms on orangecat.ch (2026-11-12):
 * - Number fields showed zod's developer text on blur: "Too small: expected
 *   number to be >=-1", "Invalid input: expected int, received number".
 * - Six create pages opened with "Start from scratch" ticked and no Continue
 *   button: the card that looked chosen was the only way on.
 * - The loan form's Add Asset / Add Wallet icons were squeezed to 4px / 0.8px.
 */
import { render, screen } from '@testing-library/react';
import { userProductSchema, userServiceSchema } from '@/lib/validation/commerce';
import { assetSchema, loanSchema } from '@/lib/validation/finance';
import { WizardTemplatePicker } from '@/components/create/templates/WizardTemplatePicker';
import { plainIssue } from '@/components/create/EntityForm/hooks/plainIssue';
import { withoutRefusedNulls } from '@/components/create/EntityForm/hooks/withoutRefusedNulls';
import type { EntityConfig } from '@/components/create/types';
import * as configs from '@/config/entity-configs';
import { COMPONENT_STYLES } from '@/config/design-system';

const firstMessage = (
  schema: { shape: Record<string, { safeParse: (v: unknown) => unknown }> },
  field: string,
  value: unknown
) => {
  const result = schema.shape[field].safeParse(value) as {
    success: boolean;
    error?: { issues: { message: string }[] };
  };
  return result.success ? null : result.error?.issues[0]?.message;
};

describe('number fields speak plainly', () => {
  it.each([
    [userProductSchema, 'inventory_count', -110],
    [userServiceSchema, 'duration_minutes', -5],
    [assetSchema, 'estimated_value', -5],
    [assetSchema, 'max_rental_period', 0],
    [assetSchema, 'min_rental_period', 1.5],
    [loanSchema, 'interest_rate', 150],
    [loanSchema, 'interest_rate', -2],
  ])('%#: %s rejects %s without developer text', (schema, field, value) => {
    const message = firstMessage(schema as never, field as string, value);
    expect(message).toBeTruthy();
    expect(message).not.toMatch(/expected|Invalid input|Too (small|big)|>=|<=/);
  });

  it('says what to do', () => {
    expect(firstMessage(loanSchema as never, 'interest_rate', 150)).toBe('Must be 100 or less');
    expect(firstMessage(assetSchema as never, 'min_rental_period', 1.5)).toBe('Use a whole number');
  });
});

describe('every create form', () => {
  const forms = Object.values(configs).filter(
    (c): c is EntityConfig<Record<string, unknown>> =>
      typeof c === 'object' && c !== null && 'fieldGroups' in c && 'validationSchema' in c
  );

  it('opens again with the fields that were left empty', () => {
    for (const form of forms) {
      const names = form.fieldGroups.flatMap(g => g.fields ?? []).map(f => f.name);
      for (const name of names) {
        // May it be left out? Then a saved null must not block the form.
        const left = { ...form.defaultValues, [name]: undefined };
        const says = (data: Record<string, unknown>) =>
          form.validationSchema.safeParse(data).error?.issues.some(i => i.path[0] === name);
        if (!says(left)) {
          const saved = { ...form.defaultValues, [name]: null };
          expect(says(withoutRefusedNulls(form, saved)) ?? false, `${form.name}: ${name}`).toBe(
            false
          );
        }
      }
    }
  });

  it('says what to do under each field left empty, never developer text', () => {
    expect(forms.length).toBeGreaterThan(8);
    for (const form of forms) {
      const data = { ...form.defaultValues };
      const issues = form.validationSchema.safeParse(data).error?.issues ?? [];
      for (const issue of issues) {
        expect(plainIssue(issue, data), `${form.name}: ${String(issue.path[0])}`).not.toMatch(
          /expected|received|Invalid|Too (small|big)/
        );
      }
    }
  });
});

describe('the template picker', () => {
  // Templates open in a dialog over the form, so there is no "Start from
  // scratch" card: the form is it. Nothing reads as chosen until a pick.
  it('starts with nothing chosen', () => {
    render(
      <WizardTemplatePicker
        templates={[{ id: 't1', name: 'Cargo bike', description: 'A bike', defaults: {} }] as never}
        onSelectTemplate={() => {}}
      />
    );
    expect(screen.queryByText('Start from scratch')).toBeNull();
    for (const button of screen.getAllByRole('button')) {
      expect(button.getAttribute('aria-pressed')).not.toBe('true');
    }
  });
});

it('a button never squeezes its icon', () => {
  expect(COMPONENT_STYLES.button.base).toContain('[&_svg]:shrink-0');
});
