import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../services/taxonomyService';
import { TournamentView } from '../../components/TournamentView';
import { JsonLd } from '../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Esports Battle Royale Tournament Arena — Single Elimination',
  description: 'High-velocity single elimination AI latent generation clashes, rapid voting combos, real-time APM gauge, and live multi-caster studio.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/tournament'),
  },
  openGraph: {
    title: 'Esports Battle Royale Arena | DreamBees',
    description: 'High-velocity single elimination AI latent generation clashes, rapid voting combos, and live multi-caster commentary.',
    url: TaxonomyService.getCanonicalUrl('/tournament'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'DreamBees Esports Battle Royale Tournament Arena',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Esports Battle Royale Arena',
    description: 'High-velocity single elimination AI latent generation clashes.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  }
};

export default function TournamentPage() {
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd();
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Arena', path: '/tournament' },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <TournamentView />
    </>
  );
}
