'use client';

/**
 * AppSwitcher — one calm menu for the OrangeCat & Bitbaum ecosystem apps.
 *
 * Reads directly from OWN_APPS (Studio, Calendar, Messages) and
 * ECOSYSTEM_PILLARS (Loki, Solon) so sibling apps stay one click away without
 * crowding the primary sidebar.
 */

import Link from '@/components/ui/Link';
import { BookOpen, ExternalLink, FlaskConical, LayoutGrid, Sparkles } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Mark } from '@/components/brand/Mark';
import { HeaderIconButton } from './HeaderIconButton';
import { OWN_APPS } from '@/config/own-apps';
import { ECOSYSTEM, ECOSYSTEM_PILLARS } from '@/config/ecosystem';
import { ROUTES } from '@/config/routes';

const OWN_APP_LIST = [OWN_APPS.calendar, OWN_APPS.messages, OWN_APPS.studio] as const;
const SIBLING_PILLARS = ECOSYSTEM_PILLARS.filter(pillar => !pillar.isSelf);
const SPOKE_APPS = [
  {
    key: 'creative-studio',
    title: ECOSYSTEM.creativeStudio.title,
    tagline: 'Standalone music, writing & art studio',
    siteUrl: ECOSYSTEM.creativeStudio.siteUrl,
    icon: Sparkles,
  },
  {
    key: 'nerd',
    title: ECOSYSTEM.nerd.title,
    tagline: 'Open literature & verifiable DeSci research',
    siteUrl: ECOSYSTEM.nerd.siteUrl,
    icon: FlaskConical,
  },
  {
    key: 'biaslens',
    title: ECOSYSTEM.biasLens.title,
    tagline: 'Multi-angle news & media bias analysis',
    siteUrl: ECOSYSTEM.biasLens.siteUrl,
    icon: BookOpen,
  },
] as const;

export function AppSwitcher() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <HeaderIconButton icon={LayoutGrid} label="Switch app" title="Apps" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-2">
        <DropdownMenuLabel className="px-2 py-1 text-xs font-medium uppercase tracking-caps text-fg-tertiary">
          Apps
        </DropdownMenuLabel>
        {OWN_APP_LIST.map(app => (
          <DropdownMenuItem key={app.id} asChild className="p-0">
            <Link
              href={app.startUrl}
              className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-overlay"
            >
              <Mark mark={app.mark} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-fg-primary">{app.name}</span>
                <span className="block truncate text-xs text-fg-secondary">{app.description}</span>
              </span>
            </Link>
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator className="my-1.5" />
        <DropdownMenuLabel className="px-2 py-1 text-xs font-medium uppercase tracking-caps text-fg-tertiary">
          Independent apps
        </DropdownMenuLabel>
        {SPOKE_APPS.map(spoke => {
          const Icon = spoke.icon;
          return (
            <DropdownMenuItem key={spoke.key} asChild className="p-0">
              <a
                href={spoke.siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-overlay"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-overlay text-fg-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg-primary">{spoke.title}</span>
                  <span className="block truncate text-xs text-fg-secondary">{spoke.tagline}</span>
                </span>
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0 text-fg-tertiary"
                  aria-hidden="true"
                />
              </a>
            </DropdownMenuItem>
          );
        })}

        <DropdownMenuSeparator className="my-1.5" />
        <DropdownMenuLabel className="px-2 py-1 text-xs font-medium uppercase tracking-caps text-fg-tertiary">
          Ecosystem
        </DropdownMenuLabel>
        {SIBLING_PILLARS.map(pillar => {
          const Icon = pillar.icon;
          return (
            <DropdownMenuItem key={pillar.key} asChild className="p-0">
              <a
                href={pillar.siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-overlay"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-overlay text-fg-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg-primary">{pillar.title}</span>
                  <span className="block truncate text-xs text-fg-secondary">{pillar.tagline}</span>
                </span>
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0 text-fg-tertiary"
                  aria-hidden="true"
                />
              </a>
            </DropdownMenuItem>
          );
        })}

        <DropdownMenuSeparator className="my-1.5" />
        <DropdownMenuItem asChild className="p-0">
          <Link
            href={ROUTES.ECOSYSTEM}
            className="flex min-h-11 w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium text-fg-secondary hover:bg-surface-overlay hover:text-fg-primary"
          >
            <span>Explore the full stack</span>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
