import type { Metadata } from 'next';
import { BarterScreen } from '@/components/barter/BarterScreen';
import { BARTER_COPY } from '@/config/barter';

export const metadata: Metadata = {
  title: BARTER_COPY.title,
  description: BARTER_COPY.subtitle,
};

export default function BarterPage() {
  return <BarterScreen />;
}
