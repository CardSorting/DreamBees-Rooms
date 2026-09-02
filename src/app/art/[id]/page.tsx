import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ROOMS } from '../../../data/roomsData';
import { INITIAL_ART_CATALOG } from '../../../data/artAssets';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../services/taxonomyService';
import { ArtShowcaseView } from '../../../components/ArtShowcaseView';
import { JsonLd } from '../../../components/seo/JsonLd';

export function generateStaticParams() {
  const allArts = [
    ...ROOMS.flatMap(r => r.artworks || []),
    ...INITIAL_ART_CATALOG,
  ];
  const uniqueIds = Array.from(new Set(allArts.map(a => String(a.id))));
  return uniqueIds.map(id => ({ id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const resolved = TaxonomyService.resolveArtwork(id);

  if (!resolved) {
    return {
      title: 'Artwork Not Found',
      description: 'The requested AI latent artwork could not be found.',
    };
  }

  const { artwork } = resolved;
  const canonical = TaxonomyService.getCanonicalUrl(`/art/${artwork.id}`);
  const promptSnippet = artwork.prompt.length > 55 ? `${artwork.prompt.slice(0, 52)}...` : artwork.prompt;
  const authorName = artwork.author?.name || 'Creator';
  const imageUrl = artwork.image.startsWith('http') ? artwork.image : `${PRODUCTION_DOMAIN}${artwork.image}`;

  return {
    title: `"${promptSnippet}" by ${authorName} — AI Latent Artwork #${artwork.id}`,
    description: `Inspect prompt parameters, CFG scale, sampler, and high-fidelity 4K renders for artwork #${artwork.id}: "${artwork.prompt}".`,
    alternates: {
      canonical: canonical,
    },
    openGraph: {
      title: `Artwork #${artwork.id} — "${promptSnippet}"`,
      description: `Synthesized in DreamBees: "${artwork.prompt}".`,
      url: canonical,
      type: 'article',
      images: [
        {
          url: imageUrl,
          width: 1024,
          height: 1024,
          alt: artwork.prompt,
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `Artwork #${artwork.id} — "${promptSnippet}"`,
      description: `Synthesized in DreamBees: "${artwork.prompt}".`,
      images: [imageUrl],
    },
  };
}

export default async function ArtPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const resolved = TaxonomyService.resolveArtwork(id);

  if (!resolved) {
    notFound();
  }

  const { artwork, room } = resolved;
  const artworkJsonLd = TaxonomyService.getArtworkJsonLd(artwork, room);
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Rooms', path: '/rooms/mainstream' },
    { name: room.title, path: `/rooms/${encodeURIComponent(room.id)}` },
    { name: `Artwork #${artwork.id}`, path: `/art/${artwork.id}` },
  ]);

  return (
    <>
      <JsonLd data={artworkJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <ArtShowcaseView artwork={artwork} room={room} />
    </>
  );
}
