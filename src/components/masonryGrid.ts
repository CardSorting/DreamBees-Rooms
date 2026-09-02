/**
 * DreamBees Rooms - Masonry Grid Component with Social Hierarchy, Favor Endorsement, and Tier Ranking
 */

import { Artwork, IEventBus } from '../types/index';
import { SoundFx } from './soundFx';
import { updateSearchParam } from '../lib/navigation';

export function renderMasonryGrid(
  container: HTMLElement | null,
  artworks: Artwork[],
  eventBus: IEventBus
): void {
  if (!container) return;
  container.innerHTML = '';

  artworks.forEach(art => {
    const card = createMasonryCard(art, eventBus, false);
    if (card) container.appendChild(card);
  });
}

export function prependMasonryCard(
  container: HTMLElement | null,
  art: Artwork,
  eventBus: IEventBus
): void {
  if (!container) return;
  const card = createMasonryCard(art, eventBus, true);
  if (card) {
    container.prepend(card);
  }
}

export function createMasonryCard(
  art: Artwork,
  eventBus: IEventBus,
  isNew = false
): HTMLElement {
  const card = document.createElement('div');
  const isTierS = (art.rankScore || 0) >= 20 || art.tier === 'S';
  const hasFavor = !!(art.favor || (art as any).hasCuratorFavor);

  card.className = `masonry-card ${isNew ? 'incoming-new' : ''} ${isTierS ? 'tier-s-winner' : ''} ${hasFavor ? 'has-curator-favor' : ''}`;
  card.id = `card-${art.id}`;

  const aspectClass = art.aspectClass || (art.aspectRatio ? `aspect-${art.aspectRatio.replace(':', '-')}` : 'aspect-1-1');
  const author = art.author || { name: 'Anonymous', tag: 'anon', avatarEmoji: '✨', avatarColor: '#6366f1' };
  const isFork = !!art.parentId;
  const project = art.project || 'Key Visuals';
  const rankScore = art.rankScore || (isTierS ? 24 : 12);
  const tierBadge = isTierS ? '⭐ S-Tier' : (rankScore >= 15 ? '⭐ A-Tier' : '⭐ Rank');
  const isPublished = !!(art as any).publishedToMainstream;

  card.innerHTML = `
    <div class="card-media-wrapper ${aspectClass}">
      <a href="/art/${art.id}" class="card-media-anchor" data-art-id="${art.id}">
        <img src="${art.image}" alt="${escapeHtml(art.prompt)}" class="card-image" loading="lazy" />
      </a>

      <!-- Art Director Curator Favor Seal -->
      ${hasFavor ? `
        <div class="card-favor-stamp" title="Endorsed with Art Director's Seal of Approval (+50 REP)">
          <span>👑</span> Director's Pick
        </div>
      ` : ''}

      <!-- Optional Designer Sticky Note Pin -->
      ${art.note ? `
        <div class="card-sticky-pin" title="Design Note: ${escapeHtml(art.note.text)}">
          <span>📌</span>
          <span><b>${art.note.author}:</b> "${escapeHtml(art.note.text)}"</span>
        </div>
      ` : ''}

      <!-- Hover Action Overlay -->
      <div class="card-hover-overlay">
        <!-- Card Top Bar -->
        <div class="card-top-bar">
          <div class="card-author-pill">
            <div class="author-mini-avatar" style="background: ${author.avatarColor || '#6366f1'};">
              ${author.avatarEmoji || '🧑'}
            </div>
            <span class="author-mini-name">${author.name}</span>
          </div>

          <div class="card-badges-group">
            <span class="card-project-tag" title="Project Category: ${project}">
              ${getProjectIcon(project)} ${project}
            </span>
            ${isPublished ? `
              <span class="card-published-pill" title="Published to All-Team Mainstream">🌐 Mainstream</span>
            ` : ''}
            ${isFork ? `
              <span class="card-fork-badge" data-parent-id="${art.parentId}">
                ⚡ Fork #${art.parentId}
              </span>
            ` : ''}
          </div>
        </div>

        <!-- Card Bottom Info -->
        <div class="card-bottom-info">
          <div class="card-prompt-text" title="${escapeHtml(art.prompt)}">
            "${escapeHtml(art.prompt)}"
          </div>

          ${art.tokens && art.tokens.length ? `
            <div class="card-tokens-row">
              ${art.tokens.slice(0, 3).map(t => `<span class="card-token-pill">${escapeHtml(t)}</span>`).join('')}
            </div>
          ` : ''}

          <div class="card-actions-row">
            <div style="display: flex; align-items: center; gap: 5px;">
              <button class="card-action-remix" data-art-id="${art.id}">
                <span>⚡</span> Remix
              </button>

              <!-- Publish to Mainstream Action Button -->
              <button class="card-action-publish publish-btn" data-art-id="${art.id}" title="Publish & Label for All-Team Mainstream">
                <span>🚀 Share</span>
              </button>
            </div>

            <div class="card-action-cluster">
              <!-- Bestow Favor / Endorse Action Button -->
              <button class="card-icon-btn favor-btn ${hasFavor ? 'favored' : ''}" data-art-id="${art.id}" title="Bestow Director Favor (+50 REP)">
                <span>👑</span>
              </button>

              <!-- 1-Click Tier Ranking Upvote Button -->
              <button class="card-icon-btn rank-star-btn ${art.userRanked ? 'ranked-tier' : ''}" data-art-id="${art.id}" title="Upvote Design Rank (Tier S/A)">
                <span class="tier-label-text">${tierBadge}</span>
                <span class="card-rank-score">${rankScore}</span>
              </button>

              <!-- Like Button -->
              <button class="card-icon-btn like-btn ${art.userLiked ? 'liked' : ''}" data-art-id="${art.id}">
                ❤️ <span class="card-like-count">${art.likes || 0}</span>
              </button>

              <!-- Zoom Lightbox -->
              <button class="card-icon-btn zoom-btn" title="View 4K Lightbox">
                🔍
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Attach Event Handlers
  // 1. Remix Button
  card.querySelector('.card-action-remix')?.addEventListener('click', (e) => {
    e.stopPropagation();
    eventBus.emit('dock-remix', { art });
  });

  // 2. Publish to Mainstream Button
  card.querySelector('.publish-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    eventBus.emit('open-publish-modal', { art });
  });

  // 3. Bestow Director Favor Button
  card.querySelector('.favor-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    eventBus.emit('bestow-favor', { art });
  });

  // 4. Hybrid Lightbox Modal / Standalone Permalink Navigation
  const openArtwork = (e: MouseEvent) => {
    // If Cmd/Ctrl key is held or middle click, preserve native browser new-tab behavior to /art/[id]!
    if (e.metaKey || e.ctrlKey || e.button === 1) {
      return;
    }
    e.preventDefault();
    updateSearchParam('art', String(art.id), false);
    eventBus.emit('open-modal', { modal: 'lightbox', art });
  };

  card.querySelector('.card-media-anchor')?.addEventListener('click', openArtwork as any);
  card.querySelector('.zoom-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openArtwork(e as any);
  });

  card.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target?.closest('button') && !target?.closest('a')) {
      openArtwork(e);
    }
  });

  // 5. 1-Click Rank / Tier Upvote Action
  const rankBtn = card.querySelector('.rank-star-btn') as HTMLElement | null;
  rankBtn?.addEventListener('click', function(this: HTMLElement, e: MouseEvent) {
    e.stopPropagation();
    art.userRanked = !art.userRanked;
    art.rankScore = (art.rankScore || rankScore) + (art.userRanked ? 5 : -5);

    const isNowTierS = (art.rankScore || 0) >= 20;
    art.tier = isNowTierS ? 'S' : ((art.rankScore || 0) >= 15 ? 'A' : 'B');

    this.classList.toggle('ranked-tier', art.userRanked);
    const scoreEl = this.querySelector('.card-rank-score');
    if (scoreEl) scoreEl.textContent = String(art.rankScore);
    const labelEl = this.querySelector('.tier-label-text');
    if (labelEl) labelEl.textContent = isNowTierS ? '⭐ S-Tier' : ((art.rankScore || 0) >= 15 ? '⭐ A-Tier' : '⭐ Rank');

    card.classList.toggle('tier-s-winner', isNowTierS);
    this.classList.add('reaction-bounce');
    SoundFx.playPop();

    setTimeout(() => this.classList.remove('reaction-bounce'), 300);

    // Notify side chat & award small REP for voting
    if (art.userRanked) {
      eventBus.emit('reputation-action', { userId: 'user', points: 5, reason: 'Tier ranking vote' });
      eventBus.emit('incoming-peer-chat', {
        peer: { name: 'You', tag: 'you', role: 'Lead Designer', isSelf: true, avatarColor: '#06b6d4', avatarEmoji: '🧑' },
        text: `⭐ Upvoted #${art.id} to ${art.tier}-Tier in [${project}]! (+5 REP)`,
        linkedArtId: art.id
      });
    }
  });

  // 6. Like Action
  const likeBtn = card.querySelector('.like-btn') as HTMLElement | null;
  likeBtn?.addEventListener('click', function(this: HTMLElement, e: MouseEvent) {
    e.stopPropagation();
    art.userLiked = !art.userLiked;
    art.likes = (art.likes || 0) + (art.userLiked ? 1 : -1);
    this.classList.toggle('liked', art.userLiked);
    const countEl = this.querySelector('.card-like-count');
    if (countEl) countEl.textContent = String(art.likes);
    this.classList.add('reaction-bounce');
    setTimeout(() => this.classList.remove('reaction-bounce'), 300);
  });

  return card;
}

function getProjectIcon(proj: string): string {
  if (proj === 'Key Visuals') return '🎯';
  if (proj === 'Mobile 3D') return '📱';
  if (proj === 'Social') return '✨';
  if (proj === 'R&D') return '🧪';
  return '📁';
}

function escapeHtml(str: any): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
