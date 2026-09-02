/**
 * DreamBees Rooms — Global Type Definitions
 */

export interface Author {
  id?: string;
  name: string;
  tag: string;
  role?: string;
  avatarColor?: string;
  avatarEmoji?: string;
  isSelf?: boolean;
  rep?: number;
  siloId?: string;
  status?: string;
}

export interface PresetPrompt {
  title: string;
  prompt: string;
}

export interface ArtworkComment {
  id?: string;
  author: Author | { name: string; avatar?: string; color?: string; role?: string };
  text: string;
  time: string;
  favorBadge?: boolean;
}

export interface CuratorFavor {
  curator: string;
  timestamp: string;
  note?: string;
}

export interface Artwork {
  id: number | string;
  title?: string;
  prompt: string;
  image: string;
  author: Author;
  likes: number;
  timestamp: string;
  isLiked?: boolean;
  userLiked?: boolean;
  aspect?: string;
  aspectRatio?: string;
  aspectClass?: string;
  category?: string;
  project?: string;
  parentId?: string | number | null;
  lineage?: (string | number)[];
  comments?: ArtworkComment[];
  favor?: CuratorFavor | null;
  tags?: string[];
  tokens?: string[];
  reputationAwarded?: boolean;
  roomId?: string;
  seed?: number;
  guidance?: number;
  steps?: number;
  sampler?: string;
  rankScore?: number;
  rankTier?: string;
  tier?: string;
  userRanked?: boolean;
  isPrivate?: boolean;
  isPrivateGroup?: boolean;
  note?: { author: string; text: string };
}

export interface StyleDnaToken {
  name: string;
  weight: number;
}

export interface RoomStyleDna {
  prefix: string;
  negative: string;
  cfgScale: number;
  steps: number;
  sampler: string;
  seed: number;
  activeTokens: StyleDnaToken[];
}

export interface RoomAmbient {
  accent: string;
  glow: string;
  from: string;
  to: string;
}

export interface RoomDNA {
  temperature?: number;
  guidance?: number;
  chaos?: number;
  stepCount?: number;
  seedMode?: string;
  aestheticWeight?: number;
  customPalette?: string[];
}

export interface Room {
  id: string;
  name?: string;
  title: string;
  subtitle?: string;
  description?: string;
  icon?: string;
  iconEmoji?: string;
  isPublic?: boolean;
  isMainstream?: boolean;
  isPrivate?: boolean;
  isSilo?: boolean;
  isGroup?: boolean;
  type?: string;
  owner?: Author;
  theme?: string;
  themeClass?: string;
  topic?: string;
  ambient?: RoomAmbient;
  styleDna?: RoomStyleDna;
  quickTokens?: string[];
  collaborators?: Author[];
  glowColor?: string;
  accentColor?: string;
  bannerBadge?: string;
  dna?: RoomDNA;
  presets?: PresetPrompt[];
  artworks?: Artwork[];
  activePeers?: Author[];
  totalGenerations?: number;
  inviteCode?: string;
  invitedCount?: number;
}

export interface EventCallback<T = any> {
  (data: T): void;
}

export interface IEventBus {
  listeners: Record<string, EventCallback[]>;
  on<T = any>(event: string, callback: EventCallback<T>): void;
  off<T = any>(event: string, callback: EventCallback<T>): void;
  emit<T = any>(event: string, data?: T): void;
}

export interface PeerUser extends Author {
  id: string;
  status?: string;
}

export interface ChatMessage {
  id?: string;
  author: string;
  tag?: string;
  role?: string;
  color?: string;
  avatar?: string;
  text: string;
  time: string;
  isSelf?: boolean;
  isSystem?: boolean;
  linkedArtId?: string | number;
  reaction?: string;
  favorBadge?: boolean;
}

export interface CandlestickPoint {
  time: string;
  price: number;
  open: number;
  high: number;
  low: number;
  close: number;
  vol: number;
}

export interface DerivativeToken {
  ticker: string;
  name: string;
  artId: number | string;
  prompt: string;
  image: string;
  author: string;
  price: number;
  change24h: number;
  volume24h: number;
  marketCap: number;
  high24h: number;
  low24h: number;
  supply: number;
  holders: number;
  chartData: CandlestickPoint[];
  isWatchlisted?: boolean;
  fundingRate?: number;
  openInterest?: number;
}

export interface DerivativePosition {
  id: string;
  ticker: string;
  side: 'long' | 'short';
  leverage: number;
  entryPrice: number;
  markPrice: number;
  margin: number;
  size: number;
  pnl: number;
  pnlPct: number;
  timestamp: number;
  liquidationPrice?: number;
}

export interface DerivativeOrder {
  id: string;
  ticker: string;
  side: 'buy' | 'sell';
  type: 'market' | 'limit';
  amount: number;
  price?: number;
  status: 'filled' | 'open' | 'cancelled';
  timestamp: number;
}

export interface TournamentChallenger {
  id: string | number;
  name: string;
  tag: string;
  avatar: string;
  color: string;
  card: {
    image: string;
    prompt: string;
    likes: number;
    rating: number;
  };
  odds?: string;
  repMultiplier?: number;
}

export interface TournamentMatch {
  id: string;
  roundName: string;
  playerA: TournamentChallenger;
  playerB: TournamentChallenger;
  votesA: number;
  votesB: number;
  poolA: number;
  poolB: number;
  status: 'live' | 'upcoming' | 'completed';
  winner?: TournamentChallenger | null;
}

export interface TournamentBracket {
  round16: TournamentMatch[];
  quarterFinals: TournamentMatch[];
  semiFinals: TournamentMatch[];
  grandFinal: TournamentMatch;
}

export interface PrestigeBadge {
  id: string;
  name: string;
  icon: string;
  desc: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
}

export interface PrestigeLogEntry {
  id: string;
  action: string;
  points: number;
  time: string;
  detail?: string;
}

export interface UserPrestigeProfile {
  id: string;
  name: string;
  tag: string;
  role: string;
  avatarColor: string;
  avatarEmoji: string;
  rep: number;
  rankTitle: string;
  badges: PrestigeBadge[];
  perks: string[];
  stats: {
    totalGenerations: number;
    totalVotesCast: number;
    tournamentsWon: number;
    derivativesProfit: number;
    curatorFavorsGiven: number;
  };
  logs: PrestigeLogEntry[];
}

export interface LiveCursor {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  lastUpdate: number;
  targetX?: number;
  targetY?: number;
  currentAction?: string;
}
