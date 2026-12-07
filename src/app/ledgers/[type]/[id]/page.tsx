import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import Link from '@/components/ui/Link';
import { createServerClient } from '@/lib/supabase/server';
import {
  ENTITY_REGISTRY,
  ENTITY_TYPES,
  getTableName,
  type EntityType,
} from '@/config/entity-registry';
import { readCauseLedger } from '@/services/wallets/causeLedger';
import CauseLedgerView from '@/components/wallets/CauseLedgerView';
import { notFoundTitle } from '@/config/not-found';

/**
 * The ledger reads the chain, so the page is regenerated at most every five
 * minutes: a shared page must not turn each visitor into explorer requests.
 */
export const revalidate = 300;

interface PageProps {
  params: Promise<{ type: string; id: string }>;
}

/**
 * The entity as a visitor may see it, through the visitor's own client: if
 * row-level security hides the entity, its ledger is hidden with it.
 */
async function readEntity(type: string, id: string) {
  if (!(ENTITY_TYPES as readonly string[]).includes(type)) {
    return null;
  }
  const entityType = type as EntityType;
  const meta = ENTITY_REGISTRY[entityType];
  const titleColumn = meta.titleColumn ?? 'title';
  const supabase = await createServerClient();
  const { data } = await supabase
    .from(getTableName(entityType))
    .select(`id, ${titleColumn}`)
    .eq('id', id)
    .maybeSingle();
  const row = data as Record<string, unknown> | null;
  if (!row) {
    return null;
  }
  return {
    entityType,
    title: String(row[titleColumn] ?? meta.name),
    kind: meta.name,
    href: `${meta.publicBasePath}/${id}`,
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { type, id } = await params;
  const entity = await readEntity(type, id);
  if (!entity) {
    return { title: notFoundTitle() };
  }
  return {
    title: `Where the money went — ${entity.title}`,
    description: `Every Bitcoin payment made for ${entity.title}, and what happened to it, read from the blockchain.`,
  };
}

export default async function CauseLedgerPage({ params }: PageProps) {
  const { type, id } = await params;
  const entity = await readEntity(type, id);
  if (!entity) {
    notFound();
  }
  // Null unless the owner made this fundraise fully public. Not found and not
  // public read the same, so a visitor cannot tell a private ledger exists.
  const ledger = await readCauseLedger(entity.entityType, id);
  if (!ledger) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <Link
        href={entity.href}
        className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-secondary transition-colors hover:text-fg-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {entity.title}
      </Link>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-display text-fg-primary sm:text-3xl">
          Where the money went
        </h1>
        <p className="mt-1 text-sm text-fg-secondary">
          Every Bitcoin payment made for {entity.title}, and what happened to it.
        </p>
      </header>
      <CauseLedgerView ledger={ledger} entityTitle={entity.title} />
    </div>
  );
}
