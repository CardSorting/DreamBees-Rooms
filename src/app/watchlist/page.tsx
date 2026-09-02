import type { Metadata } from 'next';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../../services/taxonomyService';
import { WatchlistView } from '../../components/WatchlistView';
import { JsonLd } from '../../components/seo/JsonLd';

export const metadata: Metadata = {
  title: 'Watchlist & Bookmarks — Starred Coins & Saved Latent Art',
  description: 'Real-time live monitoring of your starred tokens, winning coins, and saved latent artworks in DreamBees.',
  alternates: {
    canonical: TaxonomyService.getCanonicalUrl('/watchlist'),
  },
  openGraph: {
    title: 'Watchlist & Bookmarks | DreamBees',
    description: 'Real-time live monitoring of your starred tokens, winning coins, and saved latent artworks.',
    url: TaxonomyService.getCanonicalUrl('/watchlist'),
    images: [
      {
        url: `${PRODUCTION_DOMAIN}/watchlist/opengraph-image`,
        width: 1200,
        height: 630,
        alt: 'Watchlist and Bookmarks',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Watchlist & Bookmarks | DreamBees',
    description: 'Real-time live monitoring of your starred tokens, winning coins, and saved latent artworks.',
    images: [`${PRODUCTION_DOMAIN}/watchlist/twitter-image`],
  },
};

export default function WatchlistPage() {
  const watchlistJsonLd = TaxonomyService.getWatchlistJsonLd();
  const breadcrumbsJsonLd = TaxonomyService.getBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Watchlist & Bookmarks', path: '/watchlist' },
  ]);

  return (
    <>
      <JsonLd data={watchlistJsonLd} />
      <JsonLd data={breadcrumbsJsonLd} />
      <WatchlistView />
    </>
  );
}
