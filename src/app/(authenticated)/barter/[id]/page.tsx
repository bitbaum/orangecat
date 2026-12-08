import type { Metadata } from 'next';
import { BarterDetail } from '@/components/barter/BarterDetail';
import { BARTER_COPY } from '@/config/barter';

export const metadata: Metadata = { title: BARTER_COPY.title };

export default async function BarterDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BarterDetail id={id} />;
}
