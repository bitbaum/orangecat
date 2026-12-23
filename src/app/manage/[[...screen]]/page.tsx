import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { defineBackOffice, prepared, screenOf, type Provider } from '@bitbaum/adminkit';
import { numbersScreen, usageReport } from '@bitbaum/adminkit/numbers';
import { Numbers } from '@bitbaum/adminkit/numbers/react';
import { backOfficePage } from '@bitbaum/adminkit/react';
import { isMailConfigured } from '@bitbaum/mail-kit';
import '@bitbaum/chartkit/styles.css';
import '@bitbaum/adminkit/styles.css';
import '../manage.css';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import { brand } from '@/config/brand';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { checkHealth } from '@/lib/health';
import { getHostMetrics } from '@/lib/host-metrics';
import { caller, team } from '@/lib/manage/access';
import { messages, total, waiting, week } from '@/lib/manage/data';
import { usageFacts } from '@/lib/manage/usage';
import { getCatCompletionHealth } from '@/services/cat/completion-health';
import { logger } from '@/utils/logger';
import { read, toTeam } from '../actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Manage',
  robots: { index: false, follow: false },
};

const office = defineBackOffice({ product: brand.name, screens: [numbersScreen(brand.name)] });

/** The box holds every product: past this much used disk, all of them are at risk. */
const DISK_FULL_PCT = 90;

const unread: Provider = async () => {
  const { open, oldest } = await waiting();
  if (open === 0) {
    return [];
  }
  return [
    {
      id: 'inbox',
      area: 'customers',
      urgency: 'soon',
      title: `${open} message${open === 1 ? '' : 's'} nobody has read.`,
      detail: 'The feedback page promises that a person reads every one.',
      act: { label: 'Read them', href: 'inbox' },
      ...(oldest ? { since: new Date(oldest).toISOString() } : {}),
    },
  ];
};

const server: Provider = async () => {
  const { disk_used_pct: disk } = await getHostMetrics();
  if (disk === null || disk < DISK_FULL_PCT) {
    return [];
  }
  return [
    {
      id: 'health:disk',
      area: 'health',
      urgency: 'now',
      title: `The server's disk is ${Math.round(disk)}% full.`,
      detail: 'When it is full, every product on it stops.',
      act: { label: 'See what works', href: 'health' },
    },
  ];
};

/**
 * The back office: @bitbaum/adminkit's five screens over OrangeCat's own data.
 * Everybody who does not run OrangeCat gets the site's 404.
 */
export default async function ManagePage({
  params,
  searchParams,
}: {
  params: Promise<{ screen?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ screen }, search, who] = await Promise.all([
    params,
    searchParams,
    caller().catch(() => null),
  ]);
  const page = await backOfficePage({
    office,
    screen: screenOf(screen),
    who,
    base: '/manage',
    Link,
    leads: {
      inbox: 'What people sent from the feedback page, and what the Cat answered.',
      money: `How much ${brand.name} is used.`,
    },
    overview: async () => {
      const [actions, people, projects] = await Promise.all([
        prepared([server, unread]),
        week(DATABASE_TABLES.PROFILES).catch(() => null),
        week(ENTITY_REGISTRY.project.tableName).catch(() => null),
      ]);
      return {
        actions,
        all: search.all === '1',
        trends: [
          ...(people ? [{ label: 'New profiles', ...people }] : []),
          ...(projects ? [{ label: 'New projects', ...projects }] : []),
        ],
      };
    },
    inbox: async () => ({
      items: await messages(),
      setDone: read,
      emptyAction: { label: 'The feedback page', href: '/feedback' },
    }),
    people: async actor => {
      const group = await team();
      const members = group?.members ?? [];
      const self = members.some(m => m.userId === actor.userId)
        ? []
        : [{ userId: actor.userId, name: 'You', email: null, role: actor.role }];
      return {
        managers: [...self, ...members],
        pending: [],
        events: [],
        invite: toTeam,
        revoke: toTeam,
        remove: toTeam,
      };
    },
    health: async () => {
      const [report, host] = await Promise.all([checkHealth(), getHostMetrics()]);
      const up = (name: string) =>
        report.services.find(s => s.name === name)?.status === 'operational';
      const cat = getCatCompletionHealth();
      const disk = host.disk_used_pct;
      const backup = host.last_backup_age_hours;
      return {
        checks: [
          { id: 'site', ok: true },
          { id: 'data', ok: up('Database') },
          { id: 'mail', ok: isMailConfigured() },
          { id: 'chat', ok: cat.status !== 'down' },
          {
            id: 'sign-in',
            name: 'Signing in',
            ok: up('Authentication'),
            status: up('Authentication') ? 'Working' : 'Not answering',
          },
          {
            id: 'disk',
            name: "The server's disk",
            ok: disk !== null && disk < DISK_FULL_PCT,
            status: disk === null ? 'Cannot be read' : `${Math.round(disk)}% used`,
          },
          {
            id: 'backup',
            name: 'The backup',
            ok: backup !== null && backup < 48,
            status:
              backup === null
                ? 'This app cannot see a backup file'
                : `Last written ${Math.round(backup)} hours ago`,
          },
        ],
        support: {
          errors: [],
          links: [{ label: 'The health check', href: API_ROUTES.HEALTH }],
        },
      };
    },
    money: async () => {
      const [people, projects, wallets] = await Promise.all([
        total(DATABASE_TABLES.PROFILES).catch(() => null),
        total(ENTITY_REGISTRY.project.tableName).catch(() => null),
        total(DATABASE_TABLES.WALLETS).catch(() => null),
      ]);
      return {
        figures:
          people === null || projects === null || wallets === null
            ? null
            : [
                { label: 'Profiles', value: people },
                { label: 'Projects', value: projects },
                { label: 'Wallets connected', value: wallets },
              ],
        links: [
          {
            title: 'Plans and prices',
            body: `What ${brand.name} costs. Money between people never passes through it, so it is not counted here.`,
            href: '/pricing',
          },
        ],
      };
    },
    own: {
      numbers: async () => {
        const facts = await usageFacts().catch(error => {
          logger.error('Usage not readable', { error: String(error) }, 'Manage');
          return null;
        });
        return (
          <Numbers report={facts && usageReport(facts, new Date())} base="/manage" Link={Link} />
        );
      },
    },
  });
  if (!page) {
    notFound();
  }
  return <div className="oc-manage">{page}</div>;
}
