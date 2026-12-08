import type { Metadata } from 'next';
import { BarterForm } from '@/components/barter/BarterForm';
import { BARTER_COPY } from '@/config/barter';

export const metadata: Metadata = { title: BARTER_COPY.newTitle };

export default function NewBarterPage() {
  return <BarterForm />;
}
