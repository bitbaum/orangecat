import type { Metadata } from 'next';
import { ownAppMetadata } from '@/config/own-apps';

// Calendar and To-do are one separate app (config/own-apps.ts): it installs
// as Calendar, beside OrangeCat on a home screen.
export const metadata: Metadata = {
  title: { default: 'Calendar', template: '%s | OrangeCat' },
  ...ownAppMetadata('calendar'),
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
