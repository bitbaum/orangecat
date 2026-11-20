import type { Metadata } from 'next';
import { ownAppMetadata } from '@/config/own-apps';

export const metadata: Metadata = {
  title: { default: 'Messages', template: '%s | OrangeCat' },
  description: 'Direct messages and conversations on OrangeCat.',
  openGraph: {
    title: 'Messages - OrangeCat',
    description: 'Direct messages and conversations on OrangeCat.',
    type: 'website',
  },
  // Messages is its own app (config/own-apps.ts): it installs as Messages.
  ...ownAppMetadata('messages'),
};

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
