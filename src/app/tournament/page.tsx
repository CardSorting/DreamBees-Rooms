import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../services/taxonomyService';
import { TournamentHubView } from '../../components/tournament/TournamentHubView';
import { JsonLd } from '../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Tournament Arena Hub — Challenger Coliseum & Game Mode Selection',
  description: 'Welcome Challenger! Choose between Ranked Tournament Matches with paid credits or Friendly Head-to-Head duels with creators from your rooms.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/tournament'),
  },
  openGraph: {
    title: 'Tournament Arena Hub | DreamBees',
    description: 'Challenger coliseum: enter Ranked Tournament Matches (paid credits) or Friendly Head-to-Head sparring with room peers.',
    url: TaxonomyService.getCanonicalUrl('/tournament'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'DreamBees Esports Battle Royale Tournament Arena Hub',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tournament Arena Hub | DreamBees',
    description: 'Challenger coliseum: enter Ranked Tournament Matches (paid credits) or Friendly Head-to-Head sparring with room peers.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  }
};

export default function TournamentPage() {
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd();
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <TournamentHubView />
    </>
  );
}
