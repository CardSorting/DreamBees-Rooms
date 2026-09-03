import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../../services/taxonomyService';
import { RankedTournamentView } from '../../../../../components/tournament/RankedTournamentView';
import { JsonLd } from '../../../../../components/seo/JsonLd';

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
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Battle Royale Clash #${matchId.toUpperCase()}`;
  const canonical = TaxonomyService.getCanonicalUrl(`/tournament/ranked/match/${encodeURIComponent(matchId.toLowerCase())}`);

  return {
    title: `${matchTitle} — Live Battle Royale Clash | DreamBees`,
    description: `Watch live battle royale clash ${matchTitle} with high-frequency prompt battle combat and audience quadratic voting.`,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${matchTitle} | DreamBees Tournament Arena`,
      description: `Watch live battle royale clash ${matchTitle} in the DreamBees tournament arena.`,
      url: canonical,
      images: [`${PRODUCTION_DOMAIN}/tournament/opengraph-image`],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${matchTitle} | DreamBees Tournament Arena`,
      description: `Watch live battle royale clash ${matchTitle} in the DreamBees tournament arena.`,
      images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
    },
  };
}

export default async function TournamentRankedMatchRoute({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;

  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Arena', path: '/tournament/ranked' },
    { name: matchTitle, path: `/tournament/ranked/match/${matchId}` },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <RankedTournamentView initialMatchId={matchId} initialTab="clash" />
    </>
  );
}
