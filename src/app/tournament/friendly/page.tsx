import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../services/taxonomyService';
import { FriendlyTournamentView } from '../../../components/tournament/FriendlyTournamentView';
import { JsonLd } from '../../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Friendly Head-to-Head Arena — Casual 1v1 Sparring with Room Peers',
  description: 'Duel against creators and collaborators that are part of your style rooms. Free entry, 1-on-1 prompt synthesis clashes, and live room cheering.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/tournament/friendly'),
  },
  openGraph: {
    title: 'Friendly Head-to-Head Arena | DreamBees',
    description: 'Casual 1v1 prompt synthesis duels with users that are part of your style rooms with free entry and live reactions.',
    url: TaxonomyService.getCanonicalUrl('/tournament/friendly'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'DreamBees Friendly Head-to-Head Tournament Arena',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Friendly Head-to-Head Arena | DreamBees',
    description: 'Casual 1v1 prompt synthesis duels with users that are part of your style rooms.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  }
};

export default function FriendlyTournamentPage() {
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd(undefined, 'friendly');
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Friendly Head-to-Head', path: '/tournament/friendly' },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <FriendlyTournamentView />
    </>
  );
}
