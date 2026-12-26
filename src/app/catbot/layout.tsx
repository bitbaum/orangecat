import type { Metadata } from 'next';
import { OWN_APPS, ownAppMetadata } from '@/config/own-apps';

const app = OWN_APPS.catbot;

export const metadata: Metadata = {
  title: app.name,
  description: app.description,
  // Catbot is its own app (config/own-apps.ts): it installs as Catbot.
  ...ownAppMetadata('catbot'),
};

export default function CatbotLayout({ children }: { children: React.ReactNode }) {
  return children;
}
