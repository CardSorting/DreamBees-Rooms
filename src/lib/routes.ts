/**
 * DreamBees Rooms - Centralized Routing Taxonomy & URL Builder
 * Industry-standard handle-based canonical route definitions.
 */

export interface RoomQueryParams {
  filter?: string;
  sort?: string;
  art?: string | number;
  modal?: string;
}

export interface TournamentQueryParams {
  tab?: 'clash' | 'bracket' | 'predictions' | 'standings' | 'leaderboard' | 'career' | string;
  match?: string;
  modal?: string;
  room?: string;
  opponent?: string;
  role?: 'audience' | 'challenger' | 'judge' | string;
}

export interface DerivativesQueryParams {
  category?: 'all' | 'recent' | 'featured' | 'picks' | string;
  sort?: 'volume' | 'marketcap' | 'gainers' | string;
  q?: string;
  modal?: string;
}

export interface TokenQueryParams {
  timeframe?: '1m' | '5m' | '15m' | '1h' | '1d' | '1w' | string;
  tab?: 'holders' | 'trades' | string;
  side?: 'buy' | 'sell' | string;
  modal?: string;
}

export interface WatchlistQueryParams {
  tab?: 'all' | 'tokens' | 'artworks' | string;
  modal?: string;
}

export interface ProfileQueryParams {
  tab?: 'artworks' | 'tokens' | 'trophies' | 'likes' | string;
  modal?: string;
}

export interface WalletQueryParams {
  tab?: 'portfolio' | 'activity' | 'staking' | string;
  action?: 'deposit' | 'send' | string;
  modal?: string;
}

export interface PredictionsQueryParams {
  room?: string;
  match?: string;
  tab?: string;
  filter?: string;
  role?: 'audience' | 'challenger' | string;
}
export type SportsbookQueryParams = PredictionsQueryParams;

/**
 * Normalizes a crypto ticker handle for clean, case-insensitive URLs.
 * e.g. "$QCAT" -> "qcat", "QCAT" -> "qcat"
 */
export function normalizeTicker(ticker: string): string {
  if (!ticker) return 'qcat';
  return ticker.replace(/^\$/, '').trim().toLowerCase();
}

/**
 * Formats a normalized ticker handle back to its display symbol.
 * e.g. "qcat" -> "$QCAT"
 */
export function formatDisplayTicker(handle: string): string {
  if (!handle) return '$QCAT';
  const clean = handle.replace(/^\$/, '').trim().toUpperCase();
  return `$${clean}`;
}

/**
 * RFC 3986 Deterministic Canonical Query Builder
 * Sorts parameters alphabetically and automatically omits default values to prevent crawler traps.
 */
export function buildQueryString(params: Record<string, any> = {}): string {
  const query = new URLSearchParams();
  const sortedKeys = Object.keys(params).sort();

  for (const key of sortedKeys) {
    const val = params[key];
    // Omit undefined, null, empty string, redundant defaults, and deprecated speed
    if (val === undefined || val === null || val === '') continue;
    if (key === 'speed') continue;
    if (key === 'filter' && val === 'all') continue;
    if (key === 'sort' && val === 'incoming') continue;
    if (key === 'tab' && val === 'all') continue;
    query.set(key, String(val));
  }

  const str = query.toString();
  return str ? `?${str}` : '';
}

/**
 * Global URL Route Dictionary
 */
export const ROUTES = {
  // 1. Root & Stream
  home: () => '/',
  stream: (query?: RoomQueryParams) => `/stream${buildQueryString(query)}`,

  // 2. Style Rooms
  room: (slug: string, query?: RoomQueryParams) => {
    const cleanSlug = encodeURIComponent(slug || 'mainstream');
    return `/rooms/${cleanSlug}${buildQueryString(query)}`;
  },

  // 3. Battle Royale Tournament Arena
  tournament: (query?: TournamentQueryParams) => {
    return `/tournament${buildQueryString(query)}`;
  },
  tournamentRanked: (tab?: string, query?: TournamentQueryParams) => {
    if (tab) {
      const cleanTab = encodeURIComponent(tab);
      return `/tournament/ranked/${cleanTab}${buildQueryString(query)}`;
    }
    return `/tournament/ranked${buildQueryString(query)}`;
  },
  tournamentRankedMatch: (matchId: string, query?: TournamentQueryParams) => {
    const cleanMatch = encodeURIComponent((matchId || 'qf-1').toLowerCase());
    return `/tournament/ranked/match/${cleanMatch}${buildQueryString(query)}`;
  },
  tournamentRankedRoom: (roomId: string, query?: TournamentQueryParams) => {
    const cleanRoom = encodeURIComponent((roomId || 'mainstream').toLowerCase());
    return `/tournament/ranked/room/${cleanRoom}${buildQueryString(query)}`;
  },
  tournamentRankedRoomMatch: (roomId: string, matchId: string, query?: TournamentQueryParams) => {
    const cleanRoom = encodeURIComponent((roomId || 'mainstream').toLowerCase());
    const cleanMatch = encodeURIComponent((matchId || 'qf-1').toLowerCase());
    return `/tournament/ranked/room/${cleanRoom}/match/${cleanMatch}${buildQueryString(query)}`;
  },
  tournamentRankedTheme: (query?: TournamentQueryParams) => {
    return `/tournament/ranked/theme${buildQueryString(query)}`;
  },
  tournamentRankedFreestyle: (query?: TournamentQueryParams) => {
    return `/tournament/ranked/freestyle${buildQueryString(query)}`;
  },
  tournamentFriendly: (query?: { room?: string; opponent?: string; [key: string]: any }) => {
    return `/tournament/friendly${buildQueryString(query)}`;
  },
  tournamentTab: (tab: string, query?: TournamentQueryParams) => {
    const cleanTab = encodeURIComponent(tab || 'clash');
    return `/tournament/ranked/${cleanTab}${buildQueryString(query)}`;
  },
  tournamentSubtab: (tab: string, query?: TournamentQueryParams) => {
    const cleanTab = encodeURIComponent(tab || 'clash');
    return `/tournament/ranked/${cleanTab}${buildQueryString(query)}`;
  },
  tournamentLeaderboard: (query?: TournamentQueryParams) => {
    return `/tournament/ranked/leaderboard${buildQueryString(query)}`;
  },
  tournamentCareer: (query?: TournamentQueryParams) => {
    return `/tournament/ranked/career${buildQueryString(query)}`;
  },

  // 4. Arena Predictions Market & Live Match Forecasts
  predictions: (query?: PredictionsQueryParams) => `/predictions${buildQueryString(query)}`,
  predictionsMatch: (matchId: string, query?: PredictionsQueryParams) => {
    const cleanMatch = encodeURIComponent((matchId || 'qf-1').toLowerCase());
    return `/predictions/match/${cleanMatch}${buildQueryString(query)}`;
  },
  predictionsRoom: (roomId: string, query?: PredictionsQueryParams) => {
    const cleanRoom = encodeURIComponent((roomId || 'mainstream').toLowerCase());
    return `/predictions/room/${cleanRoom}${buildQueryString(query)}`;
  },
  predictionsRoomMatch: (roomId: string, matchId: string, query?: PredictionsQueryParams) => {
    const cleanRoom = encodeURIComponent((roomId || 'mainstream').toLowerCase());
    const cleanMatch = encodeURIComponent((matchId || 'qf-1').toLowerCase());
    return `/predictions/room/${cleanRoom}/match/${cleanMatch}${buildQueryString(query)}`;
  },

  // Backwards-compatible aliases
  sportsbook: (query?: PredictionsQueryParams) => `/predictions${buildQueryString(query)}`,
  sportsbookMatch: (matchId: string, query?: PredictionsQueryParams) => {
    const cleanMatch = encodeURIComponent((matchId || 'qf-1').toLowerCase());
    return `/predictions/match/${cleanMatch}${buildQueryString(query)}`;
  },
  sportsbookRoom: (roomId: string, query?: PredictionsQueryParams) => {
    const cleanRoom = encodeURIComponent((roomId || 'mainstream').toLowerCase());
    return `/predictions/room/${cleanRoom}${buildQueryString(query)}`;
  },
  sportsbookRoomMatch: (roomId: string, matchId: string, query?: PredictionsQueryParams) => {
    const cleanRoom = encodeURIComponent((roomId || 'mainstream').toLowerCase());
    const cleanMatch = encodeURIComponent((matchId || 'qf-1').toLowerCase());
    return `/predictions/room/${cleanRoom}/match/${cleanMatch}${buildQueryString(query)}`;
  },
  betting: (query?: PredictionsQueryParams) => `/predictions${buildQueryString(query)}`,

  // 5. Pump Derivatives Market (Deprecated -> Redirects to main stream)
  derivatives: (_query?: DerivativesQueryParams) => {
    return `/rooms/mainstream`;
  },

  // 5. Dedicated Single Token Terminal (Deprecated -> Redirects to main stream)
  derivativeToken: (_ticker: string, _query?: TokenQueryParams) => {
    return `/rooms/mainstream`;
  },

  // 6. Watchlist & Bookmarks
  watchlist: (query?: WatchlistQueryParams) => {
    return `/watchlist${buildQueryString(query)}`;
  },

  // 7. Web3 Studio Wallet & Treasury
  wallet: (query?: WalletQueryParams) => {
    return `/wallet${buildQueryString(query)}`;
  },

  // 8. User Profile & Portfolios
  profile: (query?: ProfileQueryParams) => {
    return `/profile${buildQueryString(query)}`;
  },
  userProfile: (handle: string, query?: ProfileQueryParams) => {
    const cleanHandle = encodeURIComponent((handle || 'LeadDesigner').replace(/^@/, ''));
    return `/u/${cleanHandle}${buildQueryString(query)}`;
  },
  userProfileTab: (handle: string, tab: string, query?: ProfileQueryParams) => {
    const cleanHandle = encodeURIComponent((handle || 'LeadDesigner').replace(/^@/, ''));
    const cleanTab = encodeURIComponent(tab || 'artworks');
    return `/u/${cleanHandle}/${cleanTab}${buildQueryString(query)}`;
  },
  creatorProfile: (handle: string, tab?: string, query?: ProfileQueryParams) => {
    const cleanHandle = encodeURIComponent((handle || 'LeadDesigner').replace(/^@/, ''));
    if (tab) {
      return `/u/${cleanHandle}/${encodeURIComponent(tab)}${buildQueryString(query)}`;
    }
    return `/u/${cleanHandle}${buildQueryString(query)}`;
  },

  // 9. Dedicated Artwork Permalinks
  artwork: (id: string | number) => {
    return `/art/${encodeURIComponent(String(id))}`;
  },

  // 10. URL-Driven Modal Helper
  withModal: (currentPath: string, modalType: string, extraParams: Record<string, string> = {}) => {
    const [pathname, search] = currentPath.split('?');
    const params = new URLSearchParams(search || '');
    params.set('modal', modalType);
    for (const [k, v] of Object.entries(extraParams)) {
      params.set(k, v);
    }
    return `${pathname}?${params.toString()}`;
  },

  withoutModal: (currentPath: string) => {
    const [pathname, search] = currentPath.split('?');
    if (!search) return pathname;
    const params = new URLSearchParams(search);
    params.delete('modal');
    params.delete('art');
    const remaining = params.toString();
    return remaining ? `${pathname}?${remaining}` : pathname;
  }
};
