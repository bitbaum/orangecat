'use client';

import type { CreateOwner } from '../owner';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useUserCurrency } from '@/hooks/useUserCurrency';
import Loading from '@/components/Loading';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';

import { GuidancePanel } from '../GuidancePanel';
import { AIPrefillBar } from '../AIPrefillBar';
import { AIEditFold } from './components/AIEditFold';
import type { EntityConfig } from '../types';

import { EntityCreationSuccess } from '../EntityCreationSuccess';
import type { CreatedEntity } from './hooks/entityFormSubmitAction';
import { useEntityFormState } from './hooks/useEntityFormState';
import { formatRelativeTime } from './hooks/useEntityFormDraft';
import { useFieldVisibility } from './hooks/useFieldVisibility';
import { useAiExistingData } from './hooks/useAiExistingData';
import { useEntityFormSubmit } from './hooks/useEntityFormSubmit';
import { FormHeader, editDocumentTitle } from './components/FormHeader';
import { FormInfoBanner } from './components/FormInfoBanner';
import { FormActions } from './components/FormActions';
import { FoldedFieldGroups } from './components/FoldedFieldGroups';
import { FormFieldGroups } from './components/FormFieldGroups';

export interface WizardMode {
  currentStep: number;
  totalSteps: number;
  visibleFields: string[];
  onNext?: () => void;
  onPrevious?: () => void;
  onSkip?: () => void;
  isLastStep?: boolean;
}

interface EntityFormProps<T extends Record<string, unknown>> {
  config: EntityConfig<T>;
  initialValues?: Partial<T>;
  onSuccess?: (data: T & { id: string }) => void;
  onError?: (error: string) => void;
  mode?: 'create' | 'edit';
  entityId?: string;
  wizardMode?: WizardMode;
  /** When true, removes page-level wrapper (min-h-screen, FormHeader) for embedding in dialogs */
  embedded?: boolean;
  /**
   * Actor that will own the created entity. `null` = personal actor. Group
   * actor IDs are validated server-side (resolveCreationActor) — invalid
   * IDs return 403.
   */
  /** Who will own it (ADR-0004 D8). Defaults to the signed-in user. */
  owner?: CreateOwner;
  /** Right-aligned header actions on the full page (owner picker, template offer). */
  headerActions?: ReactNode;
}

export function EntityForm<T extends Record<string, unknown>>({
  config,
  initialValues,
  onSuccess,
  onError,
  mode = 'create',
  entityId,
  wizardMode,
  embedded,
  owner,
  headerActions,
}: EntityFormProps<T>) {
  const { user, isLoading: authLoading, hydrated } = useAuth();
  const userCurrency = useUserCurrency();

  const {
    formState,
    initialFormData,
    untouchedFormData,
    aiGeneratedFields,
    lastSavedAt,
    handleFieldChange,
    handleFieldFocus,
    handleAIPrefill,
    clearDraft,
    setSubmitting,
    setErrors,
    validateField,
  } = useEntityFormState({ config, initialValues, userCurrency, userId: user?.id, mode });

  const [createdEntity, setCreatedEntity] = useState<CreatedEntity | null>(null);

  // Flat field list for the AI bar: it offers only the adjustments this form's
  // fields support, and names changed fields by their label.
  const aiAssistFields = useMemo(
    () => config.fieldGroups.flatMap(group => group.fields ?? []),
    [config.fieldGroups]
  );

  const handleFieldBlur = useCallback(
    (fieldName: string) => validateField(fieldName),
    [validateField]
  );

  const { isFieldVisible, isGroupVisible, visibleFieldGroups } = useFieldVisibility({
    formData: formState.data,
    fieldGroups: config.fieldGroups,
    wizardMode,
  });

  const { handleSubmit } = useEntityFormSubmit({
    config,
    formState,
    mode,
    entityId,
    user,
    onSuccess,
    onError,
    clearDraft,
    setSubmitting,
    setErrors,
    onEntityCreated: setCreatedEntity,
    handleFieldChange,
    wizardMode,
    owner,
  });

  const aiExistingData = useAiExistingData(mode, formState.data, initialFormData);

  // The create layouts' metadata names the tab "New …"; an edit is not that.
  const ownsPage = mode === 'edit' && !wizardMode && !embedded;
  useEffect(() => {
    if (ownsPage) {
      document.title = editDocumentTitle(config.name);
    }
  }, [ownsPage, config.name]);

  if (!hydrated || authLoading) {
    return <Loading fullScreen message="Loading..." />;
  }
  if (!user) {
    return null;
  }

  if (createdEntity) {
    return (
      <EntityCreationSuccess
        entityType={config.type === 'organization' ? 'group' : config.type}
        entityId={createdEntity.id}
        entityTitle={createdEntity.title}
        entityTypeName={config.name}
        dashboardUrl={config.backUrl}
        record={createdEntity.record}
      />
    );
  }

  const fieldGroupsProps = {
    visibleFieldGroups,
    isGroupVisible,
    isFieldVisible,
    formState,
    handleFieldChange,
    handleFieldFocus,
    handleFieldBlur,
    aiGeneratedFields,
    entity: mode === 'edit' && entityId ? { type: config.type, id: entityId } : undefined,
  };

  /**
   * FORM WIDTH SSOT
   *
   * Two layout modes, one rule: the form fields always get the full width of
   * a single comfortable content column — never a fraction of one.
   *
   * - Hosted (wizard step / embedded dialog): the host already provides the
   *   card + width. Render the bare form so fields span the host's content
   *   width. (Previously this branch kept a `lg:grid-cols-3` + `col-span-2`
   *   grid whose third column — the GuidancePanel — is never rendered in
   *   wizard mode, cramping every input to ~2/3 of an already-nested card.)
   * - Full page (create without wizard / edit): a max-w-6xl shell where the
   *   form card takes 2/3 (~3xl of fields) and the GuidancePanel 1/3.
   */
  const formElement = (
    // noValidate: the schema validates, in words. The browser's own number
    // checks rejected valid amounts (step=1 from min 0.00001 refused 0.01 BTC;
    // step 0.1 refused a 4.75% rate) with a native bubble the form never saw.
    <form onSubmit={handleSubmit} noValidate className="space-y-8">
      {/* Fill with AI leads a create form (in a wizard: its first step only,
          since it fills every step from one sentence). On edit the fields are
          what the person came for, so the helper folds in after them. */}
      {mode === 'create' && showAIPrefill(wizardMode) && (
        <AIPrefillBar
          formType={config.type}
          onPrefill={handleAIPrefill}
          disabled={formState.isSubmitting}
          existingData={aiExistingData}
          mode={mode}
          fields={aiAssistFields}
        />
      )}

      {/* A wizard already asks in steps, and on edit every field may be the
          one the person came for. */}
      {mode === 'create' && !wizardMode ? (
        <FoldedFieldGroups {...fieldGroupsProps} untouched={untouchedFormData} />
      ) : (
        <FormFieldGroups {...fieldGroupsProps} />
      )}

      {mode === 'edit' && (
        <AIEditFold
          formType={config.type}
          onPrefill={handleAIPrefill}
          disabled={formState.isSubmitting}
          existingData={aiExistingData}
          fields={aiAssistFields}
        />
      )}

      {config.infoBanner && <FormInfoBanner banner={config.infoBanner} />}

      {formState.errors.general && (
        <div className="oc-error-surface">
          <p className="text-sm">{formState.errors.general}</p>
        </div>
      )}

      {/* No in-form template panel: templates live ONLY in the wizard's step-1
          picker. A second "Need inspiration?" panel inside the form duplicated
          that step and could silently overwrite fields already filled in. */}

      <FormActions
        isSubmitting={formState.isSubmitting}
        mode={mode}
        entityName={config.name}
        backUrl={config.backUrl}
        wizardMode={wizardMode}
        lastSavedAt={lastSavedAt}
        formatRelativeTime={formatRelativeTime}
      />
    </form>
  );

  // Hosted mode: wizard step card or dialog owns the chrome — bare form,
  // full width of the host's content column.
  if (wizardMode || embedded) {
    return formElement;
  }

  return (
    <div className={`min-h-screen bg-surface-page p-4 sm:p-6 lg:p-8 pb-24 md:pb-8`}>
      <FormHeader
        name={config.name}
        namePlural={config.namePlural}
        pageDescription={config.pageDescription}
        backUrl={config.backUrl}
        mode={mode}
        actions={headerActions}
      />

      <div className="max-w-6xl grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card>
            {/* Edit: the page header already says "Edit Project"; a second
                heading inside the card said it again. */}
            {mode === 'create' && (
              <CardHeader>
                <CardTitle>{config.formTitle}</CardTitle>
                <CardDescription>{config.formDescription}</CardDescription>
              </CardHeader>
            )}
            <CardContent className={mode === 'edit' ? 'pt-6' : undefined}>
              {formElement}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-1">
          <GuidancePanel
            activeField={formState.activeField}
            guidanceContent={config.guidanceContent}
            defaultGuidance={config.defaultGuidance}
          />
        </div>
      </div>
    </div>
  );
}

/** The AI bar shows on a single-page form and on a wizard's first step. */
export function showAIPrefill(wizardMode?: Pick<WizardMode, 'currentStep'>): boolean {
  return !wizardMode || wizardMode.currentStep === 0;
}
