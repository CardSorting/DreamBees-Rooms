import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../services/taxonomyService';
import { SportsbookView } from '../../components/sportsbook/SportsbookView';
import { JsonLd } from '../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Live Esports Sportsbook & Current Match Wagering — DreamBees',
  description: 'Place live parimutuel wagers on current tournament clashes with quadratic vote weighting and anti-whale fair play safeguards.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/sportsbook'),
  },
  openGraph: {
    title: 'Live Esports Sportsbook & Current Match Wagering | DreamBees',
    description: 'Place live parimutuel wagers on current tournament clashes with quadratic vote weighting and anti-whale fair play safeguards.',
    url: TaxonomyService.getCanonicalUrl('/sportsbook'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'Live Esports Sportsbook & Current Match Wagering',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Live Esports Sportsbook & Current Match Wagering | DreamBees',
    description: 'Place live parimutuel wagers on current tournament clashes with quadratic vote weighting and anti-whale fair play safeguards.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  },
};

export default function SportsbookPage() {
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Sports Betting', path: '/sportsbook' },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <SportsbookView />
    </>
  );
}
