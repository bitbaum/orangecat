import type { Metadata } from 'next';
import { ownAppMetadata } from '@/config/own-apps';

export const metadata: Metadata = {
  title: { default: 'To-do', template: '%s | OrangeCat' },
  // To-do is part of the Calendar app (config/own-apps.ts).
  ...ownAppMetadata('calendar'),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
