/**
 * DreamBees Rooms - Watchlist Page Manager
 * Displays starred tokens, favorited artworks, and watched style rooms.
 */

import { SoundFx } from './soundFx';
import { IEventBus } from '../types/index';
import { DerivativesManager } from './derivativesManager';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';

export interface WatchedArtwork {
  id: string;
  title: string;
  prompt: string;
  image: string;
  likes: number;
  creator: string;
  rep: string;
}

export class WatchlistManager {
  eventBus: IEventBus;
  derivativesManager: DerivativesManager;
  activeTab: 'all' | 'tokens' | 'artworks';
  mountContainer: HTMLElement | null = null;

  constructor(eventBus: IEventBus, derivativesManager: DerivativesManager) {
    this.eventBus = eventBus;
    this.derivativesManager = derivativesManager;
    this.activeTab = 'all';
  }

  render(container?: HTMLElement): void {
    if (container) this.mountContainer = container;
    if (!this.mountContainer) return;

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tab = urlParams.get('tab');
      if (tab && ['all', 'tokens', 'artworks'].includes(tab)) {
        this.activeTab = tab as any;
      }
    }

    const allTokens = Object.values(this.derivativesManager?.tokens || {});
    const watchlistTokens = allTokens.filter(t => this.derivativesManager?.watchlist?.has(t.ticker));

    const watchedArtworks: WatchedArtwork[] = [
      {
        id: '101',
        title: 'Biomorphic Orchid Petals',
        prompt: 'bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil, 8k render',
        image: '/assets/biomorphic_orchid_1788289722363.jpg',
        likes: 142,
        creator: 'You',
        rep: '890 REP'
      },
      {
        id: '102',
        title: 'Iridescent Lotus Nodes',
        prompt: 'hyper-refractive lotus matrix with neural tendrils and liquid obsidian reflections',
        image: '/assets/biomorphic_lotus_1788289879985.jpg',
        likes: 98,
        creator: 'Elena Vance',
        rep: '640 REP'
      }
    ];

    this.mountContainer.innerHTML = `
      <div class="watchlist-page-wrapper">
        <!-- Watchlist Header -->
        <div class="watchlist-header-card">
          <div class="watchlist-header-left">
            <h1 class="watchlist-title">🔖 Watchlist & Bookmarks</h1>
            <p class="watchlist-subtitle">Real-time live monitoring of your starred tokens, winning coins, and saved latent artworks.</p>
          </div>
          <div class="watchlist-header-actions" style="display: flex; align-items: center; gap: 10px;">
            <button class="x-share-profile-btn" id="btn-share-watchlist" title="Copy Canonical Watchlist Permalink">
              <span>🔗 Share</span>
            </button>
            <div class="watchlist-stats-pill">
              <span class="star-icon">⭐</span>
              <span><b>${watchlistTokens.length}</b> Watched Coins</span>
            </div>
          </div>
        </div>

        <!-- Filter Sub-Tabs -->
        <div class="watchlist-tabs-bar">
          <button class="watchlist-tab ${this.activeTab === 'all' ? 'active' : ''}" data-tab="all">
            All Items (${watchlistTokens.length + watchedArtworks.length})
          </button>
          <button class="watchlist-tab ${this.activeTab === 'tokens' ? 'active' : ''}" data-tab="tokens">
            🪙 Watched Coins (${watchlistTokens.length})
          </button>
          <button class="watchlist-tab ${this.activeTab === 'artworks' ? 'active' : ''}" data-tab="artworks">
            🎨 Saved Artworks (${watchedArtworks.length})
          </button>
        </div>

        <!-- Section 1: Watched Coins -->
        ${(this.activeTab === 'all' || this.activeTab === 'tokens') ? `
          <div class="watchlist-section">
            <div class="watchlist-section-header">
              <h3>🪙 Watched Token Derivatives</h3>
              <span class="section-count">${watchlistTokens.length} active</span>
            </div>

            <div class="pump-cards-grid">
              ${watchlistTokens.map(t => {
                const mcapFormatted = t.marketCap >= 1000000 
                  ? `$${(t.marketCap / 1000000).toFixed(2)}M` 
                  : `$${(t.marketCap / 1000).toFixed(0)}K`;

                return `
                  <div class="pump-token-card" data-ticker="${t.ticker}">
                    <div class="pump-card-media-wrap">
                      <img src="${t.card.image}" class="pump-card-art-img" alt="${t.name}" />
                      <svg class="pump-sparkline-svg" viewBox="0 0 100 28" preserveAspectRatio="none">
                        <path d="M0,20 Q20,24 35,16 T70,18 T90,6 L100,10" fill="none" stroke="#4ade80" stroke-width="2.5" stroke-linecap="round" />
                      </svg>
                      <button class="watchlist-unstar-btn" data-unstar-ticker="${t.ticker}" title="Remove from watchlist">⭐</button>
                    </div>

                    <div class="pump-card-info-box">
                      <h3 class="pump-card-title">${t.name}</h3>
                      <span class="pump-card-symbol">${t.ticker}</span>

                      <div class="pump-card-mcap-row">
                        <span class="pump-mcap-val">${mcapFormatted}</span>
                        <span class="pump-mcap-label">MC</span>
                      </div>

                      <div class="pump-card-footer-row">
                        <div class="pump-creator-tag">
                          <span class="pump-creator-icon">${t.creator.avatarEmoji || '🐸'}</span>
                          <span class="pump-creator-name">${t.creator.name}</span>
                        </div>
                        <span class="pump-card-time-ago">🌱 ${t.timeAgo || '45m'}</span>
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}

              ${watchlistTokens.length === 0 ? `
                <div class="watchlist-empty-box">
                  <span>No watched coins yet. Click the ⭐ star on any token to add it here!</span>
                </div>
              ` : ''}
            </div>
          </div>
        ` : ''}

        <!-- Section 2: Saved Artworks -->
        ${(this.activeTab === 'all' || this.activeTab === 'artworks') ? `
          <div class="watchlist-section" style="margin-top: 24px;">
            <div class="watchlist-section-header">
              <h3>🎨 Saved Studio Artworks</h3>
              <span class="section-count">${watchedArtworks.length} artworks</span>
            </div>

            <div class="watchlist-art-grid">
              ${watchedArtworks.map(art => `
                <div class="watchlist-art-card">
                  <div class="watchlist-art-thumb-wrap">
                    <img src="${art.image}" class="watchlist-art-img" alt="${art.title}" />
                    <span class="watchlist-art-likes">❤️ ${art.likes}</span>
                  </div>
                  <div class="watchlist-art-meta">
                    <h4 class="art-meta-title">${art.title}</h4>
                    <p class="art-meta-prompt">"${art.prompt}"</p>
                    <div class="art-meta-footer">
                      <span class="art-creator">By <b>${art.creator}</b></span>
                      <button class="art-remix-btn" data-remix-prompt="${art.prompt}">⚡ Remix</button>
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.attachHandlers();
  }

  attachHandlers(): void {
    if (!this.mountContainer) return;

    // Filter Tabs
    this.mountContainer.querySelectorAll('.watchlist-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        this.activeTab = (tab.getAttribute('data-tab') as 'all' | 'tokens' | 'artworks') || 'all';
        SoundFx.playPop();
        updateSearchParam('tab', this.activeTab === 'all' ? null : this.activeTab, false);
        this.render();
      });
    });

    // Share Watchlist
    this.mountContainer.querySelector('#btn-share-watchlist')?.addEventListener('click', () => {
      const canonical = `https://dreambeesai.com${ROUTES.watchlist({ tab: this.activeTab === 'all' ? undefined : this.activeTab })}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(canonical);
        SoundFx.playSuccess();
        const toast = document.querySelector('#multiplayer-toast-container');
        if (toast) {
          const item = document.createElement('div');
          item.className = 'collab-toast active';
          item.innerHTML = `<span>🔗</span> Watchlist Link Copied!`;
          toast.appendChild(item);
          setTimeout(() => item.remove(), 2500);
        }
      }
    });

    // Click card -> Jump to dedicated coin page
    this.mountContainer.querySelectorAll('.pump-token-card').forEach(card => {
      card.addEventListener('click', (e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('.watchlist-unstar-btn')) return;
        const ticker = card.getAttribute('data-ticker');
        if (ticker) {
          navigateTo(ROUTES.derivativeToken(ticker));
        }
      });
    });

    // Unstar button
    this.mountContainer.querySelectorAll('.watchlist-unstar-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const ticker = btn.getAttribute('data-unstar-ticker');
        if (ticker && this.derivativesManager?.watchlist) {
          this.derivativesManager.watchlist.delete(ticker);
          SoundFx.playPop();
          this.render();
        }
      });
    });

    // Remix button
    this.mountContainer.querySelectorAll('.art-remix-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const prompt = btn.getAttribute('data-remix-prompt');
        this.eventBus.emit('exit-tournament');
        setTimeout(() => {
          const dockInput = document.querySelector('#dock-prompt-input') as HTMLInputElement | null;
          if (dockInput && prompt) {
            dockInput.value = prompt;
            dockInput.focus();
            dockInput.scrollIntoView({ behavior: 'smooth' });
          }
        }, 150);
      });
    });
  }
}
