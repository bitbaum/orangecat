'use client';

import { FormField } from '../../FormField';
import { AIGeneratedIndicator } from './AIGeneratedIndicator';
import { currencyChooserField } from '../hooks/formLayout';
import type { FieldConfig, FieldGroup, FormState, AIGeneratedFields } from '../../types';

export interface FormFieldGroupsProps<T extends Record<string, unknown>> {
  visibleFieldGroups: FieldGroup[];
  isGroupVisible: (group: FieldGroup) => boolean;
  isFieldVisible: (field: FieldConfig) => boolean;
  formState: FormState<T>;
  handleFieldChange: (name: keyof T, value: unknown) => void;
  handleFieldFocus: (name: string) => void;
  handleFieldBlur: (name: string) => void;
  aiGeneratedFields: AIGeneratedFields;
  /** The saved entity on edit; custom sections act on it (funding visibility). */
  entity?: { type: string; id: string };
  /** The amount with the currency chooser, when the caller draws more groups than these. */
  chooserField?: string | null;
}

export function FormFieldGroups<T extends Record<string, unknown>>({
  visibleFieldGroups,
  isGroupVisible,
  isFieldVisible,
  formState,
  handleFieldChange,
  handleFieldFocus,
  handleFieldBlur,
  aiGeneratedFields,
  entity,
  chooserField = currencyChooserField(visibleFieldGroups, isGroupVisible, isFieldVisible),
}: FormFieldGroupsProps<T>) {
  const sharesCurrency = 'currency' in formState.data;
  return (
    <>
      {visibleFieldGroups.map(group => {
        if (!isGroupVisible(group)) {
          return null;
        }

        if (group.customComponent) {
          const CustomComponent = group.customComponent;
          // Custom sections get the same heading as every other section. They
          // used to render bare, so the wallet picker read as part of whatever
          // section came before it ("Pay into" under "Profile Visibility").
          return (
            <div key={group.id} className="space-y-4">
              <GroupHeading group={group} />
              <CustomComponent
                formData={formState.data as Record<string, unknown>}
                onFieldChange={(field, value) => handleFieldChange(field as keyof T, value)}
                disabled={formState.isSubmitting}
                entity={entity}
              />
            </div>
          );
        }

        // A "Currency" field of its own is there for the Cat to fill in; on
        // screen the chooser on the amount is that question.
        const shown = (group.fields ?? []).filter(
          field => isFieldVisible(field) && !(field.name === 'currency' && chooserField)
        );
        // Nothing to ask here now: no heading over an empty space either. "Pricing"
        // stood alone under a product's More details, its price being above.
        if (shown.length === 0) {
          return null;
        }

        return (
          <div key={group.id} className="space-y-4">
            <GroupHeading group={group} />

            {/* Single-column, full-width fields. A 2-up grid halved every input
                (~half width on desktop), which cramped long titles/text and
                couldn't be widened. Single-column forms are the best-practice
                default — faster to complete and readable at any text length. */}
            <div className="space-y-4">
              {shown.map(field => {
                const isAIGenerated = aiGeneratedFields.fields.has(field.name);
                const aiConfidence = aiGeneratedFields.confidence[field.name] || 0.7;

                return (
                  <div key={field.name} className={isAIGenerated ? 'relative' : ''}>
                    {isAIGenerated && <AIGeneratedIndicator confidence={aiConfidence} />}
                    <div
                      className={isAIGenerated ? 'ring-1 ring-border-strong rounded-md p-0.5' : ''}
                    >
                      <FormField
                        config={field}
                        value={formState.data[field.name as keyof T]}
                        error={formState.errors[field.name]}
                        onChange={value => handleFieldChange(field.name as keyof T, value)}
                        onFocus={() => handleFieldFocus(field.name)}
                        onBlur={() => handleFieldBlur(field.name)}
                        disabled={formState.isSubmitting}
                        subject={{
                          title: String(formState.data['title' as keyof T] ?? ''),
                          description: String(formState.data['description' as keyof T] ?? ''),
                        }}
                        currency={
                          sharesCurrency
                            ? (formState.data['currency' as keyof T] as string)
                            : undefined
                        }
                        choosesCurrency={!sharesCurrency || field.name === chooserField}
                        onCurrencyChange={
                          field.type === 'currency' && sharesCurrency
                            ? currency => handleFieldChange('currency' as keyof T, currency)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** A section's title and one line on what it is for. Nothing when untitled. */
function GroupHeading({ group }: { group: FieldGroup }) {
  if (!group.title) {
    return null;
  }
  return (
    <div>
      <h3 className="text-lg font-semibold text-fg-primary">{group.title}</h3>
      {group.description && <p className="text-base text-fg-secondary mt-1">{group.description}</p>}
    </div>
  );
}
