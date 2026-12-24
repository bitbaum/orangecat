// @vitest-environment jsdom
/** A new thing asks first for what it cannot be saved without; the rest is one closed line. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FoldedFieldGroups } from '@/components/create/EntityForm/components/FoldedFieldGroups';
import { focusFirstInvalidField } from '@/components/create/EntityForm/hooks/focusFirstInvalidField';
import {
  currencyChooserField,
  splitFieldGroups,
} from '@/components/create/EntityForm/hooks/formLayout';
import type { FieldGroup } from '@/components/create/types';
import { circleConfig } from '@/config/entity-configs/circle-config';
import { productConfig } from '@/config/entity-configs/product-config';
import { researchWizardConfig } from '@/config/entity-configs/research-wizard-config';
import { serviceConfig } from '@/config/entity-configs/service-config';

const names = (groups: FieldGroup[]) => groups.flatMap(g => (g.fields ?? []).map(f => f.name));
// The wallet picker reads the network; what is under test is the fold.
const groups = productConfig.fieldGroups.filter(group => !group.customComponent);

function form(data: Record<string, unknown> = {}, errors: Record<string, string> = {}) {
  const defaults = productConfig.defaultValues as Record<string, unknown>;
  return (
    <FoldedFieldGroups
      visibleFieldGroups={groups}
      isGroupVisible={() => true}
      isFieldVisible={() => true}
      formState={{
        data: { ...defaults, currency: 'CHF', ...data },
        errors,
        isSubmitting: false,
        isDirty: false,
        activeField: null,
      }}
      handleFieldChange={vi.fn()}
      handleFieldFocus={vi.fn()}
      handleFieldBlur={vi.fn()}
      aiGeneratedFields={{ fields: new Set<string>(), confidence: {} }}
      untouched={defaults}
    />
  );
}

const fold = () => screen.getByText('More details').closest('details') as HTMLDetailsElement;

describe('what a create form asks first', () => {
  it('a product: its name and its price', () => {
    const { first, more } = splitFieldGroups(productConfig.fieldGroups);
    expect(names(first)).toEqual(['title', 'price']);
    expect(names(more)).toContain('description');
    expect(more.some(group => group.customComponent)).toBe(true);
  });

  it('a service: how it is charged, with both prices, since one of them is required', () => {
    const { first } = splitFieldGroups(serviceConfig.fieldGroups);
    expect(names(first)).toEqual([
      'title',
      'category',
      'pricing_model',
      'hourly_rate',
      'fixed_price',
    ]);
  });

  it('a study: the question, the field, and a goal that may stay empty', () => {
    const { first } = splitFieldGroups(researchWizardConfig.fieldGroups);
    expect(names(first)).toEqual(['title', 'description', 'field', 'funding_goal_btc']);
    const typed = { title: 'Why do bees dance?', description: 'I want to know.', field: 'biology' };
    const untouched = { ...researchWizardConfig.defaultValues, ...typed };
    expect(researchWizardConfig.validationSchema.safeParse(untouched).success).toBe(true);
  });

  it('loses no field and asks for none twice', () => {
    for (const config of [productConfig, serviceConfig, circleConfig]) {
      const all = config.fieldGroups as FieldGroup[];
      const { first, more } = splitFieldGroups(all);
      expect([...names(first), ...names(more)].sort()).toEqual(names(all).sort());
    }
  });

  it('folds nothing away when only a little would be', () => {
    const short: FieldGroup[] = [
      {
        id: 'a',
        title: 'A',
        fields: [
          { name: 'title', label: 'Title', type: 'text', required: true },
          { name: 'tags', label: 'Tags', type: 'tags' },
        ],
      },
    ];
    expect(splitFieldGroups(short)).toEqual({ first: short, more: [] });
  });

  it('has its one currency chooser on the first amount on screen', () => {
    const shown = (field: { name: string }) => field.name !== 'hourly_rate';
    expect(currencyChooserField(serviceConfig.fieldGroups, () => true, shown)).toBe('fixed_price');
  });
});

describe('More details', () => {
  it('is closed on an untouched form, and one tap opens it', () => {
    render(form());
    expect(fold().open).toBe(false);
    expect(document.getElementById('price')?.closest('details')).toBeNull();
    fireEvent.click(screen.getByText('More details'));
    expect(fold().open).toBe(true);
  });

  it('is open when something in it is already filled in', () => {
    render(form({ description: 'Blue, 12oz' }));
    expect(fold().open).toBe(true);
  });

  it('opens when the Cat fills something in it later', () => {
    const { rerender } = render(form());
    rerender(form({ description: 'Blue, 12oz' }));
    expect(fold().open).toBe(true);
  });

  it('opens for a choice that was made for the person, not only for typed words', () => {
    render(form({ show_on_profile: false }));
    expect(fold().open).toBe(true);
  });

  it('stays closed when only the currency is another one: that is chosen on the price', () => {
    render(form({ currency: 'BTC' }));
    expect(fold().open).toBe(false);
  });

  it('opens for an error on a choice, which has no single field to jump to', () => {
    const { rerender } = render(form());
    rerender(form({}, { fulfillment_type: 'Choose one' }));
    expect(focusFirstInvalidField(groups, ['fulfillment_type'])).toBeNull();
    expect(fold().open).toBe(true);
    expect(screen.getByText('Choose one')).toBeInTheDocument();
  });

  it('has no heading over nothing: the price is above, so "Pricing" is not in it', () => {
    render(form());
    expect(screen.queryByText('Pricing')).toBeNull();
    expect(screen.getByText('Inventory & Fulfillment')).toBeInTheDocument();
  });

  it('opens for a field in error', () => {
    render(form());
    expect(focusFirstInvalidField(groups, ['inventory_count'])).toBe('inventory_count');
    expect(fold().open).toBe(true);
    expect(document.getElementById('inventory_count')).toHaveFocus();
  });
});
