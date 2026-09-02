import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../services/taxonomyService';
import { ProfileView } from '../../../components/ProfileView';
import { JsonLd } from '../../../components/seo/JsonLd';

export function generateStaticParams() {
  return TaxonomyService.getAllCreatorHandles().map(handle => ({ handle }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const clean = decodeURIComponent(handle || 'LeadDesigner').replace(/^@/, '');
  const author = TaxonomyService.resolveCreator(clean);
  const canonical = TaxonomyService.getCanonicalUrl(`/u/${clean}`);
  const imageUrl = `${PRODUCTION_DOMAIN}/u/${clean}/opengraph-image`;

  return {
    title: `@${clean} (${author.name}) — Creator Portfolio & Trophy Case`,
    description: `View synthesized latent artworks, token holdings, reputation rankings, and prestige trophies for ${author.name} (@${clean}).`,
    alternates: {
      canonical: canonical,
    },
    openGraph: {
      title: `@${clean} (${author.name}) Profile | DreamBees`,
      description: `View synthesized latent artworks, token holdings, and prestige trophies for ${author.name}.`,
      url: canonical,
      type: 'profile',
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: `${author.name} Portfolio`,
        }
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `@${clean} (${author.name}) Profile`,
      description: `View synthesized latent artworks for ${author.name}.`,
      images: [`${PRODUCTION_DOMAIN}/u/${clean}/twitter-image`],
    },
  };
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const clean = decodeURIComponent(handle || 'LeadDesigner').replace(/^@/, '');
  const author = TaxonomyService.resolveCreator(clean);
  const profileJsonLd = TaxonomyService.getProfileJsonLd(author);
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: `${author.name} (@${clean})`, path: `/u/${clean}` },
  ]);

  return (
    <>
      <JsonLd data={profileJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <ProfileView handle={handle} />
    </>
  );
}
