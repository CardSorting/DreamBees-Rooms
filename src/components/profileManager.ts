/**
 * DreamBees Rooms - Twitter / X Style User Profile Manager
 * Displays user portfolio, synthesized artworks, token holdings, and trophies.
 */

import { SoundFx } from './soundFx';
import { IEventBus } from '../types/index';
import { PrestigeManager } from './prestigeManager';
import { DerivativesManager } from './derivativesManager';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';

export class ProfileManager {
  eventBus: IEventBus;
  prestigeManager: PrestigeManager;
  derivativesManager: DerivativesManager;
  activeProfileTab: 'artworks' | 'tokens' | 'trophies' | 'likes';
  mountContainer: HTMLElement | null = null;

  constructor(eventBus: IEventBus, prestigeManager: PrestigeManager, derivativesManager: DerivativesManager) {
    this.eventBus = eventBus;
    this.prestigeManager = prestigeManager;
    this.derivativesManager = derivativesManager;
    this.activeProfileTab = 'artworks';
  }

  render(container?: HTMLElement): void {
    if (container) this.mountContainer = container;
    if (!this.mountContainer) return;

    const holdings = this.derivativesManager?.userHoldings || {};
    const tokensCatalog = this.derivativesManager?.tokens || {};

    const userTokens = Object.entries(holdings)
      .filter(([_ticker, count]) => count > 0)
      .map(([ticker, count]) => {
        const tokenData = tokensCatalog[ticker] || {
          ticker,
          symbol: ticker.replace('$', ''),
          name: `${ticker.replace('$', '')} Token`,
          price: 0.00015,
          marketCap: 150000,
          card: { image: '/assets/biomorphic_orchid_1788289722363.jpg' }
        };
        const valueUsd = Math.round(count * tokenData.price);
        return {
          ...tokenData,
          holdingsCount: count,
          valueUsd
        };
      });

    const totalPortfolioValue = userTokens.reduce((acc, t) => acc + t.valueUsd, 0);

    this.mountContainer.innerHTML = `
      <div class="x-profile-page-wrapper">
        <!-- Top Sticky Breadcrumb Bar -->
        <div class="x-profile-top-bar">
          <button class="x-profile-back-btn" id="profile-back-btn">
            <span>←</span>
          </button>
          <div class="x-profile-top-meta">
            <h2 class="x-profile-top-name">You</h2>
            <span class="x-profile-top-count">18 Synthesized Works • 890 REP</span>
          </div>
        </div>

        <!-- 1. Cover Banner -->
        <div class="x-profile-cover-banner">
          <div class="cover-gradient-layer"></div>
          <button class="x-edit-cover-btn" title="Edit Studio Banner">📷</button>
        </div>

        <!-- 2. Profile Details & Avatar Header -->
        <div class="x-profile-details-section">
          <!-- Top Row: Avatar & Edit Profile Button -->
          <div class="x-profile-avatar-row">
            <div class="x-profile-large-avatar" style="background: #0284c7;">
              <span>🧑</span>
              <span class="x-avatar-crown-badge">👑</span>
            </div>
            
            <div class="x-profile-actions">
              <button class="x-share-profile-btn" id="btn-share-profile" title="Copy Canonical Profile Link">
                <span>🔗 Share</span>
              </button>
              <button class="x-edit-profile-btn" id="btn-edit-profile">
                Edit profile
              </button>
            </div>
          </div>

          <!-- User Names & Bio -->
          <div class="x-profile-name-block">
            <div class="x-name-crown-row">
              <h1 class="x-main-name">You</h1>
              <span class="x-sovereign-tag">👑 Sovereign (#2)</span>
            </div>
            <span class="x-main-handle">@LeadDesigner</span>
          </div>

          <p class="x-profile-bio-text">
            Lead Generative Designer & Sovereign Studio Architect in <b>DreamBees Mesh</b>. Specializing in Biomorphic Latent Vectors, Liquid Obsidian Textures, and High-Velocity Battle Royale Clashes.
          </p>

          <!-- Profile Metadata Chips -->
          <div class="x-profile-meta-chips">
            <div class="x-meta-chip">
              <span>📍</span> <span>DreamBees Studio Mesh</span>
            </div>
            <div class="x-meta-chip">
              <span>🔗</span> <a href="/u/LeadDesigner" class="x-meta-link">dreambeesai.com/u/LeadDesigner</a>
            </div>
            <div class="x-meta-chip">
              <span>📅</span> <span>Joined August 2026</span>
            </div>
            <div class="x-meta-chip rep">
              <span>👑</span> <b>890 REP Favor</b>
            </div>
          </div>

          <!-- Follower & Social Counters -->
          <div class="x-profile-stats-row">
            <div class="x-stat-item">
              <b>142</b> <span>Following</span>
            </div>
            <div class="x-stat-item">
              <b>2.8K</b> <span>Followers</span>
            </div>
            <div class="x-stat-item">
              <b>$${totalPortfolioValue.toLocaleString()}</b> <span>Portfolio Value</span>
            </div>
            <div class="x-stat-item">
              <b>1.5%</b> <span>Creator Royalty Tier</span>
            </div>
          </div>
        </div>

        <!-- 3. Twitter / X Style Profile Tabs -->
        <div class="x-profile-tabs-bar">
          <button class="x-profile-tab ${this.activeProfileTab === 'artworks' ? 'active' : ''}" data-tab="artworks">
            <span>Artworks (18)</span>
            ${this.activeProfileTab === 'artworks' ? `<div class="x-tab-indicator"></div>` : ''}
          </button>
          <button class="x-profile-tab ${this.activeProfileTab === 'tokens' ? 'active' : ''}" data-tab="tokens">
            <span>Holdings & Royalties ($${totalPortfolioValue.toLocaleString()})</span>
            ${this.activeProfileTab === 'tokens' ? `<div class="x-tab-indicator"></div>` : ''}
          </button>
          <button class="x-profile-tab ${this.activeProfileTab === 'trophies' ? 'active' : ''}" data-tab="trophies">
            <span>Tournament Trophies (4 🏆)</span>
            ${this.activeProfileTab === 'trophies' ? `<div class="x-tab-indicator"></div>` : ''}
          </button>
          <button class="x-profile-tab ${this.activeProfileTab === 'likes' ? 'active' : ''}" data-tab="likes">
            <span>Likes</span>
            ${this.activeProfileTab === 'likes' ? `<div class="x-tab-indicator"></div>` : ''}
          </button>
        </div>

        <!-- 4. Dynamic Tab Content -->
        <div class="x-profile-tab-content">
          ${this.activeProfileTab === 'artworks' ? `
            <div class="profile-artworks-grid">
              <div class="profile-art-card">
                <div class="profile-art-thumb">
                  <img src="/assets/biomorphic_orchid_1788289722363.jpg" class="profile-art-img" alt="Orchid" />
                  <span class="profile-art-tag">👑 Grand Champion Seed</span>
                </div>
                <div class="profile-art-body">
                  <h4>Biomorphic Orchid Petals</h4>
                  <p class="profile-art-prompt">"bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil, 8k render"</p>
                  <div class="profile-art-footer">
                    <span>❤️ 142 Likes</span>
                    <span>⚡ 28 Remixes</span>
                    <span style="color: #10b981; font-weight: 700;">+250 REP Earned</span>
                  </div>
                </div>
              </div>

              <div class="profile-art-card">
                <div class="profile-art-thumb">
                  <img src="/assets/biomorphic_lotus_1788289879985.jpg" class="profile-art-img" alt="Lotus" />
                  <span class="profile-art-tag" style="background: #0284c7;">⚡ Semi-Finalist</span>
                </div>
                <div class="profile-art-body">
                  <h4>Quantum Cyber Flora</h4>
                  <p class="profile-art-prompt">"quantum holographic interference aura with liquid silver nodes and bioluminescent lotus"</p>
                  <div class="profile-art-footer">
                    <span>❤️ 96 Likes</span>
                    <span>⚡ 14 Remixes</span>
                    <span style="color: #10b981; font-weight: 700;">+140 REP Earned</span>
                  </div>
                </div>
              </div>
            </div>
          ` : ''}

          ${this.activeProfileTab === 'tokens' ? `
            <div class="profile-portfolio-panel">
              <div class="portfolio-hero-summary">
                <div class="portfolio-hero-col">
                  <span class="p-lbl">Total Coin Portfolio Value</span>
                  <span class="p-val">$${totalPortfolioValue.toLocaleString()} USD</span>
                </div>
                <div class="portfolio-hero-col right">
                  <span class="p-lbl">1.5% Creator Royalties Accrued</span>
                  <span class="p-val-green">+$1,450.00 USD (1,450 REP)</span>
                </div>
              </div>

              <div class="profile-holdings-list">
                <div class="holding-row header">
                  <span>Asset / Coin</span>
                  <span>Holdings</span>
                  <span>Current Price</span>
                  <span>Total Value</span>
                  <span>Action</span>
                </div>

                ${userTokens.map(t => `
                  <div class="holding-row">
                    <div class="holding-asset-identity">
                      <img src="${t.card.image}" class="holding-asset-thumb" alt="${t.name}" />
                      <div class="holding-asset-meta">
                        <span class="holding-asset-name">${t.name}</span>
                        <span class="holding-asset-symbol">${t.ticker}</span>
                      </div>
                    </div>
                    <span class="holding-count">${(t.holdingsCount || 0).toLocaleString()} ${t.symbol}</span>
                    <span class="holding-price">$${t.price.toFixed(5)}</span>
                    <span class="holding-val">$${t.valueUsd.toLocaleString()} USD</span>
                    <button class="holding-trade-btn" data-trade-ticker="${t.ticker}">Trade</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          ${this.activeProfileTab === 'trophies' ? `
            <div class="profile-trophies-grid">
              <div class="trophy-card gold">
                <span class="trophy-icon">🏆</span>
                <div class="trophy-info">
                  <h3>Grand Finals Sovereign Champion</h3>
                  <span class="trophy-sub">World Invitational Season #1 Winner • Match Won 78%</span>
                  <span class="trophy-prize">+500 REP Prize & Permanent Champion Badge</span>
                </div>
              </div>

              <div class="trophy-card cyan">
                <span class="trophy-icon">⚡</span>
                <div class="trophy-info">
                  <h3>Blitz Arena Speed Demon</h3>
                  <span class="trophy-sub">Achieved 340 APM in 5-Second Rapid Duel</span>
                  <span class="trophy-prize">+200 REP Favor Reward</span>
                </div>
              </div>

              <div class="trophy-card purple">
                <span class="trophy-icon">👑</span>
                <div class="trophy-info">
                  <h3>Studio Sovereign Rank #2</h3>
                  <span class="trophy-sub">Top 0.1% Studio Mesh Reputation Ranking</span>
                  <span class="trophy-prize">1.5% Royalty Multiplier Active</span>
                </div>
              </div>
            </div>
          ` : ''}

          ${this.activeProfileTab === 'likes' ? `
            <div class="profile-empty-state">
              <span>❤️ You have favorited 42 community seeds across DreamBees Mesh.</span>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    this.attachHandlers();
  }

  attachHandlers(): void {
    if (!this.mountContainer) return;

    // Back button
    this.mountContainer.querySelector('#profile-back-btn')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.eventBus.emit('exit-tournament');
      navigateTo(ROUTES.room('mainstream'));
    });

    // Share Profile Action
    this.mountContainer.querySelector('#btn-share-profile')?.addEventListener('click', (e) => {
      e.preventDefault();
      const canonical = `https://dreambeesai.com${ROUTES.creatorProfile('LeadDesigner', this.activeProfileTab)}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(canonical);
        SoundFx.playSuccess();
        const toast = document.querySelector('#multiplayer-toast-container');
        if (toast) {
          const item = document.createElement('div');
          item.className = 'collab-toast active';
          item.innerHTML = `<span>🔗</span> Profile Link Copied!`;
          toast.appendChild(item);
          setTimeout(() => item.remove(), 2500);
        }
      }
    });

    // Profile Tabs
    this.mountContainer.querySelectorAll('.x-profile-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const selectedTab = (tab.getAttribute('data-tab') as 'artworks' | 'tokens' | 'trophies' | 'likes') || 'artworks';
        this.activeProfileTab = selectedTab;
        SoundFx.playPop();
        updateSearchParam('tab', selectedTab);
        this.render();
      });
    });

    // Trade button on portfolio holding
    this.mountContainer.querySelectorAll('.holding-trade-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const ticker = btn.getAttribute('data-trade-ticker');
        if (ticker) {
          navigateTo(ROUTES.derivativeToken(ticker));
        }
      });
    });
  }
}
