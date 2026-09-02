import type { MetadataRoute } from 'next';
import { PRODUCTION_DOMAIN } from '../services/taxonomyService';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/rooms/silo-you', // Private solo creator studio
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
