/**
 * GROUP ENTITY CONFIGURATION
 *
 * Defines the form structure, validation, and guidance for group creation.
 * Follows the modular EntityConfig pattern for consistency.
 *
 * Created: 2025-12-30
 * Last Modified: 2025-12-30
 * Last Modified Summary: Initial group config following EntityConfig pattern
 */

import { walletFieldGroup } from './wallet-field-group';
import { Users } from 'lucide-react';
import { createGroupSchema, type CreateGroupSchemaType } from '@/services/groups/validation';
import { groupGuidanceContent, groupDefaultGuidance } from '@/lib/entity-guidance/group-guidance';
import type { FieldGroup } from '@/components/create/types';
import { GROUP_TEMPLATES } from '@/components/create/templates/group-templates';
import { createEntityConfig } from './base-config-factory';
import { getGroupLabelsArray, PLACE_BOUND_LABELS, GROUP_LABELS } from '@/config/group-labels';
import { GOVERNANCE_PRESETS } from '@/config/governance-presets';
import { ENTITY_REGISTRY } from '@/config/entity-registry';

/** "Town, Charter city and Local fund": the place-bound kinds as one English list. */
const placeBoundNames = PLACE_BOUND_LABELS.map(id => GROUP_LABELS[id].name);
const placeBoundKinds =
  placeBoundNames.length > 1
    ? `${placeBoundNames.slice(0, -1).join(', ')} and ${placeBoundNames[placeBoundNames.length - 1]}`
    : (placeBoundNames[0] ?? '');

// ==================== FIELD GROUPS ====================

const fieldGroups: FieldGroup[] = [
  {
    id: 'label',
    title: `${ENTITY_REGISTRY.group.name} Type`,
    description: "Labels influence defaults but don't restrict capabilities",
    fields: [
      {
        name: 'label',
        label: `${ENTITY_REGISTRY.group.name} Label`,
        type: 'select',
        required: true,
        options: getGroupLabelsArray().map(label => ({
          value: label.key,
          label: `${label.name} - ${label.description}`,
        })),
        colSpan: 2,
      },
    ],
  },
  {
    id: 'basic',
    title: 'Basic Information',
    description: "Set up your group's foundation",
    fields: [
      {
        name: 'name',
        label: `${ENTITY_REGISTRY.group.name} Name`,
        type: 'text',
        placeholder: 'e.g., Bitcoin Investment Club, Ossetia Network State',
        required: true,
        colSpan: 2,
      },
      {
        name: 'description',
        label: 'Description',
        type: 'textarea',
        placeholder: "Describe your group's purpose and goals...",
        rows: 4,
        colSpan: 2,
      },
    ],
  },
  {
    id: 'place',
    title: 'Where it belongs',
    // A place is all three levels or none (placeProblem in @bitbaum/collective-kinds):
    // say so here, before the form refuses a country and region with no locality.
    description: `Optional for most kinds, but a place is all three: country, region and locality. ${placeBoundKinds} cannot exist without one.`,
    fields: [
      {
        name: 'country_code',
        label: 'Country',
        type: 'text',
        placeholder: 'CH',
        hint: 'Two-letter country code',
        colSpan: 1,
      },
      {
        name: 'region',
        label: 'Region',
        type: 'text',
        placeholder: 'Zürich',
        hint: 'Canton, state or province',
        colSpan: 1,
      },
      {
        name: 'locality',
        label: 'Locality',
        type: 'text',
        placeholder: 'Witikon',
        hint: 'Village, quarter or town — spelled the way its people spell it',
        colSpan: 2,
      },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    description: 'Configure how your group operates',
    fields: [
      {
        name: 'governance_preset',
        label: 'Governance Model',
        type: 'select',
        options: Object.entries(GOVERNANCE_PRESETS).map(([key, preset]) => ({
          value: key,
          label: `${preset.name} - ${preset.description}`,
        })),
        colSpan: 2,
      },
      {
        name: 'visibility',
        label: 'Visibility',
        type: 'select',
        options: [
          { value: 'public', label: 'Public - Anyone can see content' },
          { value: 'members_only', label: 'Members Only - Only members can see content' },
          { value: 'private', label: 'Private - Hidden from discovery' },
        ],
        colSpan: 2,
      },
      {
        name: 'is_public',
        label: 'Listed in Directory',
        type: 'checkbox',
        hint: 'Show this group in public group listings',
        colSpan: 2,
      },
    ],
  },
  walletFieldGroup({ description: 'Where money for this group should land', addressColumns: true }),
];

// ==================== DEFAULT VALUES ====================

const defaultValues: CreateGroupSchemaType = {
  name: '',
  description: '',
  label: 'circle',
  governance_preset: 'consensus',
  is_public: false,
  visibility: 'members_only',
  bitcoin_address: null,
  lightning_address: null,
  tags: [],
  avatar_url: null,
  banner_url: null,
  voting_threshold: null,
  country_code: null,
  region: null,
  locality: null,
};

// ==================== EXPORT CONFIG ====================


export const groupConfig = createEntityConfig<CreateGroupSchemaType>({
  entityType: 'group',
  // The registry's names, so the chooser, the list and this form agree
  // ("Organization"); the form used to say "Create Group".
  name: ENTITY_REGISTRY['group'].name,
  namePlural: ENTITY_REGISTRY['group'].namePlural,
  icon: Users,
  colorTheme: 'tiffany',
  backUrl: ENTITY_REGISTRY['group'].basePath,
  successUrl: `${ENTITY_REGISTRY['group'].publicBasePath}/[slug]`,
  pageTitle: `Create ${ENTITY_REGISTRY['group'].name}`,
  pageDescription: ENTITY_REGISTRY['group'].plain.what,
  formTitle: `${ENTITY_REGISTRY.group.name} Details`,
  formDescription:
    "Choose a label and configure your group. Labels influence defaults but don't restrict capabilities.",
  fieldGroups,
  validationSchema: createGroupSchema,
  defaultValues,
  guidanceContent: groupGuidanceContent,
  defaultGuidance: groupDefaultGuidance,
  templates: GROUP_TEMPLATES,
  infoBanner: {
    title: 'Labels are templates, not restrictions',
    content:
      'Labels help set smart defaults, but you can enable any features regardless of label. A "Family" can enable voting, and a "DAO" can disable treasury.',
    variant: 'info',
  },
});
