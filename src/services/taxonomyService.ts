/**
 * DreamBees Rooms - Industrialized Taxonomy & SEO Authority Service
 * Encapsulates entity resolution, canonical handle routing, Schema.org JSON-LD generation,
 * and search engine crawler directives.
 */

import { ROOMS } from '../data/roomsData';
import { INITIAL_ART_CATALOG } from '../data/artAssets';
import { Room, Artwork, Author } from '../types/index';
import { normalizeTicker, formatDisplayTicker } from '../lib/routes';

export const PRODUCTION_DOMAIN = 'https://dreambeesai.com';

export interface TaxonomyEntityMetadata {
  title: string;
  description: string;
  canonical: string;
  ogImage?: string;
  robots?: {
    index: boolean;
    follow: boolean;
    maxImagePreview?: 'large' | 'standard' | 'none';
  };
}

/**
 * Universal Schema.org Node Definition for JSON-LD Knowledge Graphs
 */
export interface SchemaNode {
  '@context'?: 'https://schema.org' | string;
  '@type': string | string[];
  '@id'?: string;
  [key: string]: any;
}

/**
 * Multi-Entity Knowledge Graph Schema
 */
export interface SchemaGraph {
  '@context': 'https://schema.org';
  '@graph': SchemaNode[];
}

export interface TokenMetadataRecord {
  name: string;
  ticker: string;
  symbol: string;
  handle: string;
  mc: string;
  price: string;
  change: string;
  description: string;
}

export class TaxonomyService {
  /** Canonical Static Route Parameter Registries */
  static readonly CREATOR_HANDLES = ['LeadDesigner', 'elena', 'kai', 'mira', 'ren'] as const;
  static readonly TOKEN_TICKERS = ['qcat', 'ai', 'orchid', 'press', 'qi', 'crystal', 'neo', 'cyber'] as const;
  static readonly TOURNAMENT_TABS = ['clash', 'bracket', 'standings', 'leaderboard', 'career'] as const;
  static readonly PROFILE_TABS = ['artworks', 'tokens', 'trophies', 'likes'] as const;
  static readonly PREDICTION_MATCH_IDS = ['qf-1', 'qf-2', 'qf-3', 'qf-4', 'sf-1', 'sf-2', 'gf-1'] as const;
  static readonly PREDICTION_ROOM_IDS = ['mainstream', 'silo-you', 'silo-elena', 'silo-kai', 'silo-mira', 'silo-ren'] as const;

  static readonly PREDICTION_MATCH_NAMES: Record<string, string> = {
    'qf-1': 'Quarter-Final #1: LeadDesigner vs Kai Takahashi',
    'qf-2': 'Quarter-Final #2: Elena Vance vs Mira Sol',
    'qf-3': 'Quarter-Final #3: Ren Kuroda vs Vesper Nyx',
    'qf-4': 'Quarter-Final #4: Chloe Chen vs Zane Vance',
    'sf-1': 'Semi-Final #1: Bracket Alpha Clash',
    'sf-2': 'Semi-Final #2: Bracket Beta Clash',
    'gf-1': 'Grand Championship Final: Pinnacle Trophy Clash',
  };

  // Backwards compatibility aliases
  static readonly SPORTSBOOK_MATCH_IDS = TaxonomyService.PREDICTION_MATCH_IDS;
  static readonly SPORTSBOOK_ROOM_IDS = TaxonomyService.PREDICTION_ROOM_IDS;
  static readonly SPORTSBOOK_MATCH_NAMES = TaxonomyService.PREDICTION_MATCH_NAMES;

  static readonly TOURNAMENT_TAB_LABELS: Record<string, string> = {
    clash: 'Live Duel Clash',
    bracket: 'Elimination Bracket & Seeds',
    standings: 'Tournament Match Standings',
    leaderboard: 'Global ELO Ladder & Divisional Standings',
    career: 'Challenger Ranked Career & Match History VODs',
  };

  static readonly PROFILE_TAB_LABELS: Record<string, string> = {
    artworks: 'Synthesized Artworks & Latent Prompts',
    tokens: 'Token Holdings & Portfolio Liquidity',
    trophies: 'Prestige Trophies & Mesh Reputation',
    likes: 'Favorited Community Creations',
  };

  static readonly TOKEN_REGISTRY: Record<string, { name: string; mc: string; price: string; change: string; description: string }> = {
    qcat: { name: 'Quantum Cat', mc: '$148.5K', price: '$0.000148', change: '+42.8%', description: 'Quantum mechanical feline latent prompts and superposed biomorphic forms.' },
    ai: { name: 'Latent Mind', mc: '$310.2K', price: '$0.000310', change: '+18.4%', description: 'Neural network weight visualizations and machine hallucination aesthetics.' },
    orchid: { name: 'Biomorphic Orchid', mc: '$89.4K', price: '$0.000089', change: '+9.1%', description: 'Hyper-detailed botanical synthography and iridescent petal geometries.' },
    press: { name: 'Cyber Press', mc: '$54.1K', price: '$0.000054', change: '+5.2%', description: 'Cyberpunk mechanical press prints and dystopian neo-tokyo typography.' },
    qi: { name: 'Ethereal Qi', mc: '$72.8K', price: '$0.000072', change: '+14.2%', description: 'Flow state generative energy currents and luminous mist particles.' },
    crystal: { name: 'Fractal Prism', mc: '$120.6K', price: '$0.000120', change: '+8.7%', description: 'Refractive crystal lattice structures and prismatic dispersion.' },
    neo: { name: 'Neo Genesis', mc: '$95.0K', price: '$0.000095', change: '+11.3%', description: 'Synthetic evolution and cybernetic biomechanical organoids.' },
    cyber: { name: 'Cybernetic Drift', mc: '$68.9K', price: '$0.000068', change: '+6.4%', description: 'High-speed fiber optic trails and neon velocity vector fields.' },
  };

  static readonly KNOWN_CREATORS: Record<string, Author> = {
    leaddesigner: { id: 'user', name: 'You', tag: 'LeadDesigner', role: 'Lead Designer & Studio Sovereign', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
    you: { id: 'user', name: 'You', tag: 'LeadDesigner', role: 'Lead Designer & Studio Sovereign', avatarColor: '#06b6d4', avatarEmoji: '🧑' },
    elena: { id: 'c1', name: 'Elena Vance', tag: 'elena', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡' },
    kai: { id: 'c2', name: 'Kai Takahashi', tag: 'kai', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨' },
    mira: { id: 'c3', name: 'Mira Sol', tag: 'mira', role: 'Generative Artist', avatarColor: '#10b981', avatarEmoji: '🌿' },
    ren: { id: 'c5', name: 'Ren Kuroda', tag: 'ren', role: 'Concept Lead', avatarColor: '#ec4899', avatarEmoji: '🌆' },
  };

  static getAllCreatorHandles(): string[] {
    return [...this.CREATOR_HANDLES];
  }

  static getAllTokenTickers(): string[] {
    return [...this.TOKEN_TICKERS];
  }

  static getAllTournamentTabs(): string[] {
    return [...this.TOURNAMENT_TABS];
  }

  static getAllProfileTabs(): string[] {
    return [...this.PROFILE_TABS];
  }

  /**
   * Generates a fully qualified absolute canonical URL with the production domain.
   */
  static getCanonicalUrl(path: string): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${PRODUCTION_DOMAIN}${cleanPath}`;
  }

  /**
   * Resolves a style room by ID or slug name.
   */
  static resolveRoom(slugOrId: string): Room {
    const clean = (slugOrId || '').trim().toLowerCase();
    const found = ROOMS.find(r => 
      r.id.toLowerCase() === clean || 
      (r.name && r.name.toLowerCase() === clean)
    );
    return found || ROOMS[0];
  }

  /**
   * Resolves an artwork across all room collections and catalogs by ID.
   */
  static resolveArtwork(id: string | number): { artwork: Artwork; room: Room } | null {
    const targetId = String(id).trim();

    // 1. Search in all rooms
    for (const room of ROOMS) {
      const found = room.artworks?.find(a => String(a.id) === targetId);
      if (found) {
        return { artwork: found, room };
      }
    }

    // 2. Search in initial catalog
    const foundCatalog = INITIAL_ART_CATALOG.find(a => String(a.id) === targetId);
    if (foundCatalog) {
      const room = ROOMS[0];
      return { artwork: foundCatalog, room };
    }

    return null;
  }

  /**
   * Resolves a token derivative with full market metadata.
   */
  static resolveTokenMeta(tickerOrSymbol: string): TokenMetadataRecord {
    const clean = normalizeTicker(tickerOrSymbol);
    const display = formatDisplayTicker(clean);
    const record = this.TOKEN_REGISTRY[clean] || {
      name: `${display.replace('$', '')} Token`,
      mc: '$100.0K',
      price: '$0.000100',
      change: '+10.0%',
      description: `Algorithmic prompt token derivatives market for ${display}.`,
    };

    return {
      name: record.name,
      ticker: display,
      symbol: clean.toUpperCase(),
      handle: clean,
      mc: record.mc,
      price: record.price,
      change: record.change,
      description: record.description,
    };
  }

  /**
   * Resolves a token derivative by ticker or symbol.
   */
  static resolveTokenTicker(tickerOrSymbol: string): { ticker: string; symbol: string; handle: string } {
    const meta = this.resolveTokenMeta(tickerOrSymbol);
    return {
      ticker: meta.ticker,
      symbol: meta.symbol,
      handle: meta.handle,
    };
  }

  /**
   * Resolves creator metadata and avatar details.
   */
  static resolveCreator(handle: string): Author {
    const clean = (handle || '').replace(/^@/, '').trim().toLowerCase();
    return this.KNOWN_CREATORS[clean] || {
      name: handle,
      tag: handle.replace(/^@/, ''),
      role: 'Generative Creator',
      avatarColor: '#6366f1',
      avatarEmoji: '✨'
    };
  }

  // ========================================================================
  // JSON-LD Structured Data Schema Generators (Google Rich Results Compliant)
  // ========================================================================

  /**
   * Root WebSite & Organization Schema
   */
  static getWebSiteJsonLd() {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${PRODUCTION_DOMAIN}/#website`,
          url: PRODUCTION_DOMAIN,
          name: 'DreamBees Rooms',
          description: 'Collaborative AI style rooms, live esports battle royale tournaments, and studio Web3 wallet treasury.',
          potentialAction: [
            {
              '@type': 'SearchAction',
              target: {
                '@type': 'EntryPoint',
                urlTemplate: `${PRODUCTION_DOMAIN}/rooms/mainstream?q={search_term_string}`
              },
              'query-input': 'required name=search_term_string'
            }
          ]
        },
        {
          '@type': 'Organization',
          '@id': `${PRODUCTION_DOMAIN}/#organization`,
          name: 'DreamBees AI',
          url: PRODUCTION_DOMAIN,
          logo: {
            '@type': 'ImageObject',
            url: `${PRODUCTION_DOMAIN}/assets/biomorphic_orchid_1788289722363.jpg`
          },
          sameAs: [
            'https://x.com/dreambeesai',
            'https://discord.gg/dreambees'
          ]
        }
      ]
    };
  }

  /**
   * Style Room Schema (CollectionPage + ImageGallery + CreativeWorkSeries)
   */
  static getRoomJsonLd(room: Room) {
    const canonical = this.getCanonicalUrl(`/rooms/${encodeURIComponent(room.id)}`);
    const artworks = room.artworks || [];

    return {
      '@context': 'https://schema.org',
      '@type': ['CollectionPage', 'ImageGallery'],
      '@id': `${canonical}#collection`,
      url: canonical,
      name: `${room.title} — Collaborative Style Room`,
      description: room.topic || `Collaborative latent style synthesis canvas for ${room.title}.`,
      isPartOf: {
        '@type': 'WebSite',
        '@id': `${PRODUCTION_DOMAIN}/#website`,
        name: 'DreamBees Rooms',
        url: PRODUCTION_DOMAIN
      },
      creator: {
        '@type': 'Organization',
        '@id': `${PRODUCTION_DOMAIN}/#organization`,
        name: 'DreamBees Collaborative Mesh'
      },
      hasPart: artworks.slice(0, 12).map(art => ({
        '@type': 'VisualArtwork',
        '@id': this.getCanonicalUrl(`/art/${art.id}#artwork`),
        name: `Artwork #${art.id} in ${room.title}`,
        caption: art.prompt,
        image: art.image.startsWith('http') ? art.image : `${PRODUCTION_DOMAIN}${art.image}`,
        artform: 'Generative AI Latent Art',
        creator: {
          '@type': 'Person',
          '@id': this.getCanonicalUrl(`/u/${art.author?.tag || 'LeadDesigner'}#person`),
          name: art.author?.name || 'DreamBees Creator'
        },
        datePublished: '2026-09-02'
      }))
    };
  }

  /**
   * Dedicated Artwork Showcase Schema (VisualArtwork)
   */
  static getArtworkJsonLd(art: Artwork, room?: Room) {
    const canonical = this.getCanonicalUrl(`/art/${art.id}`);
    const imageUrl = art.image.startsWith('http') ? art.image : `${PRODUCTION_DOMAIN}${art.image}`;
    const authorTag = art.author?.tag || 'LeadDesigner';

    return {
      '@context': 'https://schema.org',
      '@type': 'VisualArtwork',
      '@id': `${canonical}#artwork`,
      url: canonical,
      name: `AI Latent Artwork #${art.id}`,
      headline: art.prompt,
      caption: art.prompt,
      image: imageUrl,
      artform: 'Algorithmic / Latent Diffusion',
      artMedium: 'Synthetic Latent Tensor',
      creator: {
        '@type': 'Person',
        '@id': this.getCanonicalUrl(`/u/${authorTag}#person`),
        name: art.author?.name || 'Lead Designer',
        url: this.getCanonicalUrl(`/u/${authorTag}`)
      },
      isPartOf: room ? {
        '@type': 'CollectionPage',
        '@id': this.getCanonicalUrl(`/rooms/${room.id}#collection`),
        name: room.title,
        url: this.getCanonicalUrl(`/rooms/${room.id}`)
      } : undefined,
      commentCount: art.comments?.length || 0,
      interactionStatistic: {
        '@type': 'InteractionCounter',
        interactionType: 'https://schema.org/LikeAction',
        userInteractionCount: art.likes || 0
      }
    };
  }

  /**
   * Token Derivative Schema (FinancialProduct / Cryptocurrency)
   */
  static getTokenJsonLd(tokenTicker: string, name?: string, price?: number, marketCap?: number): SchemaNode {
    const meta = this.resolveTokenMeta(tokenTicker);
    const canonical = this.getCanonicalUrl(`/derivatives/${meta.handle}`);
    const resolvedName = name || meta.name;
    const resolvedPrice = price !== undefined ? price : (parseFloat(meta.price.replace(/[^0-9.]/g, '')) || 0.0001);

    return {
      '@context': 'https://schema.org',
      '@type': ['FinancialProduct', 'Product'],
      '@id': `${canonical}#product`,
      url: canonical,
      name: `${resolvedName} (${meta.ticker}) Token Derivative`,
      description: meta.description,
      category: 'Crypto Derivatives / Tokenized Prompts',
      provider: {
        '@type': 'Organization',
        '@id': `${PRODUCTION_DOMAIN}/#organization`,
        name: 'DreamBees AI'
      },
      offers: {
        '@type': 'Offer',
        price: resolvedPrice,
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
        url: canonical
      },
      additionalProperty: [
        {
          '@type': 'PropertyValue',
          name: 'MarketCap',
          value: meta.mc,
        },
        {
          '@type': 'PropertyValue',
          name: '24hChange',
          value: meta.change,
        },
        {
          '@type': 'PropertyValue',
          name: 'BondingCurveProgress',
          value: '84.2%',
        },
      ],
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '4.9',
        reviewCount: '144'
      }
    };
  }

  /**
   * Battle Royale Tournament Schema (SportsEvent)
   */
  static getTournamentJsonLd(subtab?: string, mode?: string): SchemaNode {
    const cleanSubtab = subtab ? subtab.toLowerCase() : '';
    const cleanMode = mode ? mode.toLowerCase() : '';
    
    let path = '/tournament';
    let eventName = 'Esports Battle Royale Tournament Arena — Challenger Coliseum';
    let description = 'Single elimination AI latent clashes, friendly room head-to-head duels, and live multi-caster arena.';

    if (cleanMode === 'friendly') {
      path = '/tournament/friendly';
      eventName = 'Friendly Head-to-Head Arena — Casual Room Sparring';
      description = '1v1 peer-to-peer latent generation clashes with creators and collaborators from your style rooms.';
    } else if (cleanMode === 'ranked' || cleanSubtab) {
      const tab = cleanSubtab || 'clash';
      path = `/tournament/ranked/${tab}`;
      const tabLabel = this.TOURNAMENT_TAB_LABELS[tab] || 'Ranked Pro Match';
      eventName = `${tabLabel} — Ranked Battle Royale Championship (Paid Credits)`;
      description = 'High stakes single elimination AI latent championship with 100 Credits entry fee and REP prize pool.';
    }

    const canonical = this.getCanonicalUrl(path);

    return {
      '@context': 'https://schema.org',
      '@type': 'SportsEvent',
      '@id': `${canonical}#event`,
      url: canonical,
      name: eventName,
      description: description,
      startDate: '2026-09-02T00:00:00Z',
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
      location: {
        '@type': 'VirtualLocation',
        url: canonical
      },
      organizer: {
        '@type': 'Organization',
        '@id': `${PRODUCTION_DOMAIN}/#organization`,
        name: 'DreamBees Esports League',
        url: PRODUCTION_DOMAIN
      }
    };
  }

  /**
   * Creator Profile Schema (ProfilePage + Person)
   */
  static getProfileJsonLd(author: Author, subtab?: string): SchemaNode {
    const cleanTag = (author.tag || 'LeadDesigner').replace(/^@/, '');
    const cleanSubtab = subtab ? subtab.toLowerCase() : '';
    const path = cleanSubtab ? `/u/${cleanTag}/${cleanSubtab}` : `/u/${cleanTag}`;
    const canonical = this.getCanonicalUrl(path);
    const tabLabel = this.PROFILE_TAB_LABELS[cleanSubtab];
    const pageName = tabLabel
      ? `${author.name} (@${cleanTag}) — ${tabLabel}`
      : `${author.name} (@${cleanTag}) Portfolio`;

    return {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      '@id': `${canonical}#webpage`,
      url: canonical,
      name: pageName,
      mainEntity: {
        '@type': 'Person',
        '@id': `${this.getCanonicalUrl(`/u/${cleanTag}`)}#person`,
        name: author.name,
        alternateName: `@${cleanTag}`,
        jobTitle: author.role || 'Generative Artist',
        worksFor: {
          '@type': 'Organization',
          '@id': `${PRODUCTION_DOMAIN}/#organization`,
          name: 'DreamBees AI'
        }
      }
    };
  }

  /**
   * BreadcrumbList Schema Generator (Google Rich Results Compliant)
   */
  static getBreadcrumbSchema(crumbs: { name: string; path: string }[]) {
    return TaxonomyService.getBreadcrumbJsonLd(crumbs);
  }

  static getBreadcrumbJsonLd(crumbs: { name: string; path: string }[]) {
    return {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        'position': index + 1,
        'name': crumb.name,
        'item': this.getCanonicalUrl(crumb.path)
      }))
    };
  }

  /**
   * SoftwareApplication / WebApplication Schema (Google Rich Results Compliant)
   */
  static getWebApplicationJsonLd() {
    return {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      '@id': `${PRODUCTION_DOMAIN}/#app`,
      name: 'DreamBees Rooms',
      url: PRODUCTION_DOMAIN,
      applicationCategory: 'DesignApplication',
      operatingSystem: 'All',
      browserRequirements: 'Requires JavaScript. Requires HTML5.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      creator: {
        '@type': 'Organization',
        '@id': `${PRODUCTION_DOMAIN}/#organization`,
        name: 'DreamBees AI',
      },
    };
  }

  /**
   * FAQPage Schema for Google SERP Accordions
   */
  static getFaqJsonLd() {
    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What is DreamBees Rooms?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'DreamBees Rooms is a collaborative latent style substrate for real-time generative visual design, featuring single-elimination battle royale tournaments and studio Web3 wallet treasury.',
          },
        },
        {
          '@type': 'Question',
          name: 'How do collaborative style rooms work in DreamBees?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Multiple creators can co-create in shared rooms, sharing style DNA, prompt seeds, and real-time audio Spaces stages without losing state across view transitions.',
          },
        },
        {
          '@type': 'Question',
          name: 'What is the Studio Web3 Wallet?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'The Studio Web3 Wallet allows creators to manage studio treasury funds, Solana liquidity, tournament rewards, and latent synthesis compute gas reserves.',
          },
        },
      ],
    };
  }

  /**
   * BroadcastEvent Schema for Live Collaborative Spaces Audio Huddle
   */
  static getLiveBroadcastJsonLd(room: Room) {
    const canonical = this.getCanonicalUrl(`/rooms/${encodeURIComponent(room.id)}`);

    return {
      '@context': 'https://schema.org',
      '@type': 'BroadcastEvent',
      '@id': `${canonical}#broadcast`,
      name: `Live Audio Spaces: ${room.title}`,
      description: `Live collaborative voice huddle and real-time multiplayer latent synthesis session for ${room.title}.`,
      isLiveBroadcast: true,
      videoFormat: 'audio',
      startDate: '2026-09-02T00:00:00Z',
      broadcastOfEvent: {
        '@type': 'Event',
        name: `${room.title} Synthesis Session`,
        location: {
          '@type': 'VirtualLocation',
          url: canonical,
        },
      },
      organizer: {
        '@type': 'Organization',
        '@id': `${PRODUCTION_DOMAIN}/#organization`,
        name: 'DreamBees AI',
      },
    };
  }

  /**
   * SiteNavigationElement Schema Generator (Google Sitelinks Rich Results)
   */
  static getSiteNavigationJsonLd() {
    const navItems = [
      { name: 'Live Stream', path: '/stream', description: 'Real-time collaborative latent synthesis stream' },
      { name: 'Style Rooms', path: '/rooms/mainstream', description: 'Co-creation style rooms and prompt canvases' },
      { name: 'Battle Royale', path: '/tournament', description: 'Single elimination esports duel tournament' },
      { name: 'Watchlist', path: '/watchlist', description: 'Starred coins and saved latent artworks' },
      { name: 'Studio Wallet', path: '/wallet', description: 'Decentralized studio treasury and Solana assets' },
    ];

    return {
      '@context': 'https://schema.org',
      '@graph': navItems.map((item, idx) => ({
        '@type': 'SiteNavigationElement',
        '@id': `${PRODUCTION_DOMAIN}/#nav-${idx}`,
        name: item.name,
        description: item.description,
        url: this.getCanonicalUrl(item.path),
      })),
    };
  }

  /**
   * Watchlist & Bookmarks CollectionPage Schema
   */
  static getWatchlistJsonLd() {
    return {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${PRODUCTION_DOMAIN}/watchlist#webpage`,
      url: `${PRODUCTION_DOMAIN}/watchlist`,
      name: 'Watchlist & Bookmarks — Starred Coins & Saved Latent Art',
      description: 'Real-time live monitoring of your starred tokens, winning coins, and saved latent artworks in DreamBees.',
      isPartOf: {
        '@id': `${PRODUCTION_DOMAIN}/#website`,
      },
      about: {
        '@type': 'ItemList',
        name: 'Starred Cryptographic Tokens & Latent Visual Artworks',
        numberOfItems: 22,
      },
    };
  }

  /**
   * Web3 Studio Wallet & Treasury Schema
   */
  static getWalletJsonLd() {
    return {
      '@context': 'https://schema.org',
      '@type': 'FinancialProduct',
      '@id': `${PRODUCTION_DOMAIN}/wallet#treasury`,
      name: 'DreamBees Studio Web3 Treasury & Vault',
      description: 'Decentralized Solana treasury vault, creator royalties, bonding curve liquidity, and instant SPL asset settlements.',
      url: `${PRODUCTION_DOMAIN}/wallet`,
      provider: {
        '@type': 'Organization',
        '@id': `${PRODUCTION_DOMAIN}/#organization`,
        name: 'DreamBees AI',
      },
      feesAndCommissionsSpecification: 'Zero transaction fees on native room collaborations. 1% bonding curve swap fee.',
    };
  }
}


