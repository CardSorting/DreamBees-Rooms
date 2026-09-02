import type { Metadata } from 'next';
import { ROOMS } from '../../../data/roomsData';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../services/taxonomyService';
import { RoomView } from '../../../components/RoomView';
import { JsonLd } from '../../../components/seo/JsonLd';

export function generateStaticParams() {
  return ROOMS.map(room => ({
    slug: room.id,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const room = TaxonomyService.resolveRoom(slug);
  const canonical = TaxonomyService.getCanonicalUrl(`/rooms/${encodeURIComponent(room.id)}`);
  const firstArt = room.artworks?.[0]?.image || '/assets/biomorphic_orchid_1788289722363.jpg';
  const imageUrl = firstArt.startsWith('http') ? firstArt : `${PRODUCTION_DOMAIN}${firstArt}`;

  return {
    title: `${room.title} — Collaborative Latent Style Room`,
    description: room.topic || `Explore ${room.title} on DreamBees collaborative style substrate.`,
    alternates: {
      canonical: canonical,
    },
    robots: {
      index: !room.isPrivate,
      follow: !room.isPrivate,
      googleBot: {
        index: !room.isPrivate,
        follow: !room.isPrivate,
      },
    },
    openGraph: {
      title: `${room.title} — DreamBees Collaborative Rooms`,
      description: room.topic || `Explore ${room.title} on DreamBees collaborative style substrate.`,
      url: canonical,
      type: 'website',
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: room.title,
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${room.title} — Collaborative Latent Style Room`,
      description: room.topic || `Explore ${room.title} on DreamBees collaborative style substrate.`,
      images: [imageUrl],
    },
  };
}

export default async function RoomPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const room = TaxonomyService.resolveRoom(slug);
  const roomJsonLd = TaxonomyService.getRoomJsonLd(room);
  const breadcrumbs = room.id === 'mainstream'
    ? [
        { name: 'Home', path: '/' },
        { name: room.title, path: '/rooms/mainstream' },
      ]
    : [
        { name: 'Home', path: '/' },
        { name: 'Global Stream', path: '/rooms/mainstream' },
        { name: room.title, path: `/rooms/${encodeURIComponent(room.id)}` },
      ];
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd(breadcrumbs);

  const broadcastJsonLd = !room.isPrivate ? TaxonomyService.getLiveBroadcastJsonLd(room) : null;

  return (
    <>
      <JsonLd data={roomJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      {broadcastJsonLd && <JsonLd data={broadcastJsonLd} />}
      <RoomView slug={slug} />
    </>
  );
}
