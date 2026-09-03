import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../../../services/taxonomyService';
import { ROOMS } from '../../../../../../data/roomsData';
import { SportsbookView } from '../../../../../../components/sportsbook/SportsbookView';
import { JsonLd } from '../../../../../../components/seo/JsonLd';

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
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];
  const canonical = TaxonomyService.getCanonicalUrl(`/sportsbook/room/${encodeURIComponent(roomId)}/match/${encodeURIComponent(matchId)}`);

  return {
    title: `${matchTitle} (${room.title}) — Sportsbook Arena | DreamBees`,
    description: `Watch and bet live on ${matchTitle} hosted in the ${room.title} style room arena.`,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${matchTitle} in ${room.title} | DreamBees`,
      description: `Watch and bet live on ${matchTitle} hosted in the ${room.title} style room arena.`,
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
  };
}

export default async function SportsbookRoomMatchPage({
  params,
}: {
  params: Promise<{ roomId: string; matchId: string }>;
}) {
  const { roomId, matchId } = await params;
  const matchTitle = TaxonomyService.SPORTSBOOK_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];

  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Sportsbook', path: '/sportsbook' },
    { name: room.title, path: `/sportsbook/room/${roomId}` },
    { name: matchTitle, path: `/sportsbook/room/${roomId}/match/${matchId}` },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <SportsbookView initialMatchId={matchId} initialRoomId={roomId} />
    </>
  );
}
