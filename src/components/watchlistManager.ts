/**
 * DreamBees Rooms - Watchlist Page Manager
 * Displays favorited artworks and watched style rooms.
 */

import { SoundFx } from './soundFx';
import { IEventBus } from '../types/index';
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

export interface BookmarkedRoom {
  id: string;
  name: string;
  slug: string;
  theme: string;
  creator: string;
  collaborators: number;
  coverImage: string;
}

export class WatchlistManager {
  eventBus: IEventBus;
  activeTab: 'all' | 'artworks' | 'rooms';
  mountContainer: HTMLElement | null = null;

  constructor(eventBus: IEventBus) {
    this.eventBus = eventBus;
    this.activeTab = 'all';
  }

  render(container?: HTMLElement): void {
    if (container) this.mountContainer = container;
    if (!this.mountContainer) return;

    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tab = urlParams.get('tab');
      if (tab && ['all', 'artworks', 'rooms'].includes(tab)) {
        this.activeTab = tab as any;
      }
    }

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

    const bookmarkedRooms: BookmarkedRoom[] = [
      {
        id: 'room-1',
        name: 'Neo-Tokyo Cyberpunk',
        slug: 'neo-tokyo',
        theme: 'Cyberpunk & Synthwave Neon',
        creator: 'Satoshi_N',
        collaborators: 18,
        coverImage: '/assets/neo_tokyo_cyberpunk_1788289753049.jpg'
      },
      {
        id: 'room-2',
        name: 'Biomorphic Botanicals',
        slug: 'biomorphic-botanicals',
        theme: 'Organic Architecture & Flora',
        creator: 'Elena Vance',
        collaborators: 12,
        coverImage: '/assets/biomorphic_lotus_1788289879985.jpg'
      }
    ];

    const totalItems = watchedArtworks.length + bookmarkedRooms.length;

    this.mountContainer.innerHTML = `
      <div class="watchlist-page-wrapper">
        <!-- Watchlist Header -->
        <div class="watchlist-header-card">
          <div class="watchlist-header-left">
            <h1 class="watchlist-title">🔖 Watchlist & Bookmarks</h1>
            <p class="watchlist-subtitle">Real-time monitoring of your starred style rooms and saved latent studio artworks.</p>
          </div>
          <div class="watchlist-header-actions" style="display: flex; align-items: center; gap: 10px;">
            <button class="x-share-profile-btn" id="btn-share-watchlist" title="Copy Canonical Watchlist Permalink">
              <span>🔗 Share</span>
            </button>
            <div class="watchlist-stats-pill">
              <span class="star-icon">⭐</span>
              <span><b>${totalItems}</b> Bookmarks</span>
            </div>
          </div>
        </div>

        <!-- Filter Sub-Tabs -->
        <div class="watchlist-tabs-bar">
          <button class="watchlist-tab ${this.activeTab === 'all' ? 'active' : ''}" data-tab="all">
            All Items (${totalItems})
          </button>
          <button class="watchlist-tab ${this.activeTab === 'artworks' ? 'active' : ''}" data-tab="artworks">
            🎨 Saved Artworks (${watchedArtworks.length})
          </button>
          <button class="watchlist-tab ${this.activeTab === 'rooms' ? 'active' : ''}" data-tab="rooms">
            🏛️ Bookmarked Rooms (${bookmarkedRooms.length})
          </button>
        </div>

        <!-- Section 1: Saved Artworks -->
        ${(this.activeTab === 'all' || this.activeTab === 'artworks') ? `
          <div class="watchlist-section" style="margin-top: 16px;">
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

        <!-- Section 2: Bookmarked Rooms -->
        ${(this.activeTab === 'all' || this.activeTab === 'rooms') ? `
          <div class="watchlist-section" style="margin-top: 24px;">
            <div class="watchlist-section-header">
              <h3>🏛️ Bookmarked Style Rooms</h3>
              <span class="section-count">${bookmarkedRooms.length} rooms</span>
            </div>

            <div class="watchlist-art-grid">
              ${bookmarkedRooms.map(room => `
                <div class="watchlist-art-card watchlist-room-card" data-slug="${room.slug}" style="cursor: pointer;">
                  <div class="watchlist-art-thumb-wrap">
                    <img src="${room.coverImage}" class="watchlist-art-img" alt="${room.name}" />
                    <span class="watchlist-art-likes">👥 ${room.collaborators}</span>
                  </div>
                  <div class="watchlist-art-meta">
                    <h4 class="art-meta-title">${room.name}</h4>
                    <p class="art-meta-prompt">${room.theme}</p>
                    <div class="art-meta-footer">
                      <span class="art-creator">Host: <b>${room.creator}</b></span>
                      <button class="art-remix-btn room-enter-btn" data-slug="${room.slug}">Enter Room →</button>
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
        this.activeTab = (tab.getAttribute('data-tab') as 'all' | 'artworks' | 'rooms') || 'all';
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

    // Remix button
    this.mountContainer.querySelectorAll('.art-remix-btn:not(.room-enter-btn)').forEach(btn => {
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

    // Room cards / Enter Room button
    this.mountContainer.querySelectorAll('.watchlist-room-card, .room-enter-btn').forEach(elem => {
      elem.addEventListener('click', (e) => {
        const slug = elem.getAttribute('data-slug');
        if (slug) {
          e.stopPropagation();
          SoundFx.playPop();
          navigateTo(ROUTES.room(slug));
        }
      });
    });
  }
}
