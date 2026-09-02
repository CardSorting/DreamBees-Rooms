/**
 * DreamBees Rooms - Social Hierarchy & Prestige Reputation Engine
 * Manages studio reputation, curator favor, prestige hierarchy tiers, and peer endorsements.
 */

import { Author, Artwork, IEventBus } from '../types/index';
import { SoundFx } from './soundFx';

export interface PrestigeTier {
  id: string;
  name: string;
  minRep: number;
  icon: string;
  perk: string;
}

export interface PrestigeUser extends Author {
  id: string;
  rep: number;
  favorsBestowed?: number;
}

export const PRESTIGE_TIERS: PrestigeTier[] = [
  { id: 'tier-1', name: 'Novice Prompt Crafter', minRep: 0, icon: '🌱', perk: '1x Base Vote' },
  { id: 'tier-2', name: 'Resident Stylist', minRep: 150, icon: '🎨', perk: 'DNA Contributor' },
  { id: 'tier-3', name: 'Master Visualist', minRep: 350, icon: '⚡', perk: '2x S-Tier Vote Weight' },
  { id: 'tier-4', name: 'Studio Sovereign', minRep: 700, icon: '👑', perk: 'Bestow Director Favor' }
];

export class PrestigeManager {
  eventBus: IEventBus;
  users: PrestigeUser[];

  constructor(eventBus: IEventBus) {
    this.eventBus = eventBus;

    // Leaderboard state
    this.users = [
      {
        id: 'c1',
        name: 'Elena Vance',
        tag: 'elena',
        role: 'Art Director',
        avatarColor: '#a855f7',
        avatarEmoji: '⚡',
        rep: 1240,
        isSelf: false,
        favorsBestowed: 18
      },
      {
        id: 'user',
        name: 'You',
        tag: 'you',
        role: 'Lead Designer',
        avatarColor: '#06b6d4',
        avatarEmoji: '🧑',
        rep: 890,
        isSelf: true,
        favorsBestowed: 9
      },
      {
        id: 'c2',
        name: 'Kai Takahashi',
        tag: 'kai',
        role: '3D/VFX Lead',
        avatarColor: '#3b82f6',
        avatarEmoji: '🎨',
        rep: 640,
        isSelf: false,
        favorsBestowed: 6
      },
      {
        id: 'c3',
        name: 'Mira Sol',
        tag: 'mira',
        role: 'Generative Artist',
        avatarColor: '#10b981',
        avatarEmoji: '🌿',
        rep: 480,
        isSelf: false,
        favorsBestowed: 4
      },
      {
        id: 'c5',
        name: 'Ren Kuroda',
        tag: 'ren',
        role: 'Concept Lead',
        avatarColor: '#ec4899',
        avatarEmoji: '🌆',
        rep: 390,
        isSelf: false,
        favorsBestowed: 3
      }
    ];
  }

  getUser(userId = 'user'): PrestigeUser {
    return this.users.find(u => u.id === userId) || this.users[1];
  }

  getUserTier(rep: number): PrestigeTier {
    for (let i = PRESTIGE_TIERS.length - 1; i >= 0; i--) {
      if (rep >= PRESTIGE_TIERS[i].minRep) {
        return PRESTIGE_TIERS[i];
      }
    }
    return PRESTIGE_TIERS[0];
  }

  addReputation(userId: string, points: number, reason = 'Creative contribution'): void {
    const user = this.getUser(userId);
    if (!user) return;

    const oldTier = this.getUserTier(user.rep);
    user.rep += points;
    const newTier = this.getUserTier(user.rep);

    // Check level up
    if (newTier.id !== oldTier.id) {
      this.showLevelUpCelebration(user, newTier);
    }

    this.eventBus.emit('reputation-changed', { user, points, reason });
  }

  grantCuratorFavor(art: Artwork, curator: Author): void {
    if (!art) return;
    (art as any).hasCuratorFavor = true;
    (art as any).curatorFavorBy = curator.name;
    art.rankScore = (art.rankScore || 15) + 15;
    art.tier = 'S';

    // Award user reputation
    const recipientId = art.author?.isSelf ? 'user' : (art.author?.id || 'user');
    this.addReputation(recipientId, 50, `Director's Favor on #${art.id}`);

    // Play fanfare
    SoundFx.playSuccess();
    this.eventBus.emit('trigger-firework', { emoji: '👑' });

    // Show celebration banner
    this.showFavorToast(curator, art);

    // Broadcast into Side Chat
    this.eventBus.emit('incoming-peer-chat', {
      peer: curator,
      text: `👑 Bestowed the Art Director's Seal of Approval on #${art.id}! (+50 Studio Reputation)`,
      linkedArtId: art.id
    });
  }

  endorseUser(targetUserId: string, endorser: Author): void {
    const user = this.getUser(targetUserId);
    if (!user) return;

    this.addReputation(targetUserId, 25, `Endorsed by ${endorser.name}`);
    SoundFx.playSuccess();
    this.eventBus.emit('trigger-firework', { emoji: '⭐' });

    this.eventBus.emit('incoming-peer-chat', {
      peer: endorser,
      text: `⭐ Endorsed @${user.tag} for outstanding creative consistency! (+25 REP)`,
      linkedArtId: null
    });
  }

  showFavorToast(_curator: Author, _art: Artwork): void {
    // Popups removed per user request
  }

  showLevelUpCelebration(_user: PrestigeUser, _newTier: PrestigeTier): void {
    SoundFx.playSuccess();
    this.eventBus.emit('trigger-firework', { emoji: '✨' });
    // Popups removed per user request
  }

  renderLeaderboardModal(container: HTMLElement, closeModal: () => void): void {
    const sorted = [...this.users].sort((a, b) => b.rep - a.rep);
    const currentUser = this.getUser('user');
    const userTier = this.getUserTier(currentUser.rep);

    container.innerHTML = `
      <div class="modal-card leaderboard-modal-card">
        <div class="modal-header">
          <div class="modal-title-box">
            <span>🏆</span>
            <h2 class="modal-title">Studio Social Hierarchy & Favor Rankings</h2>
          </div>
          <button class="modal-close-btn">✕</button>
        </div>

        <!-- Prestige Hierarchy Tiers -->
        <div class="hierarchy-tiers-row">
          ${PRESTIGE_TIERS.map(t => `
            <div class="hierarchy-tier-chip ${t.id === userTier.id ? 'user-current-tier' : ''}">
              <span class="tier-chip-icon">${t.icon}</span>
              <span class="tier-chip-name">${t.name}</span>
              <span class="tier-chip-rep">${t.minRep}+ REP</span>
              <span class="tier-chip-perk">${t.perk}</span>
            </div>
          `).join('')}
        </div>

        <!-- Leaderboard List -->
        <div class="leaderboard-list">
          ${sorted.map((u, idx) => {
            const tier = this.getUserTier(u.rep);
            const rankClass = idx === 0 ? 'top-1' : (idx === 1 ? 'top-2' : (idx === 2 ? 'top-3' : ''));
            const isSelf = u.id === 'user';

            return `
              <div class="leaderboard-row ${isSelf ? 'is-user' : ''} ${idx === 0 ? 'rank-1' : ''}">
                <div class="leaderboard-left">
                  <span class="rank-number-badge ${rankClass}">#${idx + 1}</span>
                  <div class="leaderboard-avatar" style="background: ${u.avatarColor || '#6366f1'};">
                    ${u.avatarEmoji || '🧑'}
                  </div>
                  <div class="leaderboard-info">
                    <div class="leaderboard-name-row">
                      <span>${u.name}</span>
                      ${isSelf ? '<span style="color: var(--theme-accent); font-size: 11px;">(You)</span>' : ''}
                      <span class="leaderboard-role-tag">${u.role}</span>
                    </div>
                    <div style="font-size: 11px; color: #a5b4fc; display: flex; align-items: center; gap: 4px;">
                      <span>${tier.icon}</span>
                      <span>${tier.name}</span>
                    </div>
                  </div>
                </div>

                <div class="leaderboard-right">
                  <div class="rep-score-box">
                    <span class="rep-score-val">${u.rep} REP</span>
                    <span class="rep-tier-label">${u.favorsBestowed || 0} favors granted</span>
                  </div>

                  ${!isSelf ? `
                    <button class="endorse-peer-btn" data-user-id="${u.id}">
                      <span>⭐</span> Endorse (+25)
                    </button>
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    // Attach Handlers
    container.querySelector('.modal-close-btn')?.addEventListener('click', closeModal);
    container.querySelectorAll('.endorse-peer-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-user-id');
        if (uid) {
          this.endorseUser(uid, currentUser);
          this.renderLeaderboardModal(container, closeModal);
        }
      });
    });
  }
}
