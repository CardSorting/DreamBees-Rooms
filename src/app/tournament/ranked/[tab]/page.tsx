import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../services/taxonomyService';
import { RankedTournamentView } from '../../../../components/tournament/RankedTournamentView';
import { JsonLd } from '../../../../components/seo/JsonLd';

export function generateStaticParams() {
  return TaxonomyService.getAllTournamentTabs().map(tab => ({ tab }));
}

const TOURNAMENT_TAB_LABELS: Record<string, string> = {
  clash: 'Live Duel Clash',
  bracket: 'Elimination Bracket & Seeds',
  standings: 'Tournament Match Standings',
  leaderboard: 'Global ELO Ladder & Divisional Standings',
  career: 'Challenger Ranked Career & Match History VODs',
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tab: string }>;
}): Promise<Metadata> {
  const { tab } = await params;
  const cleanTab = (tab || 'clash').toLowerCase();
  const title = TOURNAMENT_TAB_LABELS[cleanTab] || 'Ranked Esports Battle Royale';
  const canonical = TaxonomyService.getCanonicalUrl(`/tournament/ranked/${cleanTab}`);

  return {
    title: `${title} — Ranked Tournament Arena`,
    description: `Real-time ${title.toLowerCase()} for the DreamBees single elimination ranked tournament with paid credits.`,
    alternates: {
      canonical: canonical,
    },
    openGraph: {
      title: `${title} | DreamBees Ranked Arena`,
      description: `Real-time ${title.toLowerCase()} in DreamBees ranked tournament arena.`,
      url: canonical,
      images: [`${PRODUCTION_DOMAIN}/tournament/opengraph-image`],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | DreamBees Ranked Arena`,
      description: `Real-time ${title.toLowerCase()} in DreamBees ranked tournament arena.`,
      images: [`${PRODUCTION_DOMAIN}/tournament/twitter-image`],
    },
  };
}

export default async function RankedTournamentTabRoute({
  params,
}: {
  params: Promise<{ tab: string }>;
}) {
  const { tab } = await params;
  const cleanTab = (tab || 'clash').toLowerCase();
  const title = TOURNAMENT_TAB_LABELS[cleanTab] || cleanTab.toUpperCase();
  const tournamentJsonLd = TaxonomyService.getTournamentJsonLd(cleanTab, 'ranked');
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Arena', path: '/tournament/ranked' },
    { name: title, path: `/tournament/ranked/${cleanTab}` },
  ]);

  return (
    <>
      <JsonLd data={tournamentJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <RankedTournamentView initialTab={cleanTab} />
    </>
  );
}
