import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../services/taxonomyService';
import { RankedTournamentView } from '../../../components/tournament/RankedTournamentView';
import { JsonLd } from '../../../components/seo/JsonLd';
import { BattlePools } from '@/components/tournament/BattlePools';

export const metadata: Metadata = {
  title: 'Ranked Battle Royale Tournament — Single Elimination (Paid Credits)',
  description: 'Enter the official 8-player single elimination Ranked Tournament match with paid credits, rapid combo multiplier voting, real-time APM gauge, and live multi-caster studio.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/tournament/ranked'),
  },
  openGraph: {
    title: 'Ranked Battle Royale Arena | DreamBees',
    description: 'High-velocity 8-player single elimination AI latent generation tournament with paid credits and REP prize pool.',
    url: TaxonomyService.getCanonicalUrl('/tournament/ranked'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'DreamBees Ranked Battle Royale Tournament Arena',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ranked Battle Royale Arena | DreamBees',
    description: 'High-velocity 8-player single elimination AI latent generation tournament with paid credits.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  }
};

export default function RankedTournamentPage() {
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd('clash', 'ranked');
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Match', path: '/tournament/ranked' },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <BattlePools />
      <RankedTournamentView initialTab="clash" />
    </>
  );
}
