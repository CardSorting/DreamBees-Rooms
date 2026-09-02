import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../services/taxonomyService';
import { RankedThemeView } from '../../../../components/tournament/RankedThemeView';
import { JsonLd } from '../../../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Season 1 Themed Challenge Synthesis — Ranked Tournament Arena',
  description: 'Synthesize a custom generative artwork on the official Season 1 theme (Biomorphic Cybernetic Flora) to submit into the 8-player ranked tournament challenge pool.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/tournament/ranked/theme'),
  },
  openGraph: {
    title: 'Season 1 Themed Challenge Synthesis | DreamBees Ranked Arena',
    description: 'Synthesize a custom generative artwork on the official Season 1 theme to submit into the 8-player ranked tournament bracket.',
    url: TaxonomyService.getCanonicalUrl('/tournament/ranked/theme'),
    images: [`${PRODUCTION_DOMAIN}/tournament/opengraph-image`],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Season 1 Themed Challenge Synthesis | DreamBees Ranked Arena',
    description: 'Synthesize a custom generative artwork on the official Season 1 theme to submit into the 8-player ranked tournament bracket.',
    images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
  },
};

export default function RankedThemePage() {
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd('theme', 'ranked');
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Arena', path: '/tournament/ranked' },
    { name: 'Themed Challenge', path: '/tournament/ranked/theme' },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <RankedThemeView />
    </>
  );
}
