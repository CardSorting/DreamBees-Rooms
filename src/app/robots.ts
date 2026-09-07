import type { MetadataRoute } from 'next';
import { PRODUCTION_DOMAIN } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/profile', '/wallet', '/watchlist', '/u/me',
        ],
      },
      {
        userAgent: 'Googlebot-Image',
        allow: [
          '/',
          '/assets/',
          '/art/',
        ],
      }
    ],
    sitemap: `${PRODUCTION_DOMAIN}/sitemap.xml`,
  };
}
