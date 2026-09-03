import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../../../../services/taxonomyService';
import { ROOMS } from '../../../../../../../data/roomsData';
import { RankedTournamentView } from '../../../../../../../components/tournament/RankedTournamentView';
import { JsonLd } from '../../../../../../../components/seo/JsonLd';

export function generateStaticParams() {
  const matchRoomPairs: Array<{ roomId: string; matchId: string }> = [
    { roomId: 'silo-you', matchId: 'qf-1' },
    { roomId: 'silo-elena', matchId: 'qf-2' },
    { roomId: 'silo-ren', matchId: 'qf-3' },
    { roomId: 'silo-kai', matchId: 'qf-4' },
    { roomId: 'silo-elena', matchId: 'sf-1' },
    { roomId: 'silo-ren', matchId: 'sf-2' },
    { roomId: 'mainstream', matchId: 'gf-1' },
  ];
  return matchRoomPairs;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ roomId: string; matchId: string }>;
}): Promise<Metadata> {
  const { roomId, matchId } = await params;
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Battle Royale #${matchId.toUpperCase()}`;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];
  const canonical = TaxonomyService.getCanonicalUrl(`/tournament/ranked/room/${encodeURIComponent(roomId)}/match/${encodeURIComponent(matchId)}`);

  return {
    title: `${matchTitle} (${room.title}) — Battle Royale Arena | DreamBees`,
    description: `Watch live ranked tournament battle ${matchTitle} hosted in the ${room.title} style room arena.`,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${matchTitle} in ${room.title} | DreamBees`,
      description: `Watch live ranked tournament battle ${matchTitle} in the ${room.title} style room arena.`,
      url: canonical,
      images: [`${PRODUCTION_DOMAIN}/tournament/opengraph-image`],
    },
  };
}

export default async function TournamentRankedRoomMatchRoute({
  params,
}: {
  params: Promise<{ roomId: string; matchId: string }>;
}) {
  const { roomId, matchId } = await params;
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];

  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Arena', path: '/tournament/ranked' },
    { name: room.title, path: `/tournament/ranked/room/${roomId}` },
    { name: matchTitle, path: `/tournament/ranked/room/${roomId}/match/${matchId}` },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <RankedTournamentView initialMatchId={matchId} initialRoomId={roomId} initialTab="clash" />
    </>
  );
}
