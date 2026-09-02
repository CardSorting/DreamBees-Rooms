/**
 * DreamBees Rooms - Pump.fun Card Grid & Dedicated Coin Trading Engine
 * 
 * Features:
 * 1. Grid View: Pump.fun style card tiles grid with trending ticker & search.
 * 2. Dedicated Coin Page (Single Token Trading Terminal):
 *    - Header: Token Avatar, Name (e.g. QCAT / Quantum Cat), 43m ago, Contract chip (📋 Cj3upT),
 *      huge Market Cap ($148K MC), ⚡ Quick Buy, ⬆ Share, ⭐ Watchlist, 𝕏, 🌐
 *    - Left Panel: Real-time Candlestick / Market Cap Chart with timeframes (1m, 1D, 5D, 1M),
 *      OHLCV ticker header, floating Buyer Avatar Bubble Clusters, TradingView watermark,
 *      and bottom tabs: [Holders], [Callouts], [Trades].
 *    - Right Panel: Buy/Sell trade widget with big numeric input, presets ($25, $100, $250, 25%, 50%, 100%),
 *      1-click buy button, holder count, volume, and order flow breakdown.
 */

import { SoundFx } from './soundFx';
import { IEventBus, Artwork, Author } from '../types/index';
import { PrestigeManager } from './prestigeManager';
import { ROUTES, normalizeTicker } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';

export interface TokenHolder {
  rank: number;
  address: string;
  pct: string;
  amount: string;
  isBondingCurve?: boolean;
  isSelf?: boolean;
}

export interface TokenTrade {
  type: 'buy' | 'sell';
  amount: string;
  tokens: string;
  user: string;
  time: string;
}

export interface PumpToken {
  ticker: string;
  symbol: string;
  name: string;
  contract: string;
  marketCap: number;
  price: number;
  openMcap?: string;
  highMcap?: string;
  lowMcap?: string;
  closeMcap?: string;
  changeMcap?: string;
  volume24h?: number;
  totalVolumeFormatted?: string;
  priceChange24h: number;
  buysCount?: number;
  sellsCount?: number;
  holdersCount?: number;
  timeAgo?: string;
  category?: string;
  isPicks?: boolean;
  isTrending?: boolean;
  creator: { name: string; avatarEmoji?: string };
  card: {
    id: string | number;
    prompt: string;
    image: string;
  };
  holders?: TokenHolder[];
  recentTrades?: TokenTrade[];
}

export class DerivativesManager {
  eventBus: IEventBus;
  prestigeManager: PrestigeManager;
  mountContainer: HTMLElement | null = null;

  viewMode: 'grid' | 'coin';
  activeTicker: string;
  activeCategory: string;
  activeFilter: string;
  searchQuery: string;

  // Coin page states
  coinChartTimeframe: string;
  showBubbles: boolean;
  coinOrderMode: 'buy' | 'sell';
  coinOrderAmount: number;
  coinBottomTab: 'holders' | 'trades';
  isReviewingOrder: boolean;

  // Watchlisted tickers set
  watchlist: Set<string>;

  // User's portfolio holdings
  userHoldings: Record<string, number>;

  // Pump.fun Style Tokens Catalog
  tokens: Record<string, PumpToken>;
  walletManager?: any;

  constructor(eventBus: IEventBus, prestigeManager: PrestigeManager, walletManager?: any) {
    this.eventBus = eventBus;
    this.prestigeManager = prestigeManager;
    this.walletManager = walletManager;

    this.viewMode = 'grid';
    this.activeTicker = '$QCAT';
    this.activeCategory = 'all';
    this.activeFilter = 'volume';
    this.searchQuery = '';

    // Coin page states
    this.coinChartTimeframe = '1m';
    this.showBubbles = true;
    this.coinOrderMode = 'buy';
    this.coinOrderAmount = 0;
    this.coinBottomTab = 'holders';
    this.isReviewingOrder = false;

    // Watchlisted tickers set
    this.watchlist = new Set(['$QCAT', '$ORCHID', '$AI', '$PRESS', '$QI']);

    // User's portfolio holdings
    this.userHoldings = {
      '$QCAT': 145000,
      '$AI': 120000,
      '$PRESS': 54000,
      '$DICKBUTT': 0,
      '$QI': 0,
      '$NUDES': 0,
      '$ORCHID': 84200,
      '$CRYSTAL': 25000,
      '$NEO': 45000,
      '$CYBER': 12000,
      '$GOLDEN': 0,
      '$VOID': 0,
      '$SOLAR': 0,
      '$HYPER': 0
    };

    // Pump.fun Style Tokens Catalog
    this.tokens = {
      '$QCAT': {
        ticker: '$QCAT',
        symbol: 'QCAT',
        name: 'Quantum Cat',
        contract: 'Cj3upT',
        marketCap: 148000,
        price: 0.000148,
        openMcap: '237K',
        highMcap: '240K',
        lowMcap: '125K',
        closeMcap: '146K',
        changeMcap: '-91690 (-38.61%)',
        volume24h: 26510,
        totalVolumeFormatted: '$1.14M',
        priceChange24h: 5266.1,
        buysCount: 11364,
        sellsCount: 8867,
        holdersCount: 1444,
        timeAgo: '43m ago',
        category: 'recent',
        isPicks: true,
        isTrending: true,
        creator: { name: 'Cj3upT', avatarEmoji: '🐱' },
        card: {
          id: '200',
          prompt: 'radiant quantum neon green cyber cat glitch portrait',
          image: '/assets/biomorphic_lotus_1788289879985.jpg'
        },
        holders: [
          { rank: 1, address: '0x77c4...8a91', pct: '18.4%', amount: '184.2M QCAT', isBondingCurve: true },
          { rank: 2, address: 'You (0xLead...Des)', pct: '14.5%', amount: '145.0M QCAT', isSelf: true },
          { rank: 3, address: '0x99fe...33b1', pct: '6.2%', amount: '62.0M QCAT' },
          { rank: 4, address: '0x12dc...f994', pct: '4.8%', amount: '48.1M QCAT' },
          { rank: 5, address: '0x43ba...cc01', pct: '3.1%', amount: '31.0M QCAT' }
        ],
        recentTrades: [
          { type: 'buy', amount: '$250', tokens: '1.68M', user: '0x33b1', time: '5s ago' },
          { type: 'buy', amount: '$100', tokens: '675K', user: '0x99fe', time: '14s ago' },
          { type: 'sell', amount: '$45', tokens: '304K', user: '0x12dc', time: '32s ago' },
          { type: 'buy', amount: '$500', tokens: '3.37M', user: '0x77c4', time: '58s ago' }
        ]
      },
      '$AI': {
        ticker: '$AI',
        symbol: 'AI',
        name: 'The Cult of Artificial Intelligence',
        contract: '7xK9mP',
        marketCap: 4500000,
        price: 0.0045,
        priceChange24h: 18.4,
        volume24h: 142000,
        totalVolumeFormatted: '$4.2M',
        buysCount: 24190,
        sellsCount: 19820,
        holdersCount: 5210,
        timeAgo: '2h ago',
        category: 'featured',
        isPicks: true,
        isTrending: true,
        creator: { name: 'CultAi', avatarEmoji: '🧠' },
        card: {
          id: '201',
          prompt: 'sacred geometry cybernetic brain emitting golden light filaments',
          image: '/assets/biomorphic_orchid_1788289722363.jpg'
        },
        holders: [
          { rank: 1, address: '0xBonding...Curve', pct: '24.0%', amount: '240M AI', isBondingCurve: true },
          { rank: 2, address: 'You', pct: '2.6%', amount: '26M AI', isSelf: true }
        ]
      },
      '$ORCHID': {
        ticker: '$ORCHID',
        symbol: 'ORCHID',
        name: 'Vascular Bioluminescent Orchid',
        contract: 'ORCH99',
        marketCap: 284000,
        price: 0.000284,
        priceChange24h: 142.5,
        volume24h: 89400,
        totalVolumeFormatted: '$940K',
        buysCount: 8410,
        sellsCount: 4210,
        holdersCount: 2190,
        timeAgo: '12m ago',
        category: 'recent',
        isPicks: true,
        isTrending: true,
        creator: { name: 'Elena Vance', avatarEmoji: '⚡' },
        card: {
          id: '101',
          prompt: 'bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil',
          image: '/assets/biomorphic_orchid_1788289722363.jpg'
        }
      },
      '$LOTUS': {
        ticker: '$LOTUS',
        symbol: 'LOTUS',
        name: 'Cybernetic Mercury Lotus',
        contract: 'LOTUS4',
        marketCap: 192000,
        price: 0.000192,
        priceChange24h: 88.2,
        volume24h: 45200,
        totalVolumeFormatted: '$510K',
        buysCount: 5210,
        sellsCount: 3840,
        holdersCount: 1420,
        timeAgo: '18m ago',
        category: 'recent',
        isPicks: false,
        isTrending: true,
        creator: { name: 'Kai Takahashi', avatarEmoji: '🎨' },
        card: {
          id: '102',
          prompt: 'biomorphic cybernetic lotus floating on mercury pool, golden filaments',
          image: '/assets/biomorphic_lotus_1788289879985.jpg'
        }
      },
      '$CRYSTAL': {
        ticker: '$CRYSTAL',
        symbol: 'CRYSTAL',
        name: 'Holographic Cyber Orchid',
        contract: 'CRYS88',
        marketCap: 94000,
        price: 0.000094,
        priceChange24h: 210.4,
        volume24h: 31000,
        totalVolumeFormatted: '$220K',
        buysCount: 3100,
        sellsCount: 1200,
        holdersCount: 890,
        timeAgo: '24m ago',
        category: 'recent',
        isPicks: false,
        isTrending: false,
        creator: { name: 'Ren Kuroda', avatarEmoji: '🌆' },
        card: {
          id: '104',
          prompt: 'crystallized cybernetic orchid with iridescent holographic chromatic dispersion',
          image: '/assets/biomorphic_orchid_1788289722363.jpg'
        }
      },
      '$NEO': {
        ticker: '$NEO',
        symbol: 'NEO',
        name: 'Cyberpunk Neon Tendril',
        contract: 'NEO105',
        marketCap: 78000,
        price: 0.000078,
        priceChange24h: 45.2,
        volume24h: 18000,
        totalVolumeFormatted: '$140K',
        buysCount: 1900,
        sellsCount: 1100,
        holdersCount: 650,
        timeAgo: '32m ago',
        category: 'recent',
        isPicks: false,
        isTrending: false,
        creator: { name: 'Ren Kuroda', avatarEmoji: '🎨' },
        card: {
          id: '105',
          prompt: 'cyberpunk neon tendril floral burst with dark ambient void reflections',
          image: '/assets/biomorphic_orchid_1788289722363.jpg'
        }
      }
    };

    if (typeof window !== 'undefined') {
      this.startLivePriceTicker();
    }
  }

  getActiveToken(): PumpToken {
    if (this.tokens[this.activeTicker]) return this.tokens[this.activeTicker];
    const normalized = (this.activeTicker || '').replace(/^\$/, '').toLowerCase();
    for (const [k, v] of Object.entries(this.tokens)) {
      if (k.replace(/^\$/, '').toLowerCase() === normalized || v.symbol.toLowerCase() === normalized) {
        return v;
      }
    }
    return this.tokens['$QCAT'] || this.tokens['$AI'];
  }

  // Live price fluctuation ticker
  startLivePriceTicker(): void {
    if (typeof window === 'undefined') return;

    setInterval(() => {
      const keys = Object.keys(this.tokens);
      const randKey = keys[Math.floor(Math.random() * keys.length)];
      const token = this.tokens[randKey];
      if (!token) return;
      const delta = (Math.random() - 0.48) * 0.02;
      token.price = +(token.price * (1 + delta)).toFixed(6);
      token.marketCap = Math.round(token.marketCap * (1 + delta));
      token.priceChange24h = +(token.priceChange24h + delta * 50).toFixed(2);
      this.updateLiveUi(token);
    }, 4000);
  }

  updateLiveUi(token: PumpToken): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (this.viewMode === 'grid') {
      const cardEl = document.querySelector(`.pump-token-card[data-ticker="${token.ticker}"]`);
      if (cardEl) {
        const mcapEl = cardEl.querySelector('.pump-mcap-val');
        if (mcapEl) {
          mcapEl.textContent = `$${token.marketCap >= 1000000 ? (token.marketCap / 1000000).toFixed(2) + 'M' : (token.marketCap / 1000).toFixed(0) + 'K'}`;
        }
      }
    } else if (this.viewMode === 'coin' && token.ticker === this.activeTicker) {
      const mcapTopEl = document.querySelector('#coin-view-mcap-display');
      if (mcapTopEl) {
        mcapTopEl.textContent = `$${token.marketCap >= 1000000 ? (token.marketCap / 1000000).toFixed(2) + 'M' : (token.marketCap / 1000).toFixed(0) + 'K'}`;
      }
    }
  }

  getFilteredTokens(): PumpToken[] {
    let list = Object.values(this.tokens);

    // 1. Search Query
    if (this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(t => 
        t.name.toLowerCase().includes(q) || 
        t.symbol.toLowerCase().includes(q) || 
        t.ticker.toLowerCase().includes(q) ||
        t.creator.name.toLowerCase().includes(q)
      );
    }

    // 2. Category Filter
    if (this.activeCategory !== 'all') {
      list = list.filter(t => t.category === this.activeCategory);
    }

    // 3. Sub-filter tab
    if (this.activeFilter === 'volume') {
      list.sort((a, b) => b.marketCap - a.marketCap);
    } else if (this.activeFilter === 'picks') {
      list = list.filter(t => t.isPicks);
    } else if (this.activeFilter === 'gainers') {
      list.sort((a, b) => b.priceChange24h - a.priceChange24h);
    } else if (this.activeFilter === 'watchlist') {
      list = list.filter(t => this.watchlist.has(t.ticker));
    }

    return list;
  }

  launchWinnerToken(card: Artwork, author: Author): void {
    const ticker = `$${(author?.name?.split(' ')[0] || 'WIN').toUpperCase()}`;
    if (!this.tokens[ticker]) {
      this.tokens[ticker] = {
        ticker: ticker,
        symbol: (author?.name?.split(' ')[0] || 'WIN').toUpperCase(),
        name: `${author?.name || 'Tournament Winner'} Derivative`,
        contract: `WIN${Math.floor(100 + Math.random() * 900)}`,
        marketCap: 45000,
        price: 0.000045,
        priceChange24h: 120.0,
        volume24h: 14000,
        totalVolumeFormatted: '$85K',
        buysCount: 420,
        sellsCount: 110,
        holdersCount: 240,
        timeAgo: 'Just now',
        category: 'recent',
        isPicks: true,
        isTrending: true,
        creator: { name: author?.name || 'Winner', avatarEmoji: author?.avatarEmoji || '👑' },
        card: {
          id: card.id,
          prompt: card.prompt,
          image: card.image
        }
      };
    }
  }

  renderRotatingTickerHtml(): string {
    const tokensList = Object.values(this.tokens);
    const pillsHtml = tokensList.map(t => {
      const isUp = t.priceChange24h >= 0;
      return `
        <button class="ticker-token-pill" data-ticker="${t.ticker}" title="View ${t.name} ($${t.symbol}) Chart & Trade">
          <span class="ticker-pill-emblem">
            <img src="${t.card?.image || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=120&q=80'}" class="ticker-pill-img" alt="${t.ticker}" />
          </span>
          <span class="ticker-pill-symbol">${t.ticker}</span>
          <span class="ticker-pill-price">$${t.marketCap >= 1000000 ? (t.marketCap / 1000000).toFixed(2) + 'M' : (t.marketCap / 1000).toFixed(0) + 'K'}</span>
          <span class="ticker-pill-change ${isUp ? 'pos' : 'neg'}">${isUp ? '+' : ''}${t.priceChange24h}%</span>
        </button>
      `;
    }).join('');

    return `
      <div class="tournament-rotating-ticker-strip derivatives-rotating-ticker-strip">
        <div class="ticker-strip-badge rotating-ticker-label">
          <span class="ticker-live-dot"></span>
          <span>DERIVATIVES ($MC)</span>
        </div>
        <div class="ticker-marquee-track rotating-ticker-track">
          <div class="ticker-marquee-content rotating-ticker-content">
            ${pillsHtml}
            ${pillsHtml}
          </div>
        </div>
      </div>
    `;
  }

  render(container?: HTMLElement): void {
    if (container) this.mountContainer = container;
    if (!this.mountContainer) return;

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tf = urlParams.get('timeframe');
      if (tf && ['1m', '1D', '5D', '1M'].includes(tf)) {
        this.coinChartTimeframe = tf;
      }
      const st = urlParams.get('subtab');
      if (st && ['holders', 'trades'].includes(st)) {
        this.coinBottomTab = st as any;
      }
      const q = urlParams.get('q');
      if (q) {
        this.searchQuery = q;
      }
      const filter = urlParams.get('filter');
      if (filter && ['volume', 'picks', 'gainers', 'watchlist'].includes(filter)) {
        this.activeFilter = filter;
      }
    }

    if (this.viewMode === 'coin') {
      this.mountContainer.innerHTML = this.renderCoinPageView();
    } else {
      this.mountContainer.innerHTML = this.renderGridView();
    }

    this.attachHandlers();
  }

  renderGridView(): string {
    const tokens = this.getFilteredTokens();

    return `
      <div class="pump-derivatives-page-container">
        <!-- 1. Top Ticker & Search Navigation Bar -->
        <div class="pump-grid-top-bar">
          <div class="pump-brand-title">
            <span class="pump-brand-icon">🚀</span>
            <div style="display: flex; flex-direction: column;">
              <span class="pump-brand-text">DreamBees Pump Derivatives</span>
              <span style="font-size: 11.5px; color: #71767b;">Tokenized Latent Prompts • Bonding Curves • Zero Slippage Swap</span>
            </div>
          </div>

          <!-- Instant Search Box -->
          <div class="cb-search-input-wrap">
            <span class="cb-search-icon">🔍</span>
            <input
              type="text"
              class="cb-search-input"
              id="cb-search-input"
              placeholder="Search by token, symbol, prompt, or creator..."
              value="${this.searchQuery}"
              autocomplete="off"
            />
            ${this.searchQuery ? `<button class="cb-search-clear" id="btn-clear-search">✕</button>` : ''}
          </div>

          <div style="display: flex; align-items: center; gap: 8px;">
            <button class="cb-nav-action-btn" id="btn-return-tournament">
              <span>⚔️ Battle Royale</span>
            </button>
            <button class="cb-nav-action-btn" id="btn-return-rooms">
              <span>🌐 Rooms Stream</span>
            </button>
          </div>
        </div>

        <!-- 2. Continuous Rotating Header Ticker Strip -->
        ${this.renderRotatingTickerHtml()}

        <!-- 3. Sub-Navigation Filter Pills -->
        <div class="pump-filter-tabs-row">
          <div class="cb-filter-pills-group">
            <button class="cb-filter-pill ${this.activeFilter === 'volume' ? 'active' : ''}" data-filter="volume">🔥 Volume Top</button>
            <button class="cb-filter-pill ${this.activeFilter === 'picks' ? 'active' : ''}" data-filter="picks">⚡ Curated Picks</button>
            <button class="cb-filter-pill ${this.activeFilter === 'gainers' ? 'active' : ''}" data-filter="gainers">📈 Top Gainers</button>
            <button class="cb-filter-pill ${this.activeFilter === 'watchlist' ? 'active' : ''}" data-filter="watchlist">⭐ My Watchlist (${this.watchlist.size})</button>
          </div>
          <span style="font-size: 12px; color: #71767b;">Showing ${tokens.length} tokenized prompt curves</span>
        </div>

        <!-- 4. Pump.fun Card Grid Tiles -->
        <div class="pump-token-grid">
          ${tokens.map(t => {
            const isStarred = this.watchlist.has(t.ticker);
            const mcapDisplay = `$${t.marketCap >= 1000000 ? (t.marketCap / 1000000).toFixed(2) + 'M' : (t.marketCap / 1000).toFixed(0) + 'K'}`;
            return `
              <div class="pump-token-card" data-ticker="${t.ticker}">
                <div class="pump-card-thumb-wrap">
                  <img src="${t.card.image}" alt="${t.name}" class="pump-card-thumb-img" />
                  <span class="pump-card-badge">${t.ticker}</span>
                </div>
                <div class="pump-card-info-col">
                  <div class="pump-card-title-row">
                    <span class="pump-token-name-text">${t.name}</span>
                    <span class="pump-star-icon ${isStarred ? 'starred' : ''}">★</span>
                  </div>
                  <div class="pump-creator-strip">
                    <span class="pump-creator-avatar">${t.creator.avatarEmoji || '🧑'}</span>
                    <span class="pump-creator-name">by @${t.creator.name} • ${t.timeAgo || '1h ago'}</span>
                  </div>
                  <div class="pump-prompt-snippet">
                    "${t.card.prompt}"
                  </div>
                  <div class="pump-card-metrics-row">
                    <span class="pump-mcap-label">MCAP: <b class="pump-mcap-val">${mcapDisplay}</b></span>
                    <span class="pump-delta-val ${t.priceChange24h >= 0 ? 'up' : 'down'}">${t.priceChange24h >= 0 ? '+' : ''}${t.priceChange24h}%</span>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  renderCoinPageView(): string {
    const token = this.getActiveToken();
    const isStarred = this.watchlist.has(token.ticker);
    const mcapDisplay = `$${token.marketCap >= 1000000 ? (token.marketCap / 1000000).toFixed(2) + 'M' : (token.marketCap / 1000).toFixed(0) + 'K'}`;

    return `
      <div class="coin-terminal-page-container">
        <!-- 1. Dedicated Coin Page Header -->
        <div class="coin-terminal-top-header">
          <div class="coin-header-left">
            <button class="coin-back-btn" id="coin-back-to-grid-btn">
              <span>←</span>
              <span>All Tokens</span>
            </button>
            <div class="coin-header-avatar-box">
              <img src="${token.card.image}" alt="${token.name}" class="coin-header-avatar-img" />
            </div>
            <div class="coin-header-title-meta">
              <div class="coin-title-row">
                <span class="coin-title-symbol">${token.symbol}</span>
                <span class="coin-title-full">${token.name}</span>
                <span class="coin-age-badge">${token.timeAgo || '43m ago'}</span>
              </div>
              <div class="coin-contract-meta-row">
                <button class="contract-copy-chip" id="btn-copy-contract" title="Copy Contract Address">
                  <span>📋</span>
                  <span class="contract-text">${token.contract}</span>
                </button>
              </div>
            </div>
          </div>

          <div class="coin-header-right">
            <div class="coin-mcap-giant-box">
              <span class="coin-mcap-sub-label">MARKET CAP</span>
              <span class="coin-mcap-giant-val" id="coin-view-mcap-display">${mcapDisplay}</span>
            </div>
            <button class="coin-quick-buy-btn" id="btn-coin-quick-buy">
              <span>⚡</span> Quick Buy $50
            </button>
            <button class="coin-header-icon-btn ${isStarred ? 'starred' : ''}" id="btn-coin-star" title="Add to Watchlist">
              ${isStarred ? '★' : '☆'}
            </button>
            <button class="coin-header-icon-btn" id="btn-coin-share" title="Copy Canonical Terminal Permalink">
              🔗
            </button>
          </div>
        </div>

        <!-- 2. Dual Panel Terminal Layout -->
        <div class="coin-terminal-main-grid">
          <!-- Left Panel: Candlestick Chart & Order Flow -->
          <div class="coin-chart-left-panel">
            <!-- Chart Controls Bar -->
            <div class="coin-chart-toolbar">
              <div class="chart-timeframe-group">
                <button class="tf-btn ${this.coinChartTimeframe === '1m' ? 'active' : ''}" data-tf="1m">1m</button>
                <button class="tf-btn ${this.coinChartTimeframe === '1D' ? 'active' : ''}" data-tf="1D">1D</button>
                <button class="tf-btn ${this.coinChartTimeframe === '5D' ? 'active' : ''}" data-tf="5D">5D</button>
                <button class="tf-btn ${this.coinChartTimeframe === '1M' ? 'active' : ''}" data-tf="1M">1M</button>
              </div>
              <div style="display: flex; align-items: center; gap: 10px;">
                <span style="font-family: var(--font-mono); font-size: 11px; color: #10b981;">● 24h Vol: ${token.totalVolumeFormatted || '$1.14M'}</span>
                <button class="bubble-toggle-btn ${this.showBubbles ? 'active' : ''}" id="btn-toggle-bubbles">
                  <span>🫧</span> Bubbles
                </button>
              </div>
            </div>

            <!-- Candlestick / Market Cap Visualizer Canvas -->
            <div class="coin-candle-chart-stage" id="candle-chart-stage">
              ${this.renderCandleChartHtml(token)}
            </div>

            <!-- Bottom Subtabs: Holders / Trades -->
            <div class="coin-bottom-subtabs-wrap">
              <div class="coin-subtabs-header">
                <button class="coin-subtab-btn ${this.coinBottomTab === 'holders' ? 'active' : ''}" data-subtab="holders">
                  Holders (${token.holders?.length || 5})
                </button>
                <button class="coin-subtab-btn ${this.coinBottomTab === 'trades' ? 'active' : ''}" data-subtab="trades">
                  Trades (${token.recentTrades?.length || 4})
                </button>
              </div>
              <div class="coin-subtab-content-area">
                ${this.coinBottomTab === 'holders' ? this.renderHoldersTabHtml(token) : this.renderTradesTabHtml(token)}
              </div>
            </div>
          </div>

          <!-- Right Panel: Trade Execution Box -->
          <div class="coin-trade-right-panel">
            ${this.renderTradeBoxHtml(token)}
          </div>
        </div>
      </div>
    `;
  }

  renderCandleChartHtml(_token: PumpToken): string {
    return `
      <div class="synthetic-candle-graph">
        <!-- SVG Candlesticks Graphic Mock -->
        <svg class="candle-svg" viewBox="0 0 800 320" preserveAspectRatio="none">
          <defs>
            <linearGradient id="chartGlow" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#10b981" stop-opacity="0.25" />
              <stop offset="100%" stop-color="#10b981" stop-opacity="0.0" />
            </linearGradient>
          </defs>
          <path d="M 0 280 Q 200 240, 400 180 T 800 60 L 800 320 L 0 320 Z" fill="url(#chartGlow)" />
          <path d="M 0 280 Q 200 240, 400 180 T 800 60" fill="none" stroke="#10b981" stroke-width="3" />
        </svg>

        <!-- Floating Buyer Avatar Bubble Cluster (Bubblemaps style) -->
        ${this.showBubbles ? `
          <div class="floating-buyer-bubble bubble-1" style="left: 65%; top: 35%;">
            <span class="bubble-avatar">🧑‍🚀</span>
            <span class="bubble-val">+18.4M</span>
          </div>
          <div class="floating-buyer-bubble bubble-2" style="left: 78%; top: 22%;">
            <span class="bubble-avatar">💎</span>
            <span class="bubble-val">+32.1M</span>
          </div>
          <div class="floating-buyer-bubble bubble-3" style="left: 45%; top: 55%;">
            <span class="bubble-avatar">🧑</span>
            <span class="bubble-val">+14.5M (You)</span>
          </div>
        ` : ''}
      </div>
    `;
  }

  renderHoldersTabHtml(token: PumpToken): string {
    const holders = token.holders || [
      { rank: 1, address: '0xBondingCurve...99', pct: '24.0%', amount: '240.0M' },
      { rank: 2, address: 'You (0xLead...Des)', pct: '14.5%', amount: '145.0M', isSelf: true },
      { rank: 3, address: '0x99fe...33b1', pct: '6.2%', amount: '62.0M' }
    ];

    return `
      <div class="holders-table-list">
        <div class="holders-row header">
          <span>RANK</span>
          <span>HOLDER ADDRESS</span>
          <span>PERCENTAGE</span>
          <span>TOKEN AMOUNT</span>
        </div>
        ${holders.map(h => `
          <div class="holders-row ${h.isSelf ? 'is-user' : ''}">
            <span style="font-family: var(--font-mono); font-weight: 700; color: #fbbf24;">#${h.rank}</span>
            <span style="font-family: var(--font-mono); color: #fff;">${h.address} ${h.isBondingCurve ? '<span class="curve-badge">Curve</span>' : ''}</span>
            <span style="font-family: var(--font-mono); color: #10b981;">${h.pct}</span>
            <span style="font-family: var(--font-mono); color: #67e8f9;">${h.amount}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  renderTradesTabHtml(token: PumpToken): string {
    const trades = token.recentTrades || [
      { type: 'buy', amount: '$250', tokens: '1.68M', user: '0x33b1', time: '5s ago' },
      { type: 'buy', amount: '$100', tokens: '675K', user: '0x99fe', time: '14s ago' }
    ];

    return `
      <div class="trades-table-list">
        <div class="trades-row header">
          <span>TYPE</span>
          <span>AMOUNT (USD)</span>
          <span>TOKENS</span>
          <span>USER</span>
          <span>TIME</span>
        </div>
        ${trades.map(t => `
          <div class="trades-row">
            <span class="trade-type-tag ${t.type}">${t.type.toUpperCase()}</span>
            <span style="font-family: var(--font-mono); font-weight: 700; color: #fff;">${t.amount}</span>
            <span style="font-family: var(--font-mono); color: #67e8f9;">${t.tokens}</span>
            <span style="font-family: var(--font-mono); color: #94a3b8;">${t.user}</span>
            <span style="font-size: 11px; color: #64748b;">${t.time}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  renderTradeBoxHtml(token: PumpToken): string {
    const isBuy = this.coinOrderMode === 'buy';
    const balanceStr = this.walletManager?.getFormattedCashBalance
      ? this.walletManager.getFormattedCashBalance()
      : '$2,450.00';

    return `
      <div class="trade-widget-box">
        <!-- Segmented Buy / Sell Toggle -->
        <div class="trade-mode-segmented-bar">
          <button class="trade-mode-btn ${isBuy ? 'active-buy' : ''}" data-mode="buy">Buy</button>
          <button class="trade-mode-btn ${!isBuy ? 'active-sell' : ''}" data-mode="sell">Sell</button>
        </div>

        <div class="trade-inner-card">
          <div style="display: flex; justify-content: space-between; font-size: 12px; color: #94a3b8;">
            <span>Amount in USD</span>
            <span>Balance: <b>${balanceStr}</b></span>
          </div>

          <div class="trade-amount-input-wrap">
            <span class="dollar-sign">$</span>
            <input
              type="number"
              class="trade-numeric-input"
              id="trade-amount-input"
              placeholder="0.00"
              value="${this.coinOrderAmount || ''}"
              min="1"
            />
          </div>

          <!-- Preset Chips -->
          <div class="trade-preset-chips-row">
            <button class="preset-chip" data-amt="25">+$25</button>
            <button class="preset-chip" data-amt="50">+$50</button>
            <button class="preset-chip" data-amt="100">+$100</button>
            <button class="preset-chip" data-amt="250">+$250</button>
          </div>

          <!-- Execute Trade Button -->
          <button class="execute-coin-trade-btn ${isBuy ? 'buy-btn' : 'sell-btn'}" id="btn-execute-coin-trade">
            <span>${isBuy ? `Buy ${token.symbol}` : `Sell ${token.symbol}`}</span>
          </button>

          <div class="trade-stats-audit-box">
            <div class="stats-metrics-row">
              <div class="stats-metric-col">
                <span class="stat-lbl">Price change</span>
                <span class="stat-val-green">↑ ${token.priceChange24h}%</span>
              </div>
              <div class="stats-metric-col right">
                <span class="stat-lbl">Volume</span>
                <span class="stat-val-white">${token.totalVolumeFormatted || '$1.14M'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  executeCoinOrder(overrideAmt?: number): void {
    const amt = overrideAmt || this.coinOrderAmount || 50;
    const token = this.getActiveToken();
    const isBuy = this.coinOrderMode === 'buy';

    if (isBuy && this.walletManager && this.walletManager.cashBalanceUsd < amt) {
      alert(`⚠️ Insufficient wallet balance to buy $${amt} of ${token.symbol}. Please deposit funds into your wallet!`);
      this.eventBus.emit('open-wallet');
      return;
    }

    if (isBuy) {
      if (this.walletManager?.deduct) {
        this.walletManager.deduct(amt, `Bought ${Math.round(amt / token.price).toLocaleString()} ${token.symbol}`);
      }
      this.userHoldings[token.ticker] = (this.userHoldings[token.ticker] || 0) + Math.round(amt / token.price);
    } else {
      if (this.walletManager?.addFunds) {
        this.walletManager.addFunds(amt, `Sold ${token.symbol} tokens`);
      }
      this.userHoldings[token.ticker] = Math.max(0, (this.userHoldings[token.ticker] || 0) - Math.round(amt / token.price));
    }

    SoundFx.playSuccess();
    this.prestigeManager.addReputation('user', 20, `Executed swap on ${token.ticker}`);
    this.eventBus.emit('trigger-firework', { emoji: '🚀' });

    alert(`✅ Successfully swapped $${amt} for ${token.symbol} tokens!`);
    this.render();
  }

  attachHandlers(): void {
    if (!this.mountContainer) return;

    // 1. Instant Search in Grid
    const searchInput = this.mountContainer.querySelector('#cb-search-input') as HTMLInputElement | null;
    searchInput?.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      this.searchQuery = target.value;
      updateSearchParam('q', this.searchQuery ? this.searchQuery : null, false);
      this.render();
      const newInput = this.mountContainer?.querySelector('#cb-search-input') as HTMLInputElement | null;
      if (newInput) {
        newInput.focus();
        newInput.setSelectionRange(newInput.value.length, newInput.value.length);
      }
    });

    this.mountContainer.querySelector('#btn-clear-search')?.addEventListener('click', () => {
      this.searchQuery = '';
      updateSearchParam('q', null, false);
      SoundFx.playPop();
      this.render();
    });

    // 2. Filter Pills in Grid
    this.mountContainer.querySelectorAll('.cb-filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        this.activeFilter = pill.getAttribute('data-filter') || 'volume';
        SoundFx.playPop();
        updateSearchParam('filter', this.activeFilter === 'volume' ? null : this.activeFilter, false);
        this.render();
      });
    });

    // 2b. Quick Navigation Return Buttons
    this.mountContainer.querySelector('#btn-return-tournament')?.addEventListener('click', () => {
      navigateTo(ROUTES.tournament());
    });
    this.mountContainer.querySelector('#btn-return-rooms')?.addEventListener('click', () => {
      navigateTo(ROUTES.room('mainstream'));
    });

    // 3. Trending Pill Click -> Opens Dedicated Coin Page
    this.mountContainer.querySelectorAll('.cb-trending-pill-item').forEach(pill => {
      pill.addEventListener('click', () => {
        const ticker = pill.getAttribute('data-ticker');
        const search = pill.getAttribute('data-search');
        if (ticker) {
          this.activeTicker = ticker;
          this.viewMode = 'coin';
          SoundFx.playPop();
          navigateTo(ROUTES.derivativeToken(ticker));
          this.render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (search) {
          this.searchQuery = search;
          SoundFx.playPop();
          this.render();
        }
      });
    });

    // 4. Click Pump Card Tile -> Opens Dedicated Coin Page
    this.mountContainer.querySelectorAll('.pump-token-card').forEach(card => {
      card.addEventListener('click', () => {
        const ticker = card.getAttribute('data-ticker');
        if (ticker) {
          this.activeTicker = ticker;
          this.viewMode = 'coin';
          SoundFx.playPop();
          navigateTo(ROUTES.derivativeToken(ticker));
          this.render();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });

    // 5. Coin Page: Back to Grid Button
    this.mountContainer.querySelector('#coin-back-to-grid-btn')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.viewMode = 'grid';
      SoundFx.playPop();
      navigateTo(ROUTES.derivatives());
      this.render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 6. Coin Page: Copy Contract Address
    this.mountContainer.querySelector('#btn-copy-contract')?.addEventListener('click', () => {
      const token = this.getActiveToken();
      navigator.clipboard?.writeText(token.contract || 'Cj3upT');
      SoundFx.playSuccess();
      const chip = this.mountContainer?.querySelector('#btn-copy-contract');
      if (chip) {
        chip.innerHTML = `<span>✓</span> <span>Copied!</span>`;
        setTimeout(() => {
          if (chip) chip.innerHTML = `<span>📋</span> <span class="contract-text">${token.contract || 'Cj3upT'}</span>`;
        }, 1800);
      }
    });

    // 7. Coin Page: Star Watchlist Toggle
    this.mountContainer.querySelector('#btn-coin-star')?.addEventListener('click', () => {
      const token = this.getActiveToken();
      if (this.watchlist.has(token.ticker)) this.watchlist.delete(token.ticker);
      else {
        this.watchlist.add(token.ticker);
        SoundFx.playSuccess();
      }
      this.render();
    });

    // 8. Coin Page: Toggle Bubble Cluster
    this.mountContainer.querySelector('#btn-toggle-bubbles')?.addEventListener('click', () => {
      this.showBubbles = !this.showBubbles;
      this.render();
    });

    // 8b. Coin Page: Share Terminal Link Action
    this.mountContainer.querySelector('#btn-coin-share')?.addEventListener('click', () => {
      const token = this.getActiveToken();
      const cleanTicker = normalizeTicker(token.ticker);
      const canonical = `https://dreambeesai.com${ROUTES.derivativeToken(cleanTicker, { timeframe: this.coinChartTimeframe as any })}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(canonical);
        SoundFx.playSuccess();
        const toast = document.querySelector('#multiplayer-toast-container');
        if (toast) {
          const item = document.createElement('div');
          item.className = 'collab-toast active';
          item.innerHTML = `<span>🔗</span> Terminal Link Copied!`;
          toast.appendChild(item);
          setTimeout(() => item.remove(), 2500);
        }
      }
    });

    // 9. Coin Page: Timeframe Selector
    this.mountContainer.querySelectorAll('.tf-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.coinChartTimeframe = btn.getAttribute('data-tf') || '1m';
        SoundFx.playPop();
        updateSearchParam('timeframe', this.coinChartTimeframe, false);
        this.render();
      });
    });

    // 10. Coin Page: Bottom Subtabs (Holders / Trades)
    this.mountContainer.querySelectorAll('.coin-subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.coinBottomTab = (btn.getAttribute('data-subtab') as 'holders' | 'trades') || 'holders';
        SoundFx.playPop();
        updateSearchParam('subtab', this.coinBottomTab, false);
        this.render();
      });
    });

    // 11. Coin Page: Trade Mode (Buy / Sell)
    this.mountContainer.querySelectorAll('.trade-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.coinOrderMode = (btn.getAttribute('data-mode') as 'buy' | 'sell') || 'buy';
        SoundFx.playPop();
        this.render();
      });
    });

    // 12. Coin Page: Amount Input & Preset Chips
    const tradeInput = this.mountContainer.querySelector('#trade-amount-input') as HTMLInputElement | null;
    tradeInput?.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      this.coinOrderAmount = parseFloat(target.value) || 0;
      const actBtn = this.mountContainer?.querySelector('#btn-execute-coin-trade');
      const token = this.getActiveToken();
      if (actBtn) {
        actBtn.textContent = this.coinOrderAmount > 0 
          ? `Buy ${token.symbol} for $${this.coinOrderAmount} USD` 
          : `Connect wallet to trade`;
      }
    });

    this.mountContainer.querySelectorAll('.preset-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const amt = parseFloat(chip.getAttribute('data-amt') || '50');
        this.coinOrderAmount = amt;
        SoundFx.playPop();
        this.render();
      });
    });

    // 13. Coin Page: Execute Trade CTA
    this.mountContainer.querySelector('#btn-execute-coin-trade')?.addEventListener('click', () => {
      this.executeCoinOrder();
    });

    this.mountContainer.querySelector('#btn-coin-quick-buy')?.addEventListener('click', () => {
      this.executeCoinOrder(50);
    });

    // 14. Return Navigation Buttons
    this.mountContainer.querySelector('#btn-return-tournament')?.addEventListener('click', () => {
      this.eventBus.emit('open-tournament');
    });

    this.mountContainer.querySelector('#btn-return-rooms')?.addEventListener('click', () => {
      this.eventBus.emit('exit-tournament');
    });
  }
}
