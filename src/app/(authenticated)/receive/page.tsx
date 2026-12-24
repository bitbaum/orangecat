import type { Metadata } from 'next';
import { ReceiveScreen } from '@/components/receive/ReceiveScreen';
import { OTHER_WAYS_IN_WORDS } from '@/config/payment-methods';

export const metadata: Metadata = {
  title: 'Receive',
  description: `Get paid directly: in Bitcoin, or by ${OTHER_WAYS_IN_WORDS}.`,
};

export default function ReceivePage() {
  return <ReceiveScreen />;
}
