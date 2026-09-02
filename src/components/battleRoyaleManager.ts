/**
 * DreamBees Rooms - High-Velocity Single Elimination Esports Battle Royale Engine
 * Features:
 * 1. High Velocity Speed Modes (⚡ 5s Blitz, 🔥 8s Rapid, ⏳ 12s Match)
 * 2. Rapid-Tap Combo Multiplier Voting (x1, x2, x3, x5 Ultra Combo) with Floating Arcade Crits
 * 3. Real-Time Room APM (Actions Per Minute) Velocity Gauge
 * 4. Speed Overclock Latent Morphing
 * 5. Continuous Rotating Derivatives Ticker Integration
 */

import { SoundFx } from './soundFx';
import { DerivativesManager } from './derivativesManager';
import { HighOctaneFx } from './highOctaneFx';
import { IEventBus, Room, Artwork, Author } from '../types/index';
import { PrestigeManager } from './prestigeManager';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';

export interface BattleChallenger {
  id: string;
  name: string;
  role: string;
  proSeed: string;
  avatarColor: string;
  avatarEmoji: string;
  tier: string;
  winRate: string;
  streak: string;
  crw: string;
  aestheticScore: string;
  tokens: string[];
  card: {
    id: string | number;
    prompt: string;
    image: string;
  };
}

export interface BattleMatch {
  id: string;
  label: string;
  playerA: BattleChallenger | null;
  playerB: BattleChallenger | null;
  votesA: number;
  votesB: number;
  poolA: number;
  poolB: number;
  oddsA: number;
  oddsB: number;
  winner: BattleChallenger | null;
  loser: BattleChallenger | null;
}

export interface BattleBracket {
  quarterFinals: BattleMatch[];
  semiFinals: BattleMatch[];
  grandFinal: BattleMatch[];
  champion: BattleChallenger | null;
}

export interface CasterFeedItem {
  speaker: string;
  tagClass: string;
  text: string;
  time: string;
}

export interface ArenaChatMessage {
  id: string;
  author: string;
  role: string;
  avatar: string;
  color: string;
  text: string;
  time: string;
}

export class BattleRoyaleManager {
  eventBus: IEventBus;
  prestigeManager: PrestigeManager;
  getCurrentRoom?: () => Room;
  derivativesManager: DerivativesManager;
  highOctaneFx: HighOctaneFx | null;

  participantsCap: number;
  activeTab: string; // 'clash' | 'bracket' | 'predictions' | 'derivatives' | 'standings'
  roundSpeed: string; // 'blitz' (5s) | 'rapid' (8s) | 'standard' (12s)
  activeRoundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
  activeMatchIndex: number;
  timeLeft: number;
  timerInterval: any;

  // High Velocity Combo & Nitro State
  comboCount: number;
  comboTimer: any;
  nitroIntervalA: any;
  nitroIntervalB: any;
  roomApm: number;
  userVotedSide: 'A' | 'B' | null;

  // Esports Multi-Caster Studio & Streaming Feed State
  activeSpeaker: string; // 'Apex' | 'Nova' | 'Chat'
  crowdHypeLevel: number;
  currentCasterQuote: string;
  casterFeed: CasterFeedItem[];
  arenaChatMessages: ArenaChatMessage[];
  bracket: BattleBracket;
  currentLeader: string | null = null;
  activePrediction: any = null;
  mountContainer: HTMLElement | null = null;

  constructor(eventBus: IEventBus, prestigeManager: PrestigeManager, getCurrentRoom?: () => Room) {
    this.eventBus = eventBus;
    this.prestigeManager = prestigeManager;
    this.getCurrentRoom = getCurrentRoom;
    this.derivativesManager = new DerivativesManager(eventBus, prestigeManager);
    this.highOctaneFx = null;

    this.participantsCap = 8;
    this.activeTab = 'clash';
    this.roundSpeed = 'blitz';
    this.activeRoundKey = 'quarterFinals';
    this.activeMatchIndex = 0;
    this.timeLeft = 5;
    this.timerInterval = null;

    // High Velocity Combo & Nitro State
    this.comboCount = 0;
    this.comboTimer = null;
    this.nitroIntervalA = null;
    this.nitroIntervalB = null;
    this.roomApm = 340;
    this.userVotedSide = null;

    // Esports Multi-Caster Studio & Streaming Feed State
    this.activeSpeaker = 'Apex';
    this.crowdHypeLevel = 92;
    this.currentCasterQuote = 'HIGH VELOCITY BLITZ ARENA ACTIVATED! Mash votes to trigger Combo Multipliers!';
    this.casterFeed = [
      { speaker: 'Apex', tagClass: 'tag-apex', text: 'DREAMBEES WORLD INVITATIONAL is LIVE! Single elimination tournament underway!', time: 'LIVE' },
      { speaker: 'Nova', tagClass: 'tag-nova', text: 'Challengers seeded with top latent loadouts! Watch the bonding curves!', time: 'LIVE' },
      { speaker: 'Chat', tagClass: 'tag-chat', text: '🔥 xX_CyberGod_Xx: MASH THAT NITRO BURST!!', time: 'LIVE' }
    ];

    // Live Esports Arena Chat State (Right Sidebar)
    this.arenaChatMessages = [
      { id: 'c1', author: 'CyberSamurai', role: 'VIP', avatar: '⚡', color: '#fbbf24', text: 'Card A prompt latent morph is insane! Overclocking now!', time: '14:30' },
      { id: 'c2', author: 'CryptoDegen_99', role: 'DEGEN', avatar: '🚀', color: '#ec4899', text: '100 REP on Kai Takahashi, bonding curve is gonna fly!', time: '14:30' },
      { id: 'c3', author: 'NovaPixel', role: 'PRO', avatar: '🎨', color: '#06b6d4', text: 'The specular polish on Card A is next level.', time: '14:31' },
      { id: 'c4', author: 'PromptQueen', role: 'MOD', avatar: '👑', color: '#10b981', text: 'HOLD NITRO! Blitz countdown is entering critical zone!', time: '14:31' }
    ];

    // Initialize 8-Player Esports Bracket Tree
    this.bracket = {
      quarterFinals: [
        {
          id: 'qf-1',
          label: 'Quarter-Final #1',
          playerA: {
            id: 'user',
            name: 'You',
            role: 'Lead Designer',
            proSeed: '👑 SEED #1',
            avatarColor: '#06b6d4',
            avatarEmoji: '🧑',
            tier: 'Studio Sovereign',
            winRate: '78%',
            streak: '🔥 4 Win Streak',
            crw: '18 / 12 / 78%',
            aestheticScore: '94/100',
            tokens: ['Vascular Veins', 'Liquid Chrome', '8k Octane'],
            card: {
              id: '101',
              prompt: 'bioluminescent orchid petals with pulsating cyan vascular veins, liquid chrome pistil, 8k render',
              image: '/assets/biomorphic_orchid_1788289722363.jpg'
            }
          },
          playerB: {
            id: 'c2',
            name: 'Kai Takahashi',
            role: '3D/VFX Lead',
            proSeed: '⚡ SEED #4',
            avatarColor: '#3b82f6',
            avatarEmoji: '🎨',
            tier: 'Master Visualist',
            winRate: '68%',
            streak: '2 Wins',
            crw: '14 / 9 / 68%',
            aestheticScore: '89/100',
            tokens: ['Cyber Lotus', 'Mercury Pool'],
            card: {
              id: '102',
              prompt: 'biomorphic cybernetic lotus floating on mercury pool, golden filaments, cyan bioluminescence',
              image: '/assets/biomorphic_lotus_1788289879985.jpg'
            }
          },
          votesA: 18,
          votesB: 12,
          poolA: 1240,
          poolB: 860,
          oddsA: 1.85,
          oddsB: 2.45,
          winner: null,
          loser: null
        },
        {
          id: 'qf-2',
          label: 'Quarter-Final #2',
          playerA: {
            id: 'c1',
            name: 'Elena Vance',
            role: 'Art Director',
            proSeed: '🔥 SEED #2',
            avatarColor: '#a855f7',
            avatarEmoji: '⚡',
            tier: 'Studio Sovereign',
            winRate: '86%',
            streak: '🔥 7 Win Streak',
            crw: '24 / 18 / 86%',
            aestheticScore: '98/100',
            tokens: ['Crystalline Lattice', 'Chromatic'],
            card: {
              id: '104',
              prompt: 'crystallized cybernetic orchid with iridescent holographic chromatic dispersion',
              image: '/assets/biomorphic_orchid_1788289722363.jpg'
            }
          },
          playerB: {
            id: 'c3',
            name: 'Mira Sol',
            role: 'Generative Artist',
            proSeed: '🌿 SEED #5',
            avatarColor: '#10b981',
            avatarEmoji: '🌿',
            tier: 'Master Visualist',
            winRate: '72%',
            streak: '3 Wins',
            crw: '16 / 11 / 72%',
            aestheticScore: '91/100',
            tokens: ['Mycelium Grid', 'Glass Tendrils'],
            card: {
              id: '103',
              prompt: 'deep void mycelium fungal web with glowing blue spores and glass vascular tendrils',
              image: '/assets/biomorphic_lotus_1788289879985.jpg'
            }
          },
          votesA: 22,
          votesB: 16,
          poolA: 1520,
          poolB: 940,
          oddsA: 1.65,
          oddsB: 2.70,
          winner: null,
          loser: null
        },
        {
          id: 'qf-3',
          label: 'Quarter-Final #3',
          playerA: {
            id: 'c5',
            name: 'Ren Kuroda',
            role: 'Concept Lead',
            proSeed: '🌆 SEED #3',
            avatarColor: '#ec4899',
            avatarEmoji: '🌆',
            tier: 'Master Visualist',
            winRate: '75%',
            streak: '4 Wins',
            crw: '15 / 10 / 75%',
            aestheticScore: '92/100',
            tokens: ['Cyber Flora', 'Neon Pistil'],
            card: {
              id: '105',
              prompt: 'cyberpunk neon tendril floral burst with dark ambient void reflections',
              image: '/assets/biomorphic_orchid_1788289722363.jpg'
            }
          },
          playerB: {
            id: 'c6',
            name: 'Vesper Nyx',
            role: 'Refractive Lead',
            proSeed: '🔮 SEED #6',
            avatarColor: '#8b5cf6',
            avatarEmoji: '🔮',
            tier: 'Resident Stylist',
            winRate: '64%',
            streak: '1 Win',
            crw: '11 / 6 / 64%',
            aestheticScore: '88/100',
            tokens: ['Prismatic Specular', 'Chrome'],
            card: {
              id: '106',
              prompt: 'prismatic refraction orchid crystal petals shining in dark water',
              image: '/assets/biomorphic_lotus_1788289879985.jpg'
            }
          },
          votesA: 15,
          votesB: 11,
          poolA: 980,
          poolB: 720,
          oddsA: 1.95,
          oddsB: 2.30,
          winner: null,
          loser: null
        },
        {
          id: 'qf-4',
          label: 'Quarter-Final #4',
          playerA: {
            id: 'c7',
            name: 'Chloe Chen',
            role: 'Brand Stylist',
            proSeed: '✨ SEED #7',
            avatarColor: '#f59e0b',
            avatarEmoji: '✨',
            tier: 'Resident Stylist',
            winRate: '70%',
            streak: '2 Wins',
            crw: '12 / 7 / 70%',
            aestheticScore: '90/100',
            tokens: ['Iridescent Veins', 'Gold Foil'],
            card: {
              id: '107',
              prompt: 'iridescent gold foil biome petal blossom on obsidian plate',
              image: '/assets/biomorphic_orchid_1788289722363.jpg'
            }
          },
          playerB: {
            id: 'c8',
            name: 'Zane Vance',
            role: 'Procedural Architect',
            proSeed: '📐 SEED #8',
            avatarColor: '#14b8a6',
            avatarEmoji: '📐',
            tier: 'Resident Stylist',
            winRate: '66%',
            streak: '2 Wins',
            crw: '10 / 5 / 66%',
            aestheticScore: '89/100',
            tokens: ['Parametric Petals', 'Octane 8k'],
            card: {
              id: '108',
              prompt: 'parametric geometric floral crystal grid with subsurface bioluminescent glow',
              image: '/assets/biomorphic_lotus_1788289879985.jpg'
            }
          },
          votesA: 14,
          votesB: 12,
          poolA: 850,
          poolB: 820,
          oddsA: 2.10,
          oddsB: 2.15,
          winner: null,
          loser: null
        }
      ],
      semiFinals: [
        {
          id: 'sf-1',
          label: 'Semi-Final #1',
          playerA: null,
          playerB: null,
          votesA: 0,
          votesB: 0,
          poolA: 1400,
          poolB: 1200,
          oddsA: 1.90,
          oddsB: 2.20,
          winner: null,
          loser: null
        },
        {
          id: 'sf-2',
          label: 'Semi-Final #2',
          playerA: null,
          playerB: null,
          votesA: 0,
          votesB: 0,
          poolA: 1300,
          poolB: 1100,
          oddsA: 1.95,
          oddsB: 2.15,
          winner: null,
          loser: null
        }
      ],
      grandFinal: [
        {
          id: 'gf-1',
          label: '👑 Grand Championship Final',
          playerA: null,
          playerB: null,
          votesA: 0,
          votesB: 0,
          poolA: 2200,
          poolB: 1800,
          oddsA: 1.85,
          oddsB: 2.35,
          winner: null,
          loser: null
        }
      ],
      champion: null
    };
  }

  getSpeedDuration(): number {
    if (this.roundSpeed === 'blitz') return 5;
    if (this.roundSpeed === 'rapid') return 8;
    return 12;
  }

  getCurrentMatch(): BattleMatch | undefined {
    const roundMatches = this.bracket[this.activeRoundKey];
    return roundMatches[this.activeMatchIndex] || roundMatches[0];
  }

  startMatchCountdown(): void {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.timeLeft = this.getSpeedDuration();
    this.comboCount = 0;
    this.activePrediction = null;

    const match = this.getCurrentMatch();
    if (match && match.playerA && match.playerB) {
      this.pushCasterCommentary('Apex', `${match.label} [${this.roundSpeed.toUpperCase()} SPEED] is LIVE! ${match.playerA.name} vs ${match.playerB.name}!`);
      setTimeout(() => {
        if (this.timeLeft > 1 && match.playerA && match.playerB) {
          this.pushCasterCommentary('Nova', `Examine ${match.playerA.name.split(' ')[0]}'s latent loadout vs ${match.playerB.name.split(' ')[0]} - this prompt battle is fierce!`);
        }
      }, 1800);
    }

    this.timerInterval = setInterval(() => {
      this.timeLeft--;

      // Simulate high-velocity live incoming votes & APM fluctuations
      const cur = this.getCurrentMatch();
      if (cur && cur.playerA && cur.playerB) {
        const randVotes = Math.floor(1 + Math.random() * 3);
        if (Math.random() > 0.3) {
          cur.votesA += randVotes;
          cur.poolA += randVotes * 10;
        } else {
          cur.votesB += randVotes;
          cur.poolB += randVotes * 10;
        }
        this.roomApm = Math.min(720, Math.max(280, this.roomApm + (Math.random() > 0.5 ? 12 : -8)));
        this.crowdHypeLevel = Math.min(100, this.crowdHypeLevel + 1);
        this.updateVoteMeterUi();

        // High-Octane Sudden Death Lightning Arc & Caster Urgency
        if (this.timeLeft === 3) {
          this.pushCasterCommentary('Apex', 'FINAL 3 SECONDS! The clash reactor is at critical mass! MASH TO THE BUZZER!');
        }

        if (this.timeLeft <= 3 && Math.abs(cur.votesA - cur.votesB) <= 5 && this.highOctaneFx && this.highOctaneFx.canvas) {
          const w = this.highOctaneFx.canvas.width;
          const h = this.highOctaneFx.canvas.height;
          this.highOctaneFx.emitLightningArc(w * 0.25, h * 0.4, w * 0.75, h * 0.4, '#fbbf24');
        }
      }

      this.updateTimerUi();

      if (this.timeLeft <= 0) {
        if (this.timerInterval) clearInterval(this.timerInterval);
        this.resolveMatchWinner();
      }
    }, 1000);
  }

  // High Velocity Rapid-Tap Combo Voting
  castVote(side: 'A' | 'B'): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;

    this.comboCount++;
    this.roomApm = Math.min(850, this.roomApm + 25);
    if (this.comboTimer) clearTimeout(this.comboTimer);

    // Reset combo if user stops tapping for 1.8s
    this.comboTimer = setTimeout(() => {
      this.comboCount = 0;
      this.updateCasterUi();
    }, 1800);

    // Calculate vote swing with combo multiplier
    let votePower = 5;
    let labelText = '+5';

    if (this.comboCount >= 10) {
      votePower = 20;
      labelText = '🔥 +20 ULTRA COMBO!';
    } else if (this.comboCount >= 6) {
      votePower = 12;
      labelText = '⚡ +12 CRIT COMBO!';
    } else if (this.comboCount >= 3) {
      votePower = 8;
      labelText = `⚡ +8 (x${this.comboCount})`;
    } else {
      labelText = `+5 (x${this.comboCount})`;
    }

    if (side === 'A') match.votesA += votePower;
    else match.votesB += votePower;

    this.crowdHypeLevel = Math.min(100, this.crowdHypeLevel + 3);

    // Audio Stimulus: Combo synth + Balatro chord
    SoundFx.playComboHit(this.comboCount);
    if (this.comboCount % 3 === 0) {
      SoundFx.playBalatroChime(this.comboCount);
    }

    // Spawn floating arcade damage/crit number over the voted card
    this.spawnFloatingCrit(side, labelText);

    // Spawn flying gold REP coin to header balance
    this.spawnFlyingCoin(votePower);

    const frame = document.querySelector(`.card-side-${side.toLowerCase()}`);
    if (frame) {
      this.spawnSparks(frame, side === 'A' ? '#06b6d4' : '#ec4899');
      const recoilClass = side === 'A' ? 'card-hit-recoil-a' : 'card-hit-recoil-b';
      frame.classList.remove('card-hit-recoil-a', 'card-hit-recoil-b');
      void (frame as HTMLElement).offsetWidth; // Trigger reflow
      frame.classList.add(recoilClass);
    }

    // Trigger High Stimulus Milestone Announcers, Overclocks, Bombs & Fever Mode
    const arenaWrapper = document.querySelector('.tournament-arena-wrapper');
    const chosen = side === 'A' ? match.playerA : match.playerB;

    if (this.comboCount === 3) {
      this.spawnComboAnnouncer('⚡ TRIPLE COMBO x3!');
      this.pushCasterCommentary('Nova', `COMBO x3! ${chosen.name.split(' ')[0]} audience momentum is skyrocketing!`);
      this.triggerScreenShake();
    } else if (this.comboCount === 4) {
      // Auto Overclock Latent Morph Surge
      this.pushCasterCommentary('Nova', `⚡ AUTO-OVERCLOCK! ${chosen.name.split(' ')[0]} latent morph surged +10 votes!`);
      this.triggerOverclock(side);
    } else if (this.comboCount === 5) {
      this.spawnComboAnnouncer('🔥 MEGA COMBO x5! FEVER MODE!');
      this.pushCasterCommentary('Apex', `🔥 MEGA COMBO x5! FEVER MODE ACTIVE IN THE ARENA!`);
      SoundFx.playSubDrop();
      this.triggerScreenShake();
      if (arenaWrapper) arenaWrapper.classList.add('fever-mode');
    } else if (this.comboCount === 8) {
      // Auto Chroma Bomb Detonation Surge
      this.pushCasterCommentary('Apex', `💣 CHROMA BOMB! Massive +12 vote blast on the clash stage!`);
      this.triggerOverdrive(side, 'bomb');
    } else if (this.comboCount === 10) {
      this.spawnComboAnnouncer('👑 GODLIKE ULTRA COMBO x10!');
      this.pushCasterCommentary('Apex', `👑 GODLIKE ULTRA COMBO x10! Unstoppable APM velocity!`);
      SoundFx.playAirhorn();
      SoundFx.playSubDrop();
      this.triggerScreenShake();
    }

    this.eventBus.emit('reputation-action', { userId: 'user', points: Math.min(20, votePower), reason: `High-Velocity Vote (Combo x${this.comboCount})` });

    this.updateVoteMeterUi();
    this.updateCasterUi();
  }

  triggerScreenShake(): void {
    const arenaWrapper = document.querySelector('.tournament-arena-wrapper');
    if (!arenaWrapper) return;
    arenaWrapper.classList.remove('arena-screen-shake');
    void (arenaWrapper as HTMLElement).offsetWidth;
    arenaWrapper.classList.add('arena-screen-shake');
    setTimeout(() => { arenaWrapper.classList.remove('arena-screen-shake'); }, 350);
  }

  spawnComboAnnouncer(text: string): void {
    const arenaWrapper = document.querySelector('.tournament-arena-wrapper');
    if (!arenaWrapper) return;

    const overlay = document.createElement('div');
    overlay.className = 'combo-announcer-overlay';
    overlay.innerHTML = `<span>⚡</span><span>${text}</span>`;
    arenaWrapper.appendChild(overlay);

    setTimeout(() => { overlay.remove(); }, 850);
  }

  spawnFlyingCoin(points: number): void {
    const coin = document.createElement('div');
    coin.className = 'flying-rep-coin';
    coin.textContent = `🪙 +${points} REP`;

    // Start near mouse or center
    coin.style.left = `${window.innerWidth / 2 + (Math.random() * 80 - 40)}px`;
    coin.style.top = `${window.innerHeight / 2 + (Math.random() * 60 - 30)}px`;

    // Fly toward header top right
    const destX = (window.innerWidth - 180) - (window.innerWidth / 2);
    const destY = 40 - (window.innerHeight / 2);

    coin.style.setProperty('--fly-x', `${destX}px`);
    coin.style.setProperty('--fly-y', `${destY}px`);

    document.body.appendChild(coin);
    SoundFx.playCoinShower();
    setTimeout(() => { coin.remove(); }, 800);
  }

  spawnSparks(element: Element | null, color = '#fbbf24'): void {
    if (!element) return;
    for (let i = 0; i < 8; i++) {
      const spark = document.createElement('div');
      spark.className = 'micro-spark-particle';
      spark.style.background = color;
      spark.style.boxShadow = `0 0 8px ${color}`;

      const angle = (i / 8) * (Math.PI * 2) + (Math.random() * 0.4);
      const distance = 20 + Math.random() * 30;
      const dx = `${Math.cos(angle) * distance}px`;
      const dy = `${Math.sin(angle) * distance}px`;

      spark.style.setProperty('--dx', dx);
      spark.style.setProperty('--dy', dy);
      spark.style.left = `${45 + (Math.random() * 10)}%`;
      spark.style.top = `${45 + (Math.random() * 10)}%`;

      element.appendChild(spark);
      setTimeout(() => { spark.remove(); }, 600);
    }
  }

  spawnFloatingCrit(side: 'A' | 'B', text: string): void {
    const cardFrame = document.querySelector(`.card-side-${side.toLowerCase()}`);
    if (!cardFrame) return;

    const critEl = document.createElement('div');
    critEl.className = 'floating-vote-crit';
    critEl.textContent = text;
    const randOffset = (Math.random() * 40 - 20).toFixed(0);
    critEl.style.transform = `translate(calc(-50% + ${randOffset}px), -50%)`;
    cardFrame.appendChild(critEl);

    setTimeout(() => { critEl.remove(); }, 750);
  }

  triggerOverclock(side: 'A' | 'B'): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;

    const swingVotes = 10;

    if (side === 'A') match.votesA += swingVotes;
    else match.votesB += swingVotes;

    SoundFx.playOverclock();
    SoundFx.playSubDrop();
    this.triggerScreenShake();
    this.spawnFloatingCrit(side, '⚡ +10 OVERCLOCK!');
    this.spawnFlyingCoin(15);
    this.eventBus.emit('trigger-firework', { emoji: '⚡' });

    this.updateVoteMeterUi();
    this.updateCasterUi();
  }

  triggerOverdrive(side: 'A' | 'B', _powerUpType: string): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;

    const swingVotes = 12;
    const label = 'Chroma Bomb 💣';

    if (side === 'A') match.votesA += swingVotes;
    else match.votesB += swingVotes;

    this.crowdHypeLevel = 100;
    SoundFx.playAirhorn();
    SoundFx.playSubDrop();
    this.triggerScreenShake();
    this.spawnFloatingCrit(side, `💥 +${swingVotes} ${label}`);
    this.spawnFlyingCoin(20);
    this.eventBus.emit('trigger-firework', { emoji: '💥' });

    this.updateVoteMeterUi();
    this.updateCasterUi();
  }

  resolveMatchWinner(): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;

    const isAWinner = match.votesA >= match.votesB;
    match.winner = isAWinner ? match.playerA : match.playerB;
    match.loser = isAWinner ? match.playerB : match.playerA;

    this.pushCasterCommentary('Apex', `BUZZER SOUNDS! ${match.winner.name} takes the match with ${Math.max(match.votesA, match.votesB)} votes and advances!`);
    this.pushCasterCommentary('Nova', `${match.winner.name}'s winner card is now live on the Pump.fun Derivatives Bonding Curve!`);
    setTimeout(() => {
      this.pushCasterCommentary('Chat', `🔥 xX_DegenWhale_Xx: APEING REP INTO THE NEW WINNER TICKER! 🚀`);
    }, 1200);

    // Launch / pump winning card's token on Pump.fun style derivatives bonding curve
    this.derivativesManager.launchWinnerToken(match.winner.card as unknown as Artwork, match.winner as unknown as Author);

    this.advanceBracketNode(match);
  }

  advanceBracketNode(currentMatch: BattleMatch): void {
    if (this.activeRoundKey === 'quarterFinals') {
      if (this.activeMatchIndex === 0) this.bracket.semiFinals[0].playerA = currentMatch.winner;
      else if (this.activeMatchIndex === 1) this.bracket.semiFinals[0].playerB = currentMatch.winner;
      else if (this.activeMatchIndex === 2) this.bracket.semiFinals[1].playerA = currentMatch.winner;
      else if (this.activeMatchIndex === 3) this.bracket.semiFinals[1].playerB = currentMatch.winner;

      if (this.activeMatchIndex < 3) {
        this.activeMatchIndex++;
        this.startMatchCountdown();
        this.render();
      } else {
        this.activeRoundKey = 'semiFinals';
        this.activeMatchIndex = 0;
        this.startMatchCountdown();
        this.render();
      }
    } else if (this.activeRoundKey === 'semiFinals') {
      if (this.activeMatchIndex === 0) this.bracket.grandFinal[0].playerA = currentMatch.winner;
      else if (this.activeMatchIndex === 1) this.bracket.grandFinal[0].playerB = currentMatch.winner;

      if (this.activeMatchIndex < 1) {
        this.activeMatchIndex++;
        this.startMatchCountdown();
        this.render();
      } else {
        this.activeRoundKey = 'grandFinal';
        this.activeMatchIndex = 0;
        this.startMatchCountdown();
        this.render();
      }
    } else if (this.activeRoundKey === 'grandFinal' && currentMatch.winner) {
      this.bracket.champion = currentMatch.winner;
      this.prestigeManager?.addReputation(currentMatch.winner.id, 150, 'Single Elimination Tournament Champion');

      this.currentCasterQuote = `🎙️ [Caster Desk]: "👑 WE HAVE A CHAMPION! ${currentMatch.winner.name} claims the World Invitational Trophy and crowns the room key visual!"`;

      this.eventBus.emit('incoming-peer-chat', {
        peer: { name: 'Tournament Arena', tag: 'arena', role: 'Host', avatarColor: '#ef4444', avatarEmoji: '👑' },
        text: `👑 TOURNAMENT CHAMPION CROWNED: ${currentMatch.winner.name} won the Single Elimination Battle Royale! (+150 REP)`,
        linkedArtId: currentMatch.winner.card.id
      });

      this.render();
    }
  }

  openSubmitArtworkModal(): void {
    const room = this.getCurrentRoom ? this.getCurrentRoom() : null;
    const artworks = room && room.artworks ? room.artworks : [];

    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;

    modalRoot.innerHTML = '';
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    backdrop.innerHTML = `
      <div class="modal-card submit-art-modal-card">
        <div class="modal-header">
          <div class="modal-title-box">
            <span>🛡️</span>
            <h2 class="modal-title">Submit Artwork to Tournament Bracket</h2>
          </div>
          <button class="modal-close-btn">✕</button>
        </div>

        <div style="padding: 12px 16px; font-size: 12.5px; color: var(--text-secondary); border-bottom: 1px solid var(--border-subtle);">
          Select which artwork from your studio to seed into Quarter-Finals Match #1:
        </div>

        <div class="submit-art-grid">
          ${artworks.map((art, idx) => `
            <div class="submit-art-option ${idx === 0 ? 'selected' : ''}" data-art-id="${art.id}">
              <img src="${art.image}" alt="Option" class="submit-art-img" />
            </div>
          `).join('')}
        </div>

        <div class="modal-footer" style="padding: 14px 16px; display: flex; justify-content: flex-end; gap: 10px;">
          <button class="modal-secondary-btn" id="btn-cancel-submit">Cancel</button>
          <button class="modal-primary-btn" id="btn-confirm-submit">
            <span>🛡️</span> Lock In & Enter Bracket
          </button>
        </div>
      </div>
    `;

    modalRoot.appendChild(backdrop);

    let selectedArt = artworks[0];
    backdrop.querySelectorAll('.submit-art-option').forEach(opt => {
      opt.addEventListener('click', () => {
        backdrop.querySelectorAll('.submit-art-option').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');
        const artId = opt.getAttribute('data-art-id');
        selectedArt = artworks.find(a => String(a.id) === artId) || selectedArt;
      });
    });

    const closeModal = () => { modalRoot.innerHTML = ''; };
    backdrop.querySelector('.modal-close-btn')?.addEventListener('click', closeModal);
    backdrop.querySelector('#btn-cancel-submit')?.addEventListener('click', closeModal);

    backdrop.querySelector('#btn-confirm-submit')?.addEventListener('click', () => {
      if (selectedArt && this.bracket.quarterFinals[0].playerA) {
        this.bracket.quarterFinals[0].playerA.card = {
          id: selectedArt.id,
          prompt: selectedArt.prompt,
          image: selectedArt.image
        };
        SoundFx.playSuccess();
        this.eventBus.emit('trigger-firework', { emoji: '🛡️' });
        this.render();
      }
      closeModal();
    });
  }

  updateTimerUi(): void {
    const timerVal = document.getElementById('battle-timer-seconds');
    const timerBox = document.querySelector('.battle-timer-box');

    if (timerVal) {
      timerVal.textContent = `00:0${Math.max(0, this.timeLeft)}`;
    }
    if (timerBox) {
      if (this.timeLeft <= 3 && this.timeLeft > 0) {
        timerBox.classList.add('urgent');
      } else {
        timerBox.classList.remove('urgent');
      }
    }
  }

  pushCasterCommentary(speaker: string, text: string): void {
    const tagClass = speaker === 'Apex' ? 'tag-apex' : (speaker === 'Nova' ? 'tag-nova' : 'tag-chat');
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

    this.activeSpeaker = speaker;
    this.casterFeed.unshift({ speaker, tagClass, text, time: timeStr });
    if (this.casterFeed.length > 10) this.casterFeed.pop();

    SoundFx.playCasterRadio();
    this.updateCasterUi();
  }

  renderCasterFeedHtml(): string {
    return this.casterFeed.map(item => `
      <div class="caster-stream-line">
        <span class="caster-time-badge">${item.time}</span>
        <span class="stream-tag ${item.tagClass}">[${item.speaker.toUpperCase()}]</span>
        <span class="stream-text">${item.text}</span>
      </div>
    `).join('');
  }

  updateCasterUi(): void {
    const feedEl = document.getElementById('caster-feed-stream');
    if (feedEl) feedEl.innerHTML = this.renderCasterFeedHtml();

    const pillApex = document.getElementById('speaker-pill-apex');
    const pillNova = document.getElementById('speaker-pill-nova');

    if (pillApex && pillNova) {
      if (this.activeSpeaker === 'Apex') {
        pillApex.classList.add('active-speaker');
        pillNova.classList.remove('active-speaker');
      } else if (this.activeSpeaker === 'Nova') {
        pillNova.classList.add('active-speaker');
        pillApex.classList.remove('active-speaker');
      }
    }

    const comboEl = document.getElementById('vote-combo-val');
    if (comboEl) {
      if (this.comboCount >= 2) {
        comboEl.style.display = 'inline-flex';
        comboEl.textContent = `⚡ COMBO x${this.comboCount}!`;
      } else {
        comboEl.style.display = 'none';
      }
    }
  }

  renderArenaChatHtml(): string {
    return this.arenaChatMessages.map(msg => `
      <div class="arena-chat-msg-row">
        <div class="chat-msg-avatar" style="background: ${msg.color || '#3b82f6'};">
          ${msg.avatar || '🧑'}
        </div>
        <div class="chat-msg-content">
          <div class="chat-msg-header">
            <span class="chat-msg-author" style="color: ${msg.color || '#ffffff'};">${msg.author}</span>
            <span class="chat-role-badge role-${msg.role.toLowerCase()}">${msg.role}</span>
            <span class="chat-msg-time">${msg.time}</span>
          </div>
          <span class="chat-msg-text">${msg.text}</span>
        </div>
      </div>
    `).join('');
  }

  sendUserChatMessage(text: string): void {
    if (!text || !text.trim()) return;
    const cleanText = text.trim();
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    this.arenaChatMessages.push({
      id: `usr-${Date.now()}`,
      author: 'You',
      role: 'YOU',
      avatar: '🧑',
      color: '#38bdf8',
      text: cleanText,
      time: timeStr
    });
    if (this.arenaChatMessages.length > 25) this.arenaChatMessages.shift();

    SoundFx.playPop();
    this.updateArenaChatUi();

    // Occasional simulated audience response
    setTimeout(() => {
      const peers = [
        { author: 'ApexLegend', role: 'PRO', avatar: '⚡', color: '#fbbf24', text: `🔥 Big momentum call @You!` },
        { author: 'TokenSniper', role: 'DEGEN', avatar: '🚀', color: '#ec4899', text: `Watching that bonding curve pump!` },
        { author: 'ArtMatrix', role: 'VIP', avatar: '💎', color: '#10b981', text: `That latent prompt composition is legendary!` }
      ];
      const peer = peers[Math.floor(Math.random() * peers.length)];
      this.arenaChatMessages.push({
        id: `peer-${Date.now()}`,
        author: peer.author,
        role: peer.role,
        avatar: peer.avatar,
        color: peer.color,
        text: peer.text,
        time: timeStr
      });
      if (this.arenaChatMessages.length > 25) this.arenaChatMessages.shift();
      this.updateArenaChatUi();
    }, 1400);
  }

  updateArenaChatUi(): void {
    const streamBox = document.getElementById('arena-chat-stream-box');
    if (streamBox) {
      streamBox.innerHTML = this.renderArenaChatHtml();
      streamBox.scrollTop = streamBox.scrollHeight;
    }
  }

  updateVoteMeterUi(): void {
    const match = this.getCurrentMatch();
    if (!match) return;

    const total = (match.votesA || 0) + (match.votesB || 0);
    const pctA = total > 0 ? Math.round((match.votesA / total) * 100) : 50;
    const pctB = 100 - pctA;
    const newLeader = match.votesA > match.votesB ? 'A' : (match.votesB > match.votesA ? 'B' : 'TIE');
    if (this.currentLeader && this.currentLeader !== 'TIE' && newLeader !== 'TIE' && this.currentLeader !== newLeader) {
      // Trigger dramatic Lead Change flash and fanfare
      const tugBar = document.getElementById('main-battle-tug-bar');
      if (tugBar) {
        tugBar.classList.remove('lead-change-flash');
        void tugBar.offsetWidth;
        tugBar.classList.add('lead-change-flash');
      }
      SoundFx.playLeadTakeover();
      this.triggerScreenShake();
      const leaderPlayer = newLeader === 'A' ? match.playerA : match.playerB;
      if (leaderPlayer) {
        this.spawnComboAnnouncer(`⚡ ${leaderPlayer.name.toUpperCase()} TOOK THE LEAD!`);
      }
    }
    this.currentLeader = newLeader;

    const fillA = document.getElementById('battle-fill-a');
    const fillB = document.getElementById('battle-fill-b');
    const spark = document.getElementById('tug-collision-spark');
    const labelA = document.getElementById('battle-pct-label-a');
    const labelB = document.getElementById('battle-pct-label-b');

    if (fillA) {
      fillA.style.width = `${pctA}%`;
      if (pctA >= 70) fillA.classList.add('domination-mode');
      else fillA.classList.remove('domination-mode');
    }
    if (fillB) {
      fillB.style.width = `${pctB}%`;
      if (pctB >= 70) fillB.classList.add('domination-mode');
      else fillB.classList.remove('domination-mode');
    }
    if (spark) spark.style.left = `${pctA}%`;
    if (labelA) labelA.textContent = `${pctA}% (${match.votesA} votes)`;
    if (labelB) labelB.textContent = `${pctB}% (${match.votesB} votes)`;

    const vortexArrow = document.getElementById('tug-vortex-arrow');
    if (vortexArrow) {
      vortexArrow.textContent = match.votesA > match.votesB ? '➔' : (match.votesB > match.votesA ? '⬅' : '⚡');
    }

    const podOddsA = document.getElementById('pod-odds-a');
    const podOddsB = document.getElementById('pod-odds-b');
    const podPayoutA = document.getElementById('pod-payout-a');
    const podPayoutB = document.getElementById('pod-payout-b');
    const podSurgeA = document.getElementById('pod-surge-badge-a');
    const podSurgeB = document.getElementById('pod-surge-badge-b');

    if (podOddsA) podOddsA.textContent = `${pctA}% Win Odds`;
    if (podOddsB) podOddsB.textContent = `${pctB}% Win Odds`;
    if (podPayoutA) podPayoutA.textContent = `🎯 ${(100 / Math.max(1, pctA)).toFixed(1)}x Payout`;
    if (podPayoutB) podPayoutB.textContent = `🎯 ${(100 / Math.max(1, pctB)).toFixed(1)}x Payout`;
    if (podSurgeA) podSurgeA.textContent = `📈 +${Math.round(pctA * 0.25 + 5)}%`;
    if (podSurgeB) podSurgeB.textContent = `📈 +${Math.round(pctB * 0.25 + 5)}%`;

    // Update leading card on-fire flame aura
    const cardA = document.querySelector('.card-side-a');
    const cardB = document.querySelector('.card-side-b');
    if (cardA && cardB) {
      if (match.votesA >= match.votesB) {
        cardA.classList.add('leading-card-aura');
        cardB.classList.remove('leading-card-aura');
      } else {
        cardB.classList.add('leading-card-aura');
        cardA.classList.remove('leading-card-aura');
      }
    }
  }

  render(container?: HTMLElement): void {
    if (container) this.mountContainer = container;
    if (!this.mountContainer) return;

    const match = this.getCurrentMatch();

    this.mountContainer.innerHTML = `
      <div class="tournament-arena-wrapper">
        <!-- 1. Tournament Top Header -->
        <div class="tournament-top-bar">
          <div class="tournament-title-group">
            <span class="tournament-logo-icon">⚔️</span>
            <div style="display: flex; flex-direction: column; gap: 2px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span class="tournament-title-text">Creative Esports Championship Arena</span>
                <span class="vote-combo-badge" id="vote-combo-val" style="display: ${this.comboCount >= 2 ? 'inline-flex' : 'none'};">
                  ⚡ COMBO x${this.comboCount}!
                </span>
              </div>
              <span style="font-size: 11.5px; color: var(--text-secondary);">8 Seeded Pro Visualists • Rapid-Tap Combo Multipliers • High-Frequency Trading</span>
            </div>
          </div>

          <div class="tournament-actions-group">
            <!-- Velocity Speed Mode Selector -->
            <div class="velocity-speed-shelf">
              <button class="velocity-speed-btn ${this.roundSpeed === 'blitz' ? 'active' : ''}" data-speed="blitz" title="5-Second Blitz Rounds">⚡ 5s Blitz</button>
              <button class="velocity-speed-btn ${this.roundSpeed === 'rapid' ? 'active' : ''}" data-speed="rapid" title="8-Second Rapid Rounds">🔥 8s Rapid</button>
              <button class="velocity-speed-btn ${this.roundSpeed === 'standard' ? 'active' : ''}" data-speed="standard" title="12-Second Standard Match">⏳ 12s Match</button>
            </div>

            <button class="tournament-submit-art-btn" id="btn-submit-artwork">
              <span>🛡️</span> Submit My Artwork
            </button>
            <span class="tournament-round-pill">${match?.label || 'Match Active'}</span>
            <button class="tournament-exit-btn" id="tournament-exit-btn">
              ✕ Exit Arena
            </button>
          </div>
        </div>

        <!-- 3. Continuous Rotating Derivatives Ticker (DexScreener / Pump.fun Style) -->
        ${this.derivativesManager.renderRotatingTickerHtml()}

        <!-- 4. Tournament Sub-Navigation Tabs Bar (Page Switcher) -->
        <div class="tournament-nav-tabs-bar">
          <button class="tournament-nav-tab ${this.activeTab === 'clash' ? 'active' : ''}" data-tab="clash">
            <span class="tournament-tab-live-dot"></span>
            <span>⚔️ Live Match Clash</span>
          </button>
          <button class="tournament-nav-tab ${this.activeTab === 'bracket' ? 'active' : ''}" data-tab="bracket">
            <span>🛡️ Bracket Tree (8 Seeded)</span>
          </button>
          <button class="tournament-nav-tab ${this.activeTab === 'standings' ? 'active' : ''}" data-tab="standings">
            <span>👑 Pro Standings & MVPs</span>
          </button>
          <button class="tournament-nav-tab share-tournament-tab-btn" id="btn-share-tournament" title="Copy Canonical Tournament Permalink">
            <span>🔗 Share Arena</span>
          </button>
          <button class="tournament-nav-tab launch-derivatives-tab-btn" id="btn-jump-to-derivatives" title="Open Dedicated Pump Derivatives Trading Exchange Page">
            <span>🚀 Open Pump Derivatives Page ($MC) ➔</span>
          </button>
        </div>

        <!-- 5. Dynamic Page Content Body -->
        <div class="tournament-page-body">
          ${this.renderActivePageContent(match)}
        </div>
      </div>
    `;

    this.attachCommonHandlers();
  }

  renderActivePageContent(match?: BattleMatch): string {
    if (this.activeTab === 'clash') return this.renderMatchClashPage(match);
    if (this.activeTab === 'bracket') return this.renderBracketPage();
    if (this.activeTab === 'standings') return this.renderStandingsPage();
    return this.renderMatchClashPage(match);
  }

  // Page 1: Live Match Clash
  renderMatchClashPage(match?: BattleMatch): string {
    const playerA = match?.playerA;
    const playerB = match?.playerB;
    const isReadyMatch = playerA && playerB;

    const totalVotes = match ? (match.votesA + match.votesB) : 0;
    const pctA = totalVotes > 0 && match ? Math.round((match.votesA / totalVotes) * 100) : 50;
    const pctB = 100 - pctA;
    const hasWinner = !!match?.winner;

    return `
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <!-- Multi-Caster Studio Desk & Streaming Play-by-Play Feed -->
        <div class="esports-broadcast-subbar">
          <div class="caster-desk-hud">
            <div class="caster-desk-top-row">
              <div class="caster-duo-speakers">
                <div class="caster-speaker-pill ${this.activeSpeaker === 'Apex' ? 'active-speaker' : ''}" id="speaker-pill-apex">
                  <span>🎙️ Apex</span>
                  <div class="caster-wave-eq">
                    <div class="caster-wave-bar"></div>
                    <div class="caster-wave-bar"></div>
                    <div class="caster-wave-bar"></div>
                    <div class="caster-wave-bar"></div>
                  </div>
                </div>

                <div class="caster-speaker-pill speaker-nova ${this.activeSpeaker === 'Nova' ? 'active-speaker' : ''}" id="speaker-pill-nova">
                  <span>🎧 Nova</span>
                  <div class="caster-wave-eq">
                    <div class="caster-wave-bar" style="background: #38bdf8;"></div>
                    <div class="caster-wave-bar" style="background: #38bdf8;"></div>
                    <div class="caster-wave-bar" style="background: #38bdf8;"></div>
                    <div class="caster-wave-bar" style="background: #38bdf8;"></div>
                  </div>
                </div>
              </div>

              <div class="caster-on-air-badge">
                <span class="caster-on-air-dot"></span>
                <span>ON AIR</span>
              </div>
            </div>

            <!-- Streaming Play-by-Play Feed -->
            <div class="caster-feed-stream" id="caster-feed-stream">
              ${this.renderCasterFeedHtml()}
            </div>
          </div>
        </div>

        ${isReadyMatch && playerA && playerB ? `
          <div class="battle-royale-main-grid">
            <!-- MAIN CLASH ARENA STAGE (Left / Center) -->
            <div class="battle-arena-center">
              <div class="battle-top-status-bar">
                <div class="battle-timer-box">
                  <span class="battle-timer-pulse"></span>
                  <span>${hasWinner && match?.winner ? `🏆 Round Winner: ${match.winner.name}!` : `Blitz Countdown: <span id="battle-timer-seconds">00:0${this.timeLeft}</span>`}</span>
                </div>

                <div class="battle-vote-meter-wrap">
                  <div class="battle-vote-labels-row">
                    <span class="vote-pct-a" id="battle-pct-label-a">${pctA}% (${match.votesA} votes)</span>
                    <span class="vote-pct-b" id="battle-pct-label-b">${pctB}% (${match.votesB} votes)</span>
                  </div>
                  <div class="battle-tug-bar" id="main-battle-tug-bar">
                    <div class="tug-notch-marker tug-notch-25"></div>
                    <div class="tug-notch-marker tug-notch-50"></div>
                    <div class="tug-notch-marker tug-notch-75"></div>

                    <div class="battle-tug-fill-a ${pctA >= 70 ? 'domination-mode' : ''}" id="battle-fill-a" style="width: ${pctA}%;"></div>
                    <div class="tug-collision-spark" id="tug-collision-spark" style="left: ${pctA}%;">
                      <span id="tug-vortex-arrow" style="font-size: 10px; color: #1e1f24; font-weight: 900;">⚡</span>
                    </div>
                    <div class="battle-tug-fill-b ${pctB >= 70 ? 'domination-mode' : ''}" id="battle-fill-b" style="width: ${pctB}%;"></div>
                  </div>
                </div>
              </div>

              <!-- A/B Cards Versus Display with High-Octane Canvas Layer -->
              <div class="battle-cards-stage" style="position: relative;">
                <canvas class="high-octane-fx-canvas" id="high-octane-canvas"></canvas>

                <!-- Card A Column with Dedicated Vote Pod -->
                <div class="battle-card-col" id="col-card-a">
                  <div class="battle-card-frame card-side-a ${(match.votesA >= match.votesB) ? 'leading-card-aura' : ''} ${this.userVotedSide === 'A' ? 'user-voted' : ''}" id="interactive-card-a" title="Click or mash to vote for ${playerA.name}">
                    <img src="${playerA.card.image}" alt="Card A" class="battle-card-img" />
                  </div>
                  <div class="battle-card-prompt-banner">
                    "${playerA.card.prompt}"
                  </div>

                  <!-- Dedicated Vote Pod for Challenger A -->
                  <div class="dedicated-vote-pod side-a">
                    <div class="vote-pod-odds-strip">
                      <span class="vote-pod-odds-val" id="pod-odds-a" style="color: #06b6d4;">${pctA}% Win Odds</span>
                      <span class="vote-pod-payout" id="pod-payout-a">🎯 ${(100 / Math.max(1, pctA)).toFixed(1)}x Payout</span>
                    </div>

                    <button class="dual-mash-vote-btn btn-side-a" id="btn-vote-a" ${hasWinner ? 'disabled' : ''} title="Tap to Rapid-Mash • Hold for 60fps Nitro Laser">
                      <span class="btn-mash-icon">⚡</span>
                      <div class="btn-mash-text-col">
                        <span class="btn-mash-primary">VOTE ${playerA.name.split(' ')[0].toUpperCase()}</span>
                        <span class="btn-mash-sub">Tap to Mash • Hold Nitro</span>
                      </div>
                      <span class="btn-mash-surge" id="pod-surge-badge-a">📈 +14%</span>
                    </button>
                  </div>
                </div>

                <!-- VS Badge -->
                <div class="battle-vs-badge-wrap">
                  <div class="battle-vs-circle">VS</div>
                </div>

                <!-- Card B Column with Dedicated Vote Pod -->
                <div class="battle-card-col" id="col-card-b">
                  <div class="battle-card-frame card-side-b ${(match.votesB > match.votesA) ? 'leading-card-aura' : ''} ${this.userVotedSide === 'B' ? 'user-voted' : ''}" id="interactive-card-b" title="Click or mash to vote for ${playerB.name}">
                    <img src="${playerB.card.image}" alt="Card B" class="battle-card-img" />
                  </div>
                  <div class="battle-card-prompt-banner">
                    "${playerB.card.prompt}"
                  </div>

                  <!-- Dedicated Vote Pod for Challenger B -->
                  <div class="dedicated-vote-pod side-b">
                    <div class="vote-pod-odds-strip">
                      <span class="vote-pod-odds-val" id="pod-odds-b" style="color: #ec4899;">${pctB}% Win Odds</span>
                      <span class="vote-pod-payout" id="pod-payout-b">🎯 ${(100 / Math.max(1, pctB)).toFixed(1)}x Payout</span>
                    </div>

                    <button class="dual-mash-vote-btn btn-side-b" id="btn-vote-b" ${hasWinner ? 'disabled' : ''} title="Tap to Rapid-Mash • Hold for 60fps Nitro Laser">
                      <span class="btn-mash-icon">🔥</span>
                      <div class="btn-mash-text-col">
                        <span class="btn-mash-primary">VOTE ${playerB.name.split(' ')[0].toUpperCase()}</span>
                        <span class="btn-mash-sub">Tap to Mash • Hold Nitro</span>
                      </div>
                      <span class="btn-mash-surge" id="pod-surge-badge-b">📈 +14%</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- RIGHT SIDEBAR: LIVE ARENA CHAT & AUDIENCE STREAM -->
            <div class="arena-live-chat-panel">
              <div class="arena-chat-header">
                <div class="arena-chat-title-group">
                  <span>💬</span>
                  <span>LIVE ARENA CHAT</span>
                </div>
                <div class="arena-chat-online-pill">
                  <span class="arena-chat-online-dot"></span>
                  <span>1,482 Watching</span>
                </div>
              </div>

              <!-- Quick Hype Reaction Chips -->
              <div class="arena-chat-emotes-bar">
                <button class="chat-quick-emote-btn" data-emote="🚀">🚀 Hype</button>
                <button class="chat-quick-emote-btn" data-emote="🔥">🔥 Fire</button>
                <button class="chat-quick-emote-btn" data-emote="⚡">⚡ Nitro</button>
                <button class="chat-quick-emote-btn" data-emote="💎">💎 Gem</button>
                <button class="chat-quick-emote-btn" data-emote="👑">👑 Winner</button>
              </div>

              <!-- Live Scrolling Chat Stream -->
              <div class="arena-chat-stream-box" id="arena-chat-stream-box">
                ${this.renderArenaChatHtml()}
              </div>

              <!-- User Interactive Chat Input Bar -->
              <div class="arena-chat-input-bar">
                <input 
                  type="text" 
                  class="arena-chat-input-field" 
                  id="arena-chat-input" 
                  placeholder="Drop a cheer or prediction..." 
                  maxlength="140"
                  autocomplete="off"
                />
                <button class="arena-chat-send-btn" id="arena-chat-send-btn">
                  <span>Send</span>
                  <span>↵</span>
                </button>
              </div>
            </div>
          </div>
        ` : `
          <div style="padding: 40px; text-align: center; color: var(--text-secondary); background: rgba(0, 0, 0, 0.4); border-radius: var(--radius-xl);">
            <h3>⏳ Waiting for previous round matches to conclude...</h3>
          </div>
        `}
      </div>
    `;
  }

  // Page 2: Dedicated Bracket Tree Page
  renderBracketPage(): string {
    return `
      <div class="tournament-bracket-tree-section">
        <div class="bracket-tree-header">
          <div class="bracket-tree-title">
            <span>🛡️</span>
            <span>Tournament Single Elimination Bracket Tree (Click any match node to jump into battle)</span>
          </div>
          <span style="font-size: 11.5px; color: #fbbf24; font-family: var(--font-mono);">
            ${this.bracket.champion ? `👑 Champion: ${this.bracket.champion.name}` : '🔥 Single Elimination Active'}
          </span>
        </div>

        <div class="bracket-tree-columns">
          <!-- Col 1: Quarter-Finals (4 Matches) -->
          <div class="bracket-round-col">
            <span class="bracket-col-heading">Quarter-Finals (Round of 8)</span>
            <div class="bracket-matches-list">
              ${this.bracket.quarterFinals.map((m, idx) => {
                const isActive = this.activeRoundKey === 'quarterFinals' && this.activeMatchIndex === idx;
                return `
                  <div class="bracket-node-card ${isActive ? 'active-match' : ''}" data-round="quarterFinals" data-idx="${idx}">
                    <div class="bracket-node-slot ${m.winner?.id === m.playerA?.id ? 'winner-slot' : (m.loser?.id === m.playerA?.id ? 'eliminated-slot' : '')}">
                      <div class="bracket-player-left">
                        <img src="${m.playerA?.card.image}" class="bracket-mini-thumb" />
                        <span>${m.playerA?.name}</span>
                      </div>
                      <span class="bracket-slot-votes">${m.votesA}</span>
                    </div>
                    <div class="bracket-node-slot ${m.winner?.id === m.playerB?.id ? 'winner-slot' : (m.loser?.id === m.playerB?.id ? 'eliminated-slot' : '')}">
                      <div class="bracket-player-left">
                        <img src="${m.playerB?.card.image}" class="bracket-mini-thumb" />
                        <span>${m.playerB?.name}</span>
                      </div>
                      <span class="bracket-slot-votes">${m.votesB}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Col 2: Semi-Finals (2 Matches) -->
          <div class="bracket-round-col">
            <span class="bracket-col-heading">Semi-Finals (Round of 4)</span>
            <div class="bracket-matches-list">
              ${this.bracket.semiFinals.map((m, idx) => {
                const isActive = this.activeRoundKey === 'semiFinals' && this.activeMatchIndex === idx;
                return `
                  <div class="bracket-node-card ${isActive ? 'active-match' : ''}" data-round="semiFinals" data-idx="${idx}">
                    <div class="bracket-node-slot ${m.playerA && m.winner?.id === m.playerA.id ? 'winner-slot' : (m.playerA && m.loser?.id === m.playerA.id ? 'eliminated-slot' : '')}">
                      <div class="bracket-player-left">
                        ${m.playerA ? `<img src="${m.playerA.card.image}" class="bracket-mini-thumb" /><span>${m.playerA.name}</span>` : '<span style="color: var(--text-dimmed);">Waiting QF #1</span>'}
                      </div>
                      <span class="bracket-slot-votes">${m.playerA ? m.votesA : '-'}</span>
                    </div>
                    <div class="bracket-node-slot ${m.playerB && m.winner?.id === m.playerB.id ? 'winner-slot' : (m.playerB && m.loser?.id === m.playerB.id ? 'eliminated-slot' : '')}">
                      <div class="bracket-player-left">
                        ${m.playerB ? `<img src="${m.playerB.card.image}" class="bracket-mini-thumb" /><span>${m.playerB.name}</span>` : '<span style="color: var(--text-dimmed);">Waiting QF #2</span>'}
                      </div>
                      <span class="bracket-slot-votes">${m.playerB ? m.votesB : '-'}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Col 3: Grand Championship Final -->
          <div class="bracket-round-col">
            <span class="bracket-col-heading">Grand Championship Final</span>
            <div class="bracket-matches-list">
              ${this.bracket.grandFinal.map((m, idx) => {
                const isActive = this.activeRoundKey === 'grandFinal' && this.activeMatchIndex === idx;
                return `
                  <div class="bracket-node-card ${isActive ? 'active-match' : ''}" data-round="grandFinal" data-idx="${idx}">
                    <div class="bracket-node-slot ${m.playerA && m.winner?.id === m.playerA.id ? 'winner-slot' : (m.playerA && m.loser?.id === m.playerA.id ? 'eliminated-slot' : '')}">
                      <div class="bracket-player-left">
                        ${m.playerA ? `<img src="${m.playerA.card.image}" class="bracket-mini-thumb" /><span>${m.playerA.name}</span>` : '<span style="color: var(--text-dimmed);">Waiting Semi #1</span>'}
                      </div>
                      <span class="bracket-slot-votes">${m.playerA ? m.votesA : '-'}</span>
                    </div>
                    <div class="bracket-node-slot ${m.playerB && m.winner?.id === m.playerB.id ? 'winner-slot' : (m.playerB && m.loser?.id === m.playerB.id ? 'eliminated-slot' : '')}">
                      <div class="bracket-player-left">
                        ${m.playerB ? `<img src="${m.playerB.card.image}" class="bracket-mini-thumb" /><span>${m.playerB.name}</span>` : '<span style="color: var(--text-dimmed);">Waiting Semi #2</span>'}
                      </div>
                      <span class="bracket-slot-votes">${m.playerB ? m.votesB : '-'}</span>
                    </div>
                  </div>
                `;
              }).join('')}

              ${this.bracket.champion ? `
                <div style="padding: 12px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.2) 0%, rgba(217, 119, 6, 0.2) 100%); border: 1.5px solid #fbbf24; border-radius: var(--radius-lg); text-align: center; display: flex; flex-direction: column; align-items: center; gap: 4px;">
                  <span style="font-size: 24px;">👑</span>
                  <span style="font-size: 13px; font-weight: 800; color: #fbbf24;">Tournament Champion</span>
                  <span style="font-size: 14px; font-weight: 800; color: #ffffff;">${this.bracket.champion.name}</span>
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // Page 3: Pro Standings & MVPs
  renderStandingsPage(): string {
    const players = [
      this.bracket.quarterFinals[0].playerA,
      this.bracket.quarterFinals[1].playerA,
      this.bracket.quarterFinals[2].playerA,
      this.bracket.quarterFinals[0].playerB,
      this.bracket.quarterFinals[1].playerB,
      this.bracket.quarterFinals[2].playerB,
      this.bracket.quarterFinals[3].playerA,
      this.bracket.quarterFinals[3].playerB,
    ].filter(Boolean) as BattleChallenger[];

    return `
      <div class="standings-page-container">
        <div class="standings-header-row">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 18px;">👑</span>
            <h3 style="font-family: var(--font-display); font-size: 15px; font-weight: 800; color: #ffffff;">
              World Invitational Pro Player Standings & Leaderboard
            </h3>
          </div>
          <span style="font-family: var(--font-mono); font-size: 11px; color: #fbbf24;">Prize Pool: 1,500 REP</span>
        </div>

        <div class="standings-table">
          <div class="standings-row header-row">
            <span>SEED</span>
            <span>PLAYER</span>
            <span>TIER</span>
            <span>C / R / W</span>
            <span>AESTHETIC SCORE</span>
          </div>

          ${players.map((p, idx) => `
            <div class="standings-row ${p.id === 'user' ? 'is-user' : ''}">
              <span style="font-family: var(--font-mono); font-weight: 800; color: #fbbf24;">${p.proSeed || `#${idx + 1}`}</span>
              <div class="standings-player-box">
                <div class="predict-player-avatar" style="background: ${p.avatarColor || '#6366f1'};">
                  ${p.avatarEmoji || '🧑'}
                </div>
                <div style="display: flex; flex-direction: column; gap: 1px;">
                  <span style="font-weight: 800; color: #fff;">${p.name} ${p.id === 'user' ? '<span style="color: var(--theme-accent);">(You)</span>' : ''}</span>
                  <span style="font-size: 10.5px; color: var(--text-dimmed);">${p.role}</span>
                </div>
              </div>
              <span style="font-size: 11.5px; color: #fde68a; font-weight: 700;">${p.tier}</span>
              <span style="font-family: var(--font-mono); font-weight: 700; color: #67e8f9;">${p.crw || '16/10/75%'}</span>
              <span style="font-family: var(--font-mono); font-weight: 800; color: #10b981;">${p.aestheticScore || '92/100'}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  attachCommonHandlers(): void {
    if (!this.mountContainer) return;

    // Speed mode switcher
    this.mountContainer.querySelectorAll('.velocity-speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const speed = btn.getAttribute('data-speed') || 'blitz';
        this.roundSpeed = speed;
        this.pushCasterCommentary('Apex', `⏳ SPEED SWITCH: Match mode set to ${this.roundSpeed.toUpperCase()} (${this.getSpeedDuration()}s)!`);
        this.startMatchCountdown();
        this.render();
      });
    });

    // Tab switching
    this.mountContainer.querySelectorAll('.tournament-nav-tab[data-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        const tab = tabBtn.getAttribute('data-tab');
        if (tab === 'clash' || tab === 'bracket' || tab === 'standings') {
          this.activeTab = tab;
          SoundFx.playPop();
          navigateTo(ROUTES.tournamentSubtab(tab));
          this.render();
        }
      });
    });

    // Share Tournament
    this.mountContainer.querySelector('#btn-share-tournament')?.addEventListener('click', () => {
      const canonical = `https://dreambeesai.com${ROUTES.tournamentSubtab(this.activeTab as any)}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(canonical);
        SoundFx.playSuccess();
        const toast = document.querySelector('#multiplayer-toast-container');
        if (toast) {
          const item = document.createElement('div');
          item.className = 'collab-toast active';
          item.innerHTML = `<span>🔗</span> Tournament Link Copied!`;
          toast.appendChild(item);
          setTimeout(() => item.remove(), 2500);
        }
      }
    });

    // Jump to Dedicated Pump Derivatives Page Button
    this.mountContainer.querySelector('#btn-jump-to-derivatives')?.addEventListener('click', () => {
      navigateTo(ROUTES.derivativeToken('$ORCHID'));
    });

    // Rotating derivatives ticker pills click -> Opens Dedicated Derivatives Page
    this.mountContainer.querySelectorAll('.ticker-token-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        const ticker = pill.getAttribute('data-ticker');
        SoundFx.playPop();
        navigateTo(ROUTES.derivativeToken(ticker || '$ORCHID'));
      });
    });

    // Submit artwork
    this.mountContainer.querySelector('#btn-submit-artwork')?.addEventListener('click', () => {
      this.openSubmitArtworkModal();
    });

    // Bracket node click
    this.mountContainer.querySelectorAll('.bracket-node-card').forEach(card => {
      card.addEventListener('click', () => {
        const round = card.getAttribute('data-round') as 'quarterFinals' | 'semiFinals' | 'grandFinal';
        const idx = parseInt(card.getAttribute('data-idx') || '0', 10);
        this.activeRoundKey = round;
        this.activeMatchIndex = idx;
        this.activeTab = 'clash';
        this.startMatchCountdown();
        this.render();
      });
    });

    // Interactive Card Direct Clicks
    this.mountContainer.querySelector('#interactive-card-a')?.addEventListener('click', () => {
      this.castVote('A');
    });

    this.mountContainer.querySelector('#interactive-card-b')?.addEventListener('click', () => {
      this.castVote('B');
    });

    // Initialize High-Octane Particle FX Canvas Layer
    const canvas = this.mountContainer.querySelector('#high-octane-canvas') as HTMLCanvasElement | null;
    if (canvas) {
      this.highOctaneFx = new HighOctaneFx(canvas);
    }

    // DUAL DEDICATED HERO VOTING BUTTONS: Tap to Mash, Hold for 60fps Nitro Laser
    const setupDualVote = (btnId: string, side: 'A' | 'B', color: string) => {
      if (!this.mountContainer) return;
      const btn = this.mountContainer.querySelector(btnId) as HTMLElement | null;
      if (!btn) return;

      let isHolding = false;

      const startNitro = (e: Event) => {
        e.preventDefault();
        btn.classList.add('holding-nitro');
        SoundFx.playNitroRev();
        this.pushCasterCommentary('Apex', `🔥 NITRO LASER: @You engaged continuous 60fps energy beam on ${side === 'A' ? 'Card A' : 'Card B'}!`);
        isHolding = true;

        const nitroKey = side === 'A' ? 'nitroIntervalA' : 'nitroIntervalB';
        if (this[nitroKey]) clearInterval(this[nitroKey]!);

        this[nitroKey] = setInterval(() => {
          this.castVote(side);
          SoundFx.playLaserFire(side === 'A' ? 1.1 : 0.9);

          // Emit canvas laser beam from button directly up into that card
          if (this.highOctaneFx && canvas) {
            const btnRect = btn.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            const startX = btnRect.left - canvasRect.left + btnRect.width / 2;
            const startY = btnRect.top - canvasRect.top;
            const targetX = side === 'A' ? canvasRect.width * 0.25 : canvasRect.width * 0.75;
            const targetY = canvasRect.height * 0.35;

            this.highOctaneFx.emitLaserBeam(startX, startY, targetX, targetY, color);
            this.highOctaneFx.emitEmbers(targetX, targetY, color, 4);
          }
        }, 90);
      };

      const stopNitro = () => {
        if (!isHolding) return;
        isHolding = false;
        btn.classList.remove('holding-nitro');

        const nitroKey = side === 'A' ? 'nitroIntervalA' : 'nitroIntervalB';
        if (this[nitroKey]) {
          clearInterval(this[nitroKey]!);
          this[nitroKey] = null;
          SoundFx.playShockwaveImpact();
          if (this.highOctaneFx && canvas) {
            const targetX = side === 'A' ? canvas.width * 0.25 : canvas.width * 0.75;
            const targetY = canvas.height * 0.35;
            this.highOctaneFx.emitShockwave(targetX, targetY, color);
          }
        }
      };

      // Single Click / Rapid Mash
      btn.addEventListener('click', (_e) => {
        if (isHolding) return;
        this.castVote(side);
      });

      // Hold to Nitro
      btn.addEventListener('mousedown', startNitro);
      btn.addEventListener('touchstart', startNitro);
      btn.addEventListener('mouseup', stopNitro);
      btn.addEventListener('mouseleave', stopNitro);
      btn.addEventListener('touchend', stopNitro);
    };

    setupDualVote('#btn-vote-a', 'A', '#06b6d4');
    setupDualVote('#btn-vote-b', 'B', '#ec4899');

    // Live Arena Chat Send Button & Enter Key Handlers
    const chatInput = this.mountContainer.querySelector('#arena-chat-input') as HTMLInputElement | null;
    const chatSendBtn = this.mountContainer.querySelector('#arena-chat-send-btn');

    const handleSendChat = () => {
      if (!chatInput) return;
      const text = chatInput.value;
      if (text && text.trim()) {
        this.sendUserChatMessage(text);
        chatInput.value = '';
      }
    };

    chatSendBtn?.addEventListener('click', handleSendChat);
    chatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSendChat();
      }
    });

    // Quick Emote Reactions Bar
    this.mountContainer.querySelectorAll('.chat-quick-emote-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const emote = btn.getAttribute('data-emote') || '🔥';
        this.sendUserChatMessage(`${emote} ${emote} ${emote}!`);
        this.eventBus.emit('trigger-firework', { emoji: emote });
      });
    });

    // Exit
    this.mountContainer.querySelector('#tournament-exit-btn')?.addEventListener('click', () => {
      if (this.nitroIntervalA) clearInterval(this.nitroIntervalA);
      if (this.nitroIntervalB) clearInterval(this.nitroIntervalB);
      if (this.highOctaneFx) this.highOctaneFx.stop();
      this.eventBus.emit('exit-tournament');
      navigateTo(ROUTES.room('mainstream'));
    });
  }
}
