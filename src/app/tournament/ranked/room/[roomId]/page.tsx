import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../../services/taxonomyService';
import { ROOMS } from '../../../../../data/roomsData';
import { RankedTournamentView } from '../../../../../components/tournament/RankedTournamentView';
import { JsonLd } from '../../../../../components/seo/JsonLd';

export function generateStaticParams() {
  return TaxonomyService.SPORTSBOOK_ROOM_IDS.map(roomId => ({
    roomId,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ roomId: string }>;
}): Promise<Metadata> {
  const { roomId } = await params;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];
  const canonical = TaxonomyService.getCanonicalUrl(`/tournament/ranked/room/${encodeURIComponent(roomId.toLowerCase())}`);

  return {
    title: `${room.title} Arena — Ranked Battle Royale | DreamBees`,
    description: `Watch live ranked tournament clashes hosted in the ${room.title} style room universe.`,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${room.title} Tournament Arena | DreamBees`,
      description: `Watch live ranked tournament clashes hosted in the ${room.title} style room universe.`,
      url: canonical,
      images: [`${PRODUCTION_DOMAIN}/tournament/opengraph-image`],
    },
  };
}

export default async function TournamentRankedRoomRoute({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];

  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Tournament Hub', path: '/tournament' },
    { name: 'Ranked Arena', path: '/tournament/ranked' },
    { name: room.title, path: `/tournament/ranked/room/${roomId}` },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <RankedTournamentView initialRoomId={roomId} initialTab="clash" />
    </>
  );
}
