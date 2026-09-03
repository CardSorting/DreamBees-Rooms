import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../services/taxonomyService';
import { ROOMS } from '../../../../data/roomsData';
import { SportsbookView } from '../../../../components/sportsbook/SportsbookView';
import { JsonLd } from '../../../../components/seo/JsonLd';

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
  const canonical = TaxonomyService.getCanonicalUrl(`/sportsbook/room/${encodeURIComponent(roomId.toLowerCase())}`);

  return {
    title: `${room.title} Matches — Live Esports Sportsbook | DreamBees`,
    description: `Browse and bet on tournament clashes hosted inside the ${room.title} style universe.`,
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${room.title} Sportsbook Arena | DreamBees`,
      description: `Browse and bet on tournament clashes hosted inside the ${room.title} style universe.`,
      url: canonical,
      images: [
        {
          url: `${PRODUCTION_DOMAIN}/tournament/opengraph-image`,
          width: 1200,
          height: 630,
          alt: room.title,
        }
      ],
    },
  };
}

export default async function SportsbookRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const room = ROOMS.find(r => r.id === roomId) || ROOMS[0];

  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Sportsbook', path: '/sportsbook' },
    { name: room.title, path: `/sportsbook/room/${roomId}` },
  ]);

  return (
    <>
      <JsonLd data={breadcrumbsJsonLd} />
      <SportsbookView initialRoomId={roomId} />
    </>
  );
}
