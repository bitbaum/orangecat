/**
 * FORM HEADER COMPONENT
 *
 * The create/edit page header, drawn by PageHeader (the SSOT for signed-in
 * page chrome) so a create form, a wizard and a list page share one frame:
 * breadcrumb → title → subtitle, with actions (owner, template) on the right.
 * It used to hand-build its own header with a palette-coloured type icon.
 */

import type { ReactNode } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { APP_NAME } from '@/config/brand';

interface FormHeaderProps {
  name: string;
  namePlural: string;
  pageDescription: string;
  backUrl: string;
  mode: 'create' | 'edit';
  actions?: ReactNode;
  className?: string;
}

export function formHeaderTitle(mode: 'create' | 'edit', name: string): string {
  return `${mode === 'create' ? 'Create' : 'Edit'} ${name}`;
}

/**
 * Edit is not create: the create page's pitch ("Create a project and start
 * receiving funding…") read as if saving would make a second one.
 */
export function formHeaderSubtitle(
  mode: 'create' | 'edit',
  name: string,
  pageDescription: string
): string {
  return mode === 'create'
    ? pageDescription
    : `Change the details of your ${name.toLowerCase()}. Nothing changes until you save.`;
}

/** The browser tab's words while editing; the create layouts' metadata says "New …". */
export function editDocumentTitle(name: string): string {
  return `Edit ${name} | ${APP_NAME}`;
}

export function FormHeader({
  name,
  namePlural,
  pageDescription,
  backUrl,
  mode,
  actions,
  className = 'mb-6',
}: FormHeaderProps) {
  const title = formHeaderTitle(mode, name);
  return (
    <PageHeader
      className={className}
      title={title}
      subtitle={formHeaderSubtitle(mode, name, pageDescription)}
      breadcrumbs={[{ label: namePlural, href: backUrl }, { label: title }]}
      actions={actions}
    />
  );
}
