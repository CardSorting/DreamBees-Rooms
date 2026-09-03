import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../services/taxonomyService';
import { SportsbookView } from '../../../../components/sportsbook/SportsbookView';
import { JsonLd } from '../../../../components/seo/JsonLd';

export function generateStaticParams() {
  return TaxonomyService.SPORTSBOOK_MATCH_IDS.map(matchId => ({
    matchId,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ matchId: string }>;
}): Promise<Metadata> {
  const { matchId } = await params;
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Live Esports Match #${matchId.toUpperCase()}`;
  const canonical = TaxonomyService.getCanonicalUrl(`/sportsbook/match/${encodeURIComponent(matchId.toLowerCase())}`);

  return {
    title: `${matchTitle} — Live Sportsbook & Match Wagering | DreamBees`,
    description: `Place live parimutuel wagers and cast quadratic-weighted votes on ${matchTitle} in the DreamBees tournament arena.`,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${matchTitle} | DreamBees Live Sportsbook`,
      description: `Live clash betting with quadratic vote impact and parimutuel odds.`,
      url: canonical,
      images: [
        {
          url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
          width: 1200,
          height: 630,
          alt: matchTitle,
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${matchTitle} | DreamBees Live Sportsbook`,
      description: `Live clash betting with quadratic vote impact and parimutuel odds.`,
      images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
    },
  };
}

export default async function SportsbookMatchPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;

  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Sportsbook', path: '/sportsbook' },
    { name: matchTitle, path: `/sportsbook/match/${matchId}` },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <SportsbookView initialMatchId={matchId} />
    </>
  );
}
