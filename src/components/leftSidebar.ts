/**
 * DreamBees Rooms - Twitter/X Style Left Navigation Sidebar
 * 
 * Clean Primary Navigation:
 * - 🌐 Global Stream (/rooms/mainstream)
 * - ⭐ Watchlist (/watchlist)
 * - ⚔️ Battle Royale (/tournament)
 * - 👛 Wallet (/wallet)
 * - 👑 Prestige (Leaderboard Modal)
 * - 🎙️ Spaces (Live stage audio space drawer)
 * - 💬 Chat / Stage (Team drawer toggle)
 * - 👤 Profile (/profile / /u/LeadDesigner)
 * - Left-Sidebar Interactive Wallet Card Widget
 * - Bottom User Profile & Collaborator Pill
 */

import { Room, IEventBus } from '../types/index';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';

export function renderLeftSidebar(
  container: HTMLElement | null,
  room: Room | null,
  eventBus: IEventBus,
  walletManager?: any,
  currentPath = '/rooms/mainstream'
): void {
  if (!container) return;

  const currentRoomId = room?.id || 'mainstream';
  const path = currentPath || (typeof window !== 'undefined' ? window.location.pathname : '/rooms/mainstream');

  const isStreamActive = path.startsWith('/rooms') || path === '/' || path === '/stream';
  const isWatchlistActive = path.startsWith('/watchlist');
  const isBattleActive = path.startsWith('/tournament');
  const isPredictionsActive = path.startsWith('/predictions') || path.startsWith('/sportsbook') || path.startsWith('/betting');
  const isWalletActive = path.startsWith('/wallet');
  const isProfileActive = path.startsWith('/profile') || path.startsWith('/u/');

  const collaborators = room?.collaborators || [
    { name: 'Kai Takahashi', role: '3D Artist', avatarEmoji: '🧑‍🚀', avatarColor: '#6366f1', status: 'exploring', tag: 'kai' },
    { name: 'Elena Vance', role: 'Art Director', avatarEmoji: '👩‍🎨', avatarColor: '#ec4899', status: 'remixing', tag: 'elena' },
    { name: 'Vesper Nyx', role: '3D Lead', avatarEmoji: '🧑‍💻', avatarColor: '#10b981', status: 'generating', tag: 'vesper' },
    { name: 'Chloe Chen', role: 'Brand Stylist', avatarEmoji: '✨', avatarColor: '#eab308', status: 'exploring', tag: 'chloe' },
    { name: 'Ren Kuroda', role: 'Concept Lead', avatarEmoji: '🎨', avatarColor: '#06b6d4', status: 'remixing', tag: 'ren' }
  ];

  const walletState = walletManager?.getWalletState ? walletManager.getWalletState() : null;

  container.innerHTML = `
    <div class="x-sidebar-container">
      <!-- 1. Top Brand Logo & Header Row (54px Baseline) -->
      <div class="x-sidebar-top">
        <div class="x-sidebar-header">
          <a href="${ROUTES.room('mainstream')}" class="x-logo-btn" id="x-nav-brand-logo" title="DreamBees Global Public Stream">
            <span class="x-logo-icon">🐝</span>
          </a>
        </div>

        <!-- 2. Primary Navigation Links (Semantic Anchors with Full Routing) -->
        <nav class="x-nav-menu">
          <!-- 1. Global Public Stream -->
          <a href="${ROUTES.room('mainstream')}" class="x-nav-link ${isStreamActive ? 'active' : ''}" id="x-nav-global-stream" title="Global Public Stream">
            <span class="x-nav-icon">🌐</span>
            <span class="x-nav-label">Global Stream</span>
          </a>

          <!-- 2. Watchlist -->
          <a href="${ROUTES.watchlist()}" class="x-nav-link ${isWatchlistActive ? 'active' : ''}" id="x-nav-watchlist" title="Starred Coins & Saved Artworks">
            <span class="x-nav-icon">⭐</span>
            <span class="x-nav-label">Watchlist</span>
          </a>

          <!-- 3. Battle Royale -->
          <a href="${ROUTES.tournament()}" class="x-nav-link highlight-red ${isBattleActive ? 'active' : ''}" id="x-nav-battle" title="Single Elimination Battle Royale Arena">
            <span class="x-nav-icon">⚔️</span>
            <span class="x-nav-label">Battle Royale</span>
          </a>

          <!-- 4. Predictions (Live Matches) -->
          <a href="${ROUTES.predictions()}" class="x-nav-link highlight-gold ${isPredictionsActive ? 'active' : ''}" id="x-nav-predictions" title="Live Match Predictions Market">
            <span class="x-nav-icon">🔮</span>
            <span class="x-nav-label">Predictions</span>
            <span class="x-nav-badge-pill live-betting">● Live</span>
          </a>

          <!-- 5. Studio Web3 Wallet -->
          <a href="${ROUTES.wallet()}" class="x-nav-link ${isWalletActive ? 'active' : ''}" id="x-nav-wallet" title="Studio Web3 Wallet & Treasury">
            <span class="x-nav-icon">👛</span>
            <span class="x-nav-label">Wallet</span>
          </a>


          <!-- 9. User Profile -->
          <a href="${ROUTES.profile()}" class="x-nav-link ${isProfileActive ? 'active' : ''}" id="x-nav-profile" title="View Your Profile & Portfolio">
            <span class="x-nav-icon">👤</span>
            <span class="x-nav-label">Profile</span>
          </a>
        </nav>

        <!-- 3. Left-Sidebar Interactive Wallet Card Widget -->
        <div class="x-sidebar-wallet-card" id="x-sidebar-wallet-widget" title="Open Studio Web3 Wallet">
          <div class="x-wallet-balance-row">
            <span class="x-wallet-balance-label">Account wallet</span>
            <div class="x-wallet-balance-val">
              <span>Credits &amp; SOL</span>
            </div>
          </div>
          <div class="x-wallet-quick-actions">
            <a class="x-wallet-quick-btn deposit" href="/wallet" style="display:flex;align-items:center;justify-content:center;min-height:44px;white-space:nowrap;text-decoration:none">View balances</a>
          </div>
        </div>
      </div>

      <!-- 4. Bottom User Profile & Collaborators Pill (X.com Account Row Style) -->
      <div class="x-sidebar-bottom">
        <a href="${ROUTES.profile()}" class="x-account-row-pill" id="x-account-profile-btn" title="View Profile">
          <div class="x-account-left">
            <div class="x-account-avatar" style="background: #0284c7;">
              <span>🧑</span>
              <span class="x-account-crown">👑</span>
            </div>
            <div class="x-account-info">
              <span class="x-account-name">You</span>
              <span class="x-account-handle">@LeadDesigner • <b style="color: #10b981;">${collaborators.length} Live</b></span>
            </div>
          </div>
          <span class="x-account-more-icon" id="x-collaborators-dots-btn" title="Toggle Active Mesh List">•••</span>
        </a>

        <!-- Collaborators Dropup Menu -->
        <div class="x-collaborators-dropup" id="x-collaborators-dropup" style="display: none;">
          <div class="x-dropup-header">
            <span>Studio Mesh Collaborators</span>
            <span style="color: #10b981; font-size: 11px;">● ${collaborators.length} Live</span>
          </div>
          <div class="x-dropup-list">
            ${collaborators.map(c => `
              <div class="x-dropup-item">
                <div class="x-dropup-avatar" style="background: ${c.avatarColor || '#6366f1'};">
                  ${c.avatarEmoji || '🧑'}
                </div>
                <div class="x-dropup-info">
                  <span class="x-dropup-name">${c.name}</span>
                  <span class="x-dropup-role">${c.role || 'Designer'}</span>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  // Attach Navigation Event Handlers with Client-Side Smooth Routing
  const handleLinkClick = (selector: string, url: string, extraAction?: () => void) => {
    const el = container.querySelector(selector);
    el?.addEventListener('click', (e: any) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // Allow native open in new tab
      e.preventDefault();
      navigateTo(url);
      if (extraAction) extraAction();
    });
  };

  handleLinkClick('#x-nav-brand-logo', ROUTES.room('mainstream'));
  handleLinkClick('#x-nav-global-stream', ROUTES.room('mainstream'), () => {
    eventBus.emit('switch-room', { roomId: 'mainstream' });
    eventBus.emit('exit-tournament');
  });
  handleLinkClick('#x-nav-watchlist', ROUTES.watchlist());
  handleLinkClick('#x-nav-battle', ROUTES.tournament());
  handleLinkClick('#x-nav-sportsbook', ROUTES.sportsbook());
  handleLinkClick('#x-nav-wallet', ROUTES.wallet());
  handleLinkClick('#x-nav-profile', ROUTES.profile());
  handleLinkClick('#x-account-profile-btn', ROUTES.profile());



  // Wallet Card Click -> Opens full Wallet Page
  container.querySelector('#x-sidebar-wallet-widget')?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('#x-wallet-card-copy-addr') || target?.closest('#x-wallet-card-deposit-btn') || target?.closest('#x-wallet-card-send-btn')) {
      return;
    }
    navigateTo(ROUTES.wallet());
  });

  // Wallet Card Deposit Button -> Opens wallet page and deposits simulated funds
  container.querySelector('#x-wallet-card-deposit-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateTo(ROUTES.wallet({ action: 'deposit' }));
    eventBus.emit('wallet-deposit-request', { amount: 100 });
  });

  // Wallet Card Send Button -> Opens wallet page with send action
  container.querySelector('#x-wallet-card-send-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    navigateTo(ROUTES.wallet({ action: 'send' }));
  });

  // Copy Address Button
  container.querySelector('#x-wallet-card-copy-addr')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const addr = walletState?.address || '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP9';
    if (navigator.clipboard) {
      navigator.clipboard.writeText(addr);
      const textEl = container.querySelector('#x-wallet-card-addr-text');
      if (textEl) {
        const orig = textEl.textContent;
        textEl.textContent = 'Copied!';
        setTimeout(() => {
          if (textEl) textEl.textContent = orig;
        }, 1800);
      }
    }
  });

  // Dynamic balance and state synchronization via eventBus
  eventBus.on('wallet-updated', (data: any) => {
    const navBadge = container.querySelector('#x-nav-wallet-badge');
    if (navBadge && data?.cashBalanceUsd !== undefined) {
      navBadge.textContent = `$${Math.round(data.cashBalanceUsd).toLocaleString()}`;
    }
    const usdEl = container.querySelector('#x-wallet-card-usd-val');
    if (usdEl && data?.formattedBalance) {
      usdEl.textContent = data.formattedBalance;
    }
    const solEl = container.querySelector('#x-wallet-card-sol-val');
    if (solEl && data?.solBalance !== undefined) {
      solEl.textContent = `≈ ${data.solBalance} SOL`;
    }
    const provEl = container.querySelector('#x-wallet-card-provider');
    if (provEl && data?.provider) {
      provEl.textContent = data.provider;
    }
    const addrEl = container.querySelector('#x-wallet-card-addr-text');
    if (addrEl && data?.truncatedAddress) {
      addrEl.textContent = data.truncatedAddress;
    }
  });

  const dotsBtn = container.querySelector('#x-collaborators-dots-btn');
  const dropup = container.querySelector('#x-collaborators-dropup') as HTMLElement | null;

  dotsBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (dropup) {
      dropup.style.display = dropup.style.display === 'none' ? 'flex' : 'none';
    }
  });

  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest('.x-sidebar-bottom') && dropup) {
      dropup.style.display = 'none';
    }
  });
}
