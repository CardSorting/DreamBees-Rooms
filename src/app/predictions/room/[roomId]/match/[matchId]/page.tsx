import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TaxonomyService } from '../../../../../../services/taxonomyService';
import { PredictionsView } from '../../../../../../components/predictions/PredictionsView';
import { ROOMS } from '../../../../../../data/roomsData';

interface PageProps {
  params: Promise<{
    roomId: string;
    matchId: string;
  }>;
}

export async function generateStaticParams() {
  const matchRoomPairs = [
    { roomId: 'silo-you', matchId: 'qf-1' },
    { roomId: 'silo-elena', matchId: 'qf-2' },
    { roomId: 'silo-ren', matchId: 'qf-3' },
    { roomId: 'silo-kai', matchId: 'qf-4' },
    { roomId: 'mainstream', matchId: 'sf-1' },
    { roomId: 'silo-mira', matchId: 'sf-2' },
    { roomId: 'mainstream', matchId: 'gf-1' },
  ];
  return matchRoomPairs;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { roomId, matchId } = await params;
  const matchName = TaxonomyService.PREDICTION_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;
  const room = ROOMS.find(r => r.id === roomId);
  const roomTitle = room ? room.title : roomId;
  const canonicalUrl = TaxonomyService.getCanonicalUrl(`/predictions/room/${roomId}/match/${matchId}`);

  return {
    title: `${matchName} in ${roomTitle} — Live Predictions | DreamBees`,
    description: `Predict the outcome of ${matchName} live in ${roomTitle}. Real-time parimutuel pool and anti-whale quadratic crowd voting.`,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${matchName} (${roomTitle}) | DreamBees Predictions`,
      description: `Live prompt battle prediction pool for ${matchName} in ${roomTitle}.`,
      url: canonicalUrl,
      type: 'website',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&h=630&q=80',
          width: 1200,
          height: 630,
          alt: `${matchName} Predictions`,
        },
      ],
    },
  };
}

export default async function PredictionRoomMatchPage({ params }: PageProps) {
  const { roomId, matchId } = await params;

  if (
    !TaxonomyService.PREDICTION_ROOM_IDS.includes(roomId as any) ||
    !TaxonomyService.PREDICTION_MATCH_IDS.includes(matchId as any)
  ) {
    notFound();
  }

  const room = ROOMS.find(r => r.id === roomId);
  const roomTitle = room ? room.title : roomId;
  const matchName = TaxonomyService.PREDICTION_MATCH_NAMES[matchId] || `Match #${matchId.toUpperCase()}`;

  const jsonLd = TaxonomyService.getBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Predictions', path: '/predictions' },
    { name: roomTitle, path: `/predictions/room/${roomId}` },
    { name: matchName, path: `/predictions/room/${roomId}/match/${matchId}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PredictionsView initialMatchId={matchId} initialRoomId={roomId} />
    </>
  );
}
