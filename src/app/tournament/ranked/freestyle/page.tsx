import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../services/taxonomyService';
import { RankedFreestyleView } from '../../../../components/tournament/RankedFreestyleView';
import { JsonLd } from '../../../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Freestyle Challenge Vault Selection — Ranked Tournament Arena',
  description: 'Select an artwork from your personal collection or room studio to submit into the 8-player ranked tournament challenge pool.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/tournament/ranked/freestyle'),
  },
  openGraph: {
    title: 'Freestyle Challenge Vault Selection | DreamBees Ranked Arena',
    description: 'Select an artwork from your personal collection to submit into the 8-player ranked tournament bracket.',
    url: TaxonomyService.getCanonicalUrl('/tournament/ranked/freestyle'),
    images: [`${PRODUCTION_DOMAIN}/tournament/opengraph-image`],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Freestyle Challenge Vault Selection | DreamBees Ranked Arena',
    description: 'Select an artwork from your personal collection to submit into the 8-player ranked tournament bracket.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  },
};

export default function RankedFreestylePage() {
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd('freestyle', 'ranked');
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Arena', path: '/tournament/ranked' },
    { name: 'Freestyle Challenge', path: '/tournament/ranked/freestyle' },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <RankedFreestyleView />
    </>
  );
}
