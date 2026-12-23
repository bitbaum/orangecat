import { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/config/site-origin';

const DISALLOW_PRIVATE = [
  '/api/',
  '/dashboard/',
  '/settings/',
  '/messages/',
  '/onboarding/',
  '/profile/setup/',
  '/admin/',
  '/manage',
];

/**
 * Search and social crawlers.
 *
 * `/api/og/` is explicitly allowed ahead of `/api/`: every share card on X,
 * WhatsApp, Telegram and Discord lives there, and crawlers like Twitterbot
 * obey `Disallow: /api/` strictly unless the longer `/api/og/` prefix is
 * permitted.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/api/og/'],
        disallow: DISALLOW_PRIVATE,
      },
      {
        userAgent: 'Twitterbot',
        allow: ['/', '/api/og/'],
        disallow: DISALLOW_PRIVATE,
      },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
