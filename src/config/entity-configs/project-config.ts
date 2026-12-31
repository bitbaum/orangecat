/**
 * PROJECT ENTITY CONFIGURATION
 *
 * Defines the form structure, validation, and guidance for project creation.
 *
 * Created: 2025-12-06
 * Last Modified: 2025-12-06
 * Last Modified Summary: Initial project configuration
 */

import { walletFieldGroup } from './wallet-field-group';
import { Rocket } from 'lucide-react';
import { projectSchema, type ProjectData } from '@/lib/validation';
import {
  projectGuidanceContent,
  projectDefaultGuidance,
} from '@/lib/entity-guidance/project-guidance';
import type { FieldGroup, WizardConfig } from '@/components/create/types';
import { PROJECT_TEMPLATES, type ProjectTemplate } from '@/components/create/templates';
import { createEntityConfig } from './base-config-factory';
import { ENTITY_REGISTRY } from '@/config/entity-registry';

// ==================== FIELD GROUPS ====================

const fieldGroups: FieldGroup[] = [
  {
    id: 'basic',
    title: 'Basic Information',
    description: 'Essential details about your project',
    fields: [
      {
        name: 'title',
        label: 'Project Title',
        type: 'text',
        placeholder: 'e.g., Build a Community Garden',
        required: true,
        colSpan: 2,
      },
      {
        name: 'description',
        label: 'Project Description',
        type: 'textarea',
        placeholder: 'Describe your project in detail...',
        rows: 6,
        required: true,
        colSpan: 2,
        hint: "Be specific about what you're building, who it helps, and why it matters.",
      },
      {
        name: 'work_status',
        label: 'Current Status',
        type: 'textarea',
        placeholder: 'e.g., Wiring the payment flow — beta opens next week.',
        rows: 2,
        colSpan: 2,
        hint: 'Where the work stands right now. The description says what it is; this says what is happening.',
      },
    ],
  },
  {
    id: 'funding',
    title: 'Funding Goals',
    description: 'How much you want to raise, and for what',
    fields: [
      {
        name: 'goal_amount',
        label: 'Funding Goal',
        type: 'currency',
        isGoal: true,
        placeholder: '10000',
        hint: 'How much you want to raise. Leave empty if there is no target.',
      },
      {
        name: 'funding_purpose',
        label: 'Funding Purpose',
        type: 'textarea',
        placeholder: 'How will the funds be used?',
        rows: 3,
        hint: 'Explain how funding will be spent and what impact it will create.',
      },
    ],
  },
  walletFieldGroup({ addressColumns: true }),
  {
    id: 'details',
    title: 'Project Details',
    description: 'Additional information about your project',
    fields: [
      {
        // Optional. The studio's own products show their mark from the registry instead.
        name: 'logo_url',
        label: 'Logo',
        type: 'image',
        hint: "Your project's logo, shown on its page and cards.",
        colSpan: 2,
      },
      {
        name: 'website_url',
        label: 'Project Website',
        type: 'url',
        placeholder: 'https://your-project.com',
        hint: 'Your project website or landing page.',
      },
      {
        name: 'source_url',
        label: 'Source',
        type: 'url',
        placeholder: 'https://github.com/you/your-project',
        hint: 'Where the facts about this project are kept: a public GitHub repository, a website or a Loki project. It is shown as a link, and you can compare your text with it at any time. Your website above is read with it.',
      },
      {
        name: 'category',
        label: 'Category',
        type: 'text',
        placeholder: 'e.g., Technology, Environment, Education',
        hint: 'Main category that best describes your project',
      },
      {
        name: 'tags',
        label: 'Tags',
        type: 'tags',
        placeholder: 'Add relevant tags...',
        hint: 'Add tags to help people discover your project',
      },
      {
        name: 'start_date',
        label: 'Start Date',
        type: 'date',
        hint: 'When you plan to start.',
      },
      {
        name: 'target_completion',
        label: 'Target Completion',
        type: 'date',
        hint: 'When you expect to finish.',
      },
    ],
  },
  {
    id: 'visibility',
    title: 'Profile Visibility',
    description: 'Control where this project appears',
    fields: [
      {
        name: 'show_on_profile',
        label: 'Show on Public Profile',
        type: 'checkbox',
        hint: 'When enabled, this project will appear on your public profile page',
        colSpan: 2,
      },
    ],
  },
];

// ==================== WIZARD CONFIGURATION ====================

const wizardConfig: WizardConfig = {
  enabled: true,
  steps: [
    {
      id: 'basic',
      title: 'Basic Info',
      description: 'Tell us about your project',
      optional: false,
      fields: ['title', 'description', 'work_status'],
    },
    {
      id: 'funding',
      title: 'Funding',
      description: 'How much you want to raise, and where the money goes',
      optional: false,
      fields: ['goal_amount', 'funding_purpose', 'bitcoin_address', 'lightning_address'],
    },
    {
      id: 'additional',
      title: 'Additional',
      description: 'Add more details to help people discover your project',
      optional: true,
      fields: [
        'website_url',
        'source_url',
        'category',
        'tags',
        'start_date',
        'target_completion',
        'show_on_profile',
      ],
    },
  ],
};

// ==================== CONFIGURATION ====================

export const projectConfig = createEntityConfig<ProjectData>({
  entityType: 'project',
  name: 'Project',
  namePlural: 'Projects',
  icon: Rocket,
  colorTheme: 'orange',
  backUrl: ENTITY_REGISTRY['project'].basePath,
  successUrl: `${ENTITY_REGISTRY['project'].publicBasePath}/[id]`,
  pageTitle: 'Create Project',
  pageDescription: 'Create a project and start receiving funding from your community.',
  formTitle: 'Project Information',
  formDescription: 'Tell your story and set funding goals',
  fieldGroups,
  validationSchema: projectSchema,
  defaultValues: {
    title: '',
    description: '',
    goal_amount: undefined,
    currency: undefined, // Will be set from user's profile preference in EntityForm
    funding_purpose: '',
    bitcoin_address: '',
    lightning_address: '',
    website_url: '',
    source_url: '',
    logo_url: '',
    category: '',
    tags: [],
    start_date: '',
    target_completion: '',
    // Checked by default — matches the DB show_on_profile default and other configs.
    show_on_profile: true,
  },
  guidanceContent: projectGuidanceContent,
  defaultGuidance: projectDefaultGuidance,
  templates: PROJECT_TEMPLATES as unknown as ProjectTemplate[],
  wizardConfig,
});
