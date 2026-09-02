import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../../../services/taxonomyService';
import { ProfileView } from '../../../../components/ProfileView';
import { JsonLd } from '../../../../components/seo/JsonLd';

export function generateStaticParams() {
  const creators = TaxonomyService.getAllCreatorHandles();
  const tabs = TaxonomyService.getAllProfileTabs();
  const params: { handle: string; tab: string }[] = [];

  for (const handle of creators) {
    for (const tab of tabs) {
      params.push({ handle, tab });
    }
  }

  return params;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string; tab: string }>;
}): Promise<Metadata> {
  const { handle, tab } = await params;
  const cleanHandle = decodeURIComponent(handle || 'LeadDesigner').replace(/^@/, '');
  const cleanTab = (tab || 'artworks').toLowerCase();
  const author = TaxonomyService.resolveCreator(cleanHandle);
  const canonical = TaxonomyService.getCanonicalUrl(`/u/${cleanHandle}/${cleanTab}`);
  const tabTitle = TaxonomyService.PROFILE_TAB_LABELS[cleanTab] || 'Portfolio';

  return {
    title: `@${cleanHandle} — ${tabTitle}`,
    description: `Inspect ${tabTitle.toLowerCase()} created by ${author.name} (@${cleanHandle}) on DreamBees.`,
    alternates: {
      canonical: canonical,
    },
    openGraph: {
      title: `@${cleanHandle} — ${tabTitle} | DreamBees`,
      description: `Inspect ${tabTitle.toLowerCase()} by ${author.name}.`,
      url: canonical,
      images: [`${PRODUCTION_DOMAIN}/u/${cleanHandle}/opengraph-image`],
    },
    twitter: {
      card: 'summary_large_image',
      title: `@${cleanHandle} — ${tabTitle}`,
      description: `Inspect ${tabTitle.toLowerCase()} by ${author.name}.`,
      images: [`${PRODUCTION_DOMAIN}/u/${cleanHandle}/twitter-image`],
    },
  };
}

export default async function UserProfileTabRoute({
  params,
}: {
  params: Promise<{ handle: string; tab: string }>;
}) {
  const { handle, tab } = await params;
  const cleanHandle = decodeURIComponent(handle || 'LeadDesigner').replace(/^@/, '');
  const cleanTab = (tab || 'artworks').toLowerCase();
  const author = TaxonomyService.resolveCreator(cleanHandle);
  const tabTitle = TaxonomyService.PROFILE_TAB_LABELS[cleanTab] || cleanTab.toUpperCase();

  const profileJsonLd = TaxonomyService.getProfileJsonLd(author, cleanTab);
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: `${author.name} (@${cleanHandle})`, path: `/u/${cleanHandle}` },
    { name: tabTitle, path: `/u/${cleanHandle}/${cleanTab}` },
  ]);

  return (
    <>
      <JsonLd data={profileJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <ProfileView handle={handle} />
    </>
  );
}
