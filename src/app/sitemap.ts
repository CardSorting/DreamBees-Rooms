import type { MetadataRoute } from 'next';
import { ROOMS } from '../data/roomsData';
import { INITIAL_ART_CATALOG } from '../data/artAssets';
import { TaxonomyService, PRODUCTION_DOMAIN } from '../services/taxonomyService';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  // 1. Core Static Routes
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${PRODUCTION_DOMAIN}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${PRODUCTION_DOMAIN}/stream`,
      lastModified: now,
      changeFrequency: 'always',
      priority: 0.9,
    },
    {
      url: `${PRODUCTION_DOMAIN}/tournament`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${PRODUCTION_DOMAIN}/tournament/ranked`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${PRODUCTION_DOMAIN}/tournament/friendly`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
    {
      url: `${PRODUCTION_DOMAIN}/derivatives`,
      lastModified: now,
      changeFrequency: 'always',
      priority: 0.9,
    },
    {
      url: `${PRODUCTION_DOMAIN}/watchlist`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${PRODUCTION_DOMAIN}/wallet`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${PRODUCTION_DOMAIN}/profile`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.8,
    },
  ];

  // 2. Tournament Subtabs
  const tournamentSubRoutes: MetadataRoute.Sitemap = TaxonomyService.getAllTournamentTabs().map(tab => ({
    url: `${PRODUCTION_DOMAIN}/tournament/${tab}`,
    lastModified: now,
    changeFrequency: 'hourly',
    priority: 0.85,
  }));

  // 3. Dynamic Room Slugs with Google Image Sitemap tags
  const roomRoutes: MetadataRoute.Sitemap = ROOMS.map(r => {
    const artImages = (r.artworks || []).map(a => 
      a.image.startsWith('http') ? a.image : `${PRODUCTION_DOMAIN}${a.image}`
    );

    return {
      url: `${PRODUCTION_DOMAIN}/rooms/${encodeURIComponent(r.id)}`,
      lastModified: now,
      changeFrequency: 'always',
      priority: r.id === 'mainstream' ? 1.0 : (r.isPrivate ? 0.3 : 0.8),
      images: artImages.slice(0, 5),
    };
  });

  // 4. Dedicated Artwork Showcase Permalinks (/art/[id])
  const combinedArtworks = [
    ...ROOMS.flatMap(r => r.artworks || []),
    ...INITIAL_ART_CATALOG,
  ];
  const seenArtIds = new Set<string>();
  const artRoutes: MetadataRoute.Sitemap = [];
  for (const art of combinedArtworks) {
    const idStr = String(art.id);
    if (!seenArtIds.has(idStr)) {
      seenArtIds.add(idStr);
      const artDate = art.timestamp ? new Date(art.timestamp) : now;
      const validDate = isNaN(artDate.getTime()) ? now : artDate;
      artRoutes.push({
        url: `${PRODUCTION_DOMAIN}/art/${art.id}`,
        lastModified: validDate,
        changeFrequency: 'monthly',
        priority: 0.75,
        images: [art.image.startsWith('http') ? art.image : `${PRODUCTION_DOMAIN}${art.image}`],
      });
    }
  }

  // 5. Token Derivatives Slugs
  const tokenRoutes: MetadataRoute.Sitemap = TaxonomyService.getAllTokenTickers().map(ticker => ({
    url: `${PRODUCTION_DOMAIN}/derivatives/${ticker}`,
    lastModified: now,
    changeFrequency: 'always',
    priority: 0.85,
  }));

  // 6. Creator Profiles & Subtabs
  const creators = TaxonomyService.getAllCreatorHandles();
  const creatorRoutes: MetadataRoute.Sitemap = creators.map(handle => ({
    url: `${PRODUCTION_DOMAIN}/u/${handle}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.75,
  }));

  const creatorSubRoutes: MetadataRoute.Sitemap = creators.flatMap(handle => 
    TaxonomyService.getAllProfileTabs().map(tab => ({
      url: `${PRODUCTION_DOMAIN}/u/${handle}/${tab}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.7,
    }))
  );

  return [
    ...staticRoutes,
    ...tournamentSubRoutes,
    ...roomRoutes,
    ...artRoutes,
    ...tokenRoutes,
    ...creatorRoutes,
    ...creatorSubRoutes,
  ];
}
