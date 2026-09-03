import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TaxonomyService } from '../../../../services/taxonomyService';
import { PredictionsView } from '../../../../components/predictions/PredictionsView';
import { ROOMS } from '../../../../data/roomsData';

interface PageProps {
  params: Promise<{
    roomId: string;
  }>;
}

export async function generateStaticParams() {
  return TaxonomyService.PREDICTION_ROOM_IDS.map((roomId) => ({
    roomId,
  }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { roomId } = await params;
  const room = ROOMS.find(r => r.id === roomId);
  const roomName = room ? room.title : roomId;
  const canonicalUrl = TaxonomyService.getCanonicalUrl(`/predictions/room/${roomId}`);

  return {
    title: `${roomName} — Arena Predictions Hub | DreamBees`,
    description: `Browse live and upcoming prompt battle clashes hosted in the ${roomName} arena. Predict match winners with quadratic crowd influence.`,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${roomName} — Arena Predictions Hub | DreamBees`,
      description: `Browse live and upcoming tournament clashes in ${roomName}.`,
      url: canonicalUrl,
      type: 'website',
      images: [
        {
          url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&h=630&q=80',
          width: 1200,
          height: 630,
          alt: `${roomName} Predictions`,
        },
      ],
    },
  };
}

export default async function PredictionRoomPage({ params }: PageProps) {
  const { roomId } = await params;

  if (!TaxonomyService.PREDICTION_ROOM_IDS.includes(roomId as any)) {
    notFound();
  }

  const room = ROOMS.find(r => r.id === roomId);
  const roomName = room ? room.title : roomId;
  const jsonLd = TaxonomyService.getBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Predictions', path: '/predictions' },
    { name: roomName, path: `/predictions/room/${roomId}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <PredictionsView initialRoomId={roomId} />
    </>
  );
}
