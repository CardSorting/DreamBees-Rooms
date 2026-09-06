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
import { HighOctaneFx } from './highOctaneFx';
import { IEventBus, Room, Artwork, Author } from '../types/index';
import { PrestigeManager, PRESTIGE_TIERS } from './prestigeManager';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';
import { JudgeAgent, PanelScorecardResult } from '../lib/judging/judge-agent.ts';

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
  roomId?: string;
  slug?: string;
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
  status?: 'upcoming' | 'live' | 'completed';
  resolutionType?: 'tko' | 'buzzer' | 'suddendeath' | 'gavel' | 'consensus' | 'unanimous' | 'split';
  roundDurationSeconds?: number;
  officialStoppageTime?: string;
  panelScorecard?: PanelScorecardResult;
  finalScore?: string;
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
export interface ActiveAudienceBet {
  matchId: string;
  side: 'A' | 'B';
  fighterName: string;
  wager: number;
  asset: 'CREDITS' | 'SOL_DEVNET';
  odds: number;
  potentialPayout: number;
  voteInfluence: number;
  placedAt: number;
  status: 'active' | 'won' | 'lost' | 'refunded' | 'cancelled';
  wagerId?: string;
  claimStatus?: 'unclaimed' | 'claiming' | 'claimed' | 'forfeited' | 'refunded';
  claimWithdrawalId?: string;
  claimSignature?: string;
}

export const MAX_ROUND_DURATION_SECONDS = 180; // Hard ceiling: 3 minutes maximum per round
export const MIN_SPARRING_WINDOW_SECONDS = 25; // Mandatory opening sparring grace period
export const SUDDEN_DEATH_DURATION_SECONDS = 15; // High-voltage 15-second overtime sprint

export class BattleRoyaleManager {
  eventBus: IEventBus;
  prestigeManager: PrestigeManager;
  getCurrentRoom?: () => Room;
  highOctaneFx: HighOctaneFx | null;

  participantsCap: number;
  activeTab: string; // 'clash' | 'bracket' | 'predictions' | 'standings'
  roundSpeed: string = 'standard'; // Retained for backwards compatibility; rounds are strictly up to 3m governed by Judge
  maxRoundDuration: number = MAX_ROUND_DURATION_SECONDS;
  activeRoundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal';
  activeMatchIndex: number;
  timeLeft: number;
  timerInterval: any;

  // Tournament State Machine & Automated Conductor
  matchPhase: 'intro' | 'active' | 'domination' | 'suddendeath' | 'resolved' | 'rapidsim' | 'champion' | 'eliminated' = 'active';
  activeModal: null | 'victory' | 'champion' | 'eliminated' = null;
  selectedRecapMatch: BattleMatch | null = null;
  isSuddenDeath: boolean = false;
  isTournamentStarted: boolean = false;
  entryCreditsPaid: boolean = false;
  walletManager: any = null;
  matchResolutionData: null | {
    winner: BattleChallenger;
    loser: BattleChallenger;
    type: 'tko' | 'buzzer' | 'suddendeath' | 'gavel' | 'consensus' | 'unanimous' | 'split';
    roundDurationSeconds?: number;
    officialStoppageTime?: string;
    panelScorecard?: PanelScorecardResult;
    votesA: number;
    votesB: number;
    aestheticA: number;
    aestheticB: number;
    scoreA: number;
    scoreB: number;
    repEarned: number;
  } = null;
  rapidSimData: null | {
    roundName: string;
    matches: Array<{ label: string; winnerName: string; score: string }>;
  } = null;

  // High Velocity Combo & Nitro State
  comboCount: number;
  comboTimer: any;
  nitroIntervalA: any;
  nitroIntervalB: any;
  roomApm: number;
  userVotedSide: 'A' | 'B' | null;
  autoClashEnabled: boolean = true;
  overdriveA: number = 0;
  overdriveB: number = 0;
  subTickInterval: any = null;
  private judgeAgent: JudgeAgent = new JudgeAgent();
  gavelArmedAnnounced: boolean = false;
  gavelCountdownSeconds: number | null = null;
  gavelCountdownTimer: any = null;
  isHypeFrenzy: boolean = false;

  // Esports Multi-Caster Studio & Streaming Feed State
  activeSpeaker: string; // 'Apex' | 'Nova'
  crowdHypeLevel: number;
  currentCasterQuote: string;
  casterFeed: CasterFeedItem[];
  bracket: BattleBracket;
  currentLeader: string | null = null;
  activePrediction: any = null;
  mountContainer: HTMLElement | null = null;

  // Intermission Break & Standings Progression State
  isIntermissionBreak: boolean = false;
  intermissionSecondsLeft: number = 4;
  intermissionTimer: any = null;
  pendingNextRoundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal' | null = null;
  lastCompletedMatch: {
    label: string;
    roundKey: string;
    opponentName: string;
    opponentAvatar: string;
    opponentRole: string;
    scoreUser: number;
    scoreOpponent: number;
    userWon: boolean;
    resolutionType: 'tko' | 'suddendeath' | 'buzzer' | 'gavel' | 'consensus' | 'unanimous' | 'split';
    roundDurationSeconds?: number;
    officialStoppageTime?: string;
    panelScorecard?: PanelScorecardResult;
    eloDelta: any;
    repEarned: number;
    contenderA?: {
      id: string;
      name: string;
      role: string;
      image: string;
      votes: number;
      isWinner: boolean;
    };
    contenderB?: {
      id: string;
      name: string;
      role: string;
      image: string;
      votes: number;
      isWinner: boolean;
    };
    betResult?: {
      hadBet: boolean;
      wonBet: boolean;
      fighterName: string;
      wager: number;
      odds: number;
      payout: number;
      netProfit: number;
    } | null;
  } | null = null;
  lastSettledBet: ActiveAudienceBet | null = null;
  standingsStep: 'happened' | 'where' | 'next' | 'roster' = 'happened';
  cardStep: number = 0;
  cardStepTimer: any = null;
  isAudience: boolean = false;

  // Sportsbook & Audience Quadratic Betting State
  activeAudienceBet: ActiveAudienceBet | null = null;
  selectedWagerAsset: 'CREDITS' | 'SOL_DEVNET' = 'CREDITS';
  selectedWagerAmount: number = 100;
  totalAudiencePoolA: number = 7200;
  totalAudiencePoolB: number = 5400;
  userInfluencedVotesThisMatch: number = 0;
  claimPollTimer: any = null;

  constructor(eventBus: IEventBus, prestigeManager: PrestigeManager, getCurrentRoom?: () => Room) {
    this.eventBus = eventBus;
    this.prestigeManager = prestigeManager;
    this.getCurrentRoom = getCurrentRoom;
    this.highOctaneFx = null;

    this.participantsCap = 8;
    this.activeTab = 'clash';
    this.roundSpeed = 'standard';
    this.activeRoundKey = 'quarterFinals';
    this.activeMatchIndex = 0;
    this.timeLeft = MAX_ROUND_DURATION_SECONDS;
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
    this.currentCasterQuote = 'JUDGE-CONTROLLED ARENA ACTIVATED! 3-minute shot clock running — Judge holds the gavel!';
    this.casterFeed = [
      { speaker: 'Apex', tagClass: 'tag-apex', text: 'DREAMBEES WORLD INVITATIONAL is LIVE! Single elimination tournament underway!', time: 'LIVE' },
      { speaker: 'Nova', tagClass: 'tag-nova', text: 'Challengers seeded with top latent loadouts! Watch the odds dynamic!', time: 'LIVE' },
      { speaker: 'Apex', tagClass: 'tag-apex', text: '🔥 Arena crowd roaring as the duel countdown begins!', time: 'LIVE' }
    ];

    // Initialize 8-Player Esports Bracket Tree
    this.bracket = this.createInitialBracket();
  }

  createInitialBracket(): BattleBracket {
    return {
      quarterFinals: [
        {
          id: 'qf-1',
          label: 'Quarter-Final #1',
          roomId: 'silo-you',
          slug: 'qf-1-you-vs-kai',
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
          loser: null,
          status: 'live'
        },
        {
          id: 'qf-2',
          label: 'Quarter-Final #2',
          roomId: 'silo-elena',
          slug: 'qf-2-elena-vs-mira',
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
              prompt: 'delicate glass tendrils branching through glowing bioluminescent mycelium spores, dark field illumination',
              image: '/assets/biomorphic_mycelium_1788289945112.jpg'
            }
          },
          votesA: 22,
          votesB: 14,
          poolA: 1680,
          poolB: 940,
          oddsA: 1.65,
          oddsB: 2.70,
          winner: null,
          loser: null,
          status: 'upcoming'
        },
        {
          id: 'qf-3',
          label: 'Quarter-Final #3',
          roomId: 'silo-ren',
          slug: 'qf-3-ren-vs-vesper',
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
          loser: null,
          status: 'upcoming'
        },
        {
          id: 'qf-4',
          label: 'Quarter-Final #4',
          roomId: 'silo-kai',
          slug: 'qf-4-chloe-vs-zane',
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
          loser: null,
          status: 'upcoming'
        }
      ],
      semiFinals: [
        {
          id: 'sf-1',
          label: 'Semi-Final #1',
          roomId: 'silo-elena',
          slug: 'sf-1-semi-final-alpha',
          playerA: null,
          playerB: null,
          votesA: 0,
          votesB: 0,
          poolA: 1400,
          poolB: 1200,
          oddsA: 1.90,
          oddsB: 2.20,
          winner: null,
          loser: null,
          status: 'upcoming'
        },
        {
          id: 'sf-2',
          label: 'Semi-Final #2',
          roomId: 'silo-ren',
          slug: 'sf-2-semi-final-beta',
          playerA: null,
          playerB: null,
          votesA: 0,
          votesB: 0,
          poolA: 1300,
          poolB: 1100,
          oddsA: 1.95,
          oddsB: 2.15,
          winner: null,
          loser: null,
          status: 'upcoming'
        }
      ],
      grandFinal: [
        {
          id: 'gf-1',
          label: '👑 Grand Championship Final',
          roomId: 'mainstream',
          slug: 'gf-1-grand-championship',
          playerA: null,
          playerB: null,
          votesA: 0,
          votesB: 0,
          poolA: 2200,
          poolB: 1800,
          oddsA: 1.85,
          oddsB: 2.35,
          winner: null,
          loser: null,
          status: 'upcoming'
        }
      ],
      champion: null
    };
  }

  getMatchByIdOrSlug(idOrSlug?: string): { match: BattleMatch; roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal'; matchIdx: number } | null {
    if (!idOrSlug) return null;
    const clean = idOrSlug.toLowerCase().trim();
    const rounds: Array<'quarterFinals' | 'semiFinals' | 'grandFinal'> = ['quarterFinals', 'semiFinals', 'grandFinal'];

    for (const rKey of rounds) {
      const matches = this.bracket[rKey] || [];
      for (let idx = 0; idx < matches.length; idx++) {
        const m = matches[idx];
        if (m.id.toLowerCase() === clean || m.slug?.toLowerCase() === clean) {
          return { match: m, roundKey: rKey, matchIdx: idx };
        }
      }
    }
    return null;
  }

  formatTimer(seconds: number): string {
    const safeSecs = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safeSecs / 60);
    const secs = safeSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  getSpeedDuration(): number {
    return MAX_ROUND_DURATION_SECONDS;
  }

  getCurrentMatch(): BattleMatch | undefined {
    const roundMatches = this.bracket[this.activeRoundKey];
    return roundMatches[this.activeMatchIndex] || roundMatches[0];
  }

  startMatchCountdown(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.subTickInterval) {
      clearInterval(this.subTickInterval);
      this.subTickInterval = null;
    }
    this.timeLeft = MAX_ROUND_DURATION_SECONDS;
    this.comboCount = 0;
    this.activePrediction = null;
    this.isSuddenDeath = false;
    this.matchPhase = 'active';
    this.overdriveA = 0;
    this.overdriveB = 0;
    this.gavelArmedAnnounced = false;
    if (this.gavelCountdownTimer) {
      clearInterval(this.gavelCountdownTimer);
      this.gavelCountdownTimer = null;
    }
    this.gavelCountdownSeconds = null;
    this.isHypeFrenzy = false;
    this.judgeAgent.resetMatchState();

    // Reset Audience Sportsbook & Quadratic Influence for new match
    this.userInfluencedVotesThisMatch = 0;
    this.totalAudiencePoolA = 6500 + Math.floor(Math.random() * 2000);
    this.totalAudiencePoolB = 5800 + Math.floor(Math.random() * 2000);
    this.activeAudienceBet = null;

    const match = this.getCurrentMatch();
    if (match) {
      if (match.roomId) {
        this.eventBus.emit('switch-room', { roomId: match.roomId });
      }
      this.eventBus.emit('match-start', { match, roundKey: this.activeRoundKey, matchIdx: this.activeMatchIndex });

      if (match.playerA && match.playerB) {
        this.pushCasterCommentary('Apex', `${match.label} is LIVE in Room #${match.roomId || 'mainstream'}! ${match.playerA.name} vs ${match.playerB.name}! (3m Shot Clock • Judge Controlled)`);
        setTimeout(() => {
          if (this.timeLeft > 1 && match.playerA && match.playerB && (this.matchPhase === 'active' || this.matchPhase === 'domination')) {
            this.pushCasterCommentary('Nova', `Examine ${match.playerA.name.split(' ')[0]}'s latent loadout vs ${match.playerB.name.split(' ')[0]} - this prompt battle is fierce!`);
          }
        }, 1800);
      }

      // Synchronize live backend prediction market if match has a UUID
      if (typeof fetch !== 'undefined' && match.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(match.id)) {
        fetch(`/api/battles/${match.id}/wagers`)
          .then(res => res.ok ? res.json() : null)
          .then(data => {
            if (data?.markets?.[0]) {
              const m = data.markets[0];
              if (m.staked_a) this.totalAudiencePoolA = Math.max(100, Number(m.staked_a));
              if (m.staked_b) this.totalAudiencePoolB = Math.max(100, Number(m.staked_b));
              this.render();
            }
          })
          .catch(() => {});
      }
    }

    let subTickCounter = 0;

    // High-Frequency 250ms Combat Simulation Reactor
    this.subTickInterval = setInterval(() => {
      subTickCounter++;
      const cur = this.getCurrentMatch();

      if (cur && cur.playerA && cur.playerB && (this.matchPhase === 'active' || this.matchPhase === 'domination')) {
        const mult = this.isSuddenDeath ? 2 : 1;

        // Continuous Fluid Micro-Vote Stream (4 ticks/sec) modulated by Headless Judge Agent
        const totalDuration = MAX_ROUND_DURATION_SECONDS;
        const microVote = this.judgeAgent.getBalancedMicroVote(
          cur.votesA,
          cur.votesB,
          this.timeLeft,
          totalDuration
        );
        if (microVote.targetSide === 'A') {
          cur.votesA += microVote.voteAmount * mult;
          cur.poolA += microVote.poolAmount;
        } else {
          cur.votesB += microVote.voteAmount * mult;
          cur.poolB += microVote.poolAmount;
        }

        // Contender Ranking Tier Combat Bonuses
        const userTier = this.prestigeManager?.getUserTier(this.prestigeManager.getUser('user')?.rep || 890);
        const combatBonusA = cur.playerA.id === 'user' 
          ? (userTier?.combatBonus || { procRateMultiplier: 1.2, critChanceBonus: 0.15, overdriveVelocity: 1.25, votePowerBonus: 2 })
          : { procRateMultiplier: 1.0, critChanceBonus: 0, overdriveVelocity: 1.0, votePowerBonus: 0 };
        const combatBonusB = cur.playerB.id === 'user'
          ? (userTier?.combatBonus || { procRateMultiplier: 1.2, critChanceBonus: 0.15, overdriveVelocity: 1.25, votePowerBonus: 2 })
          : { procRateMultiplier: 1.0, critChanceBonus: 0, overdriveVelocity: 1.0, votePowerBonus: 0 };

        // Modulate challenger latent momentum with Underdog Rage multipliers
        const rageBonusA = this.judgeAgent.getUnderdogRageModifier('A', cur.votesA, cur.votesB);
        const rageBonusB = this.judgeAgent.getUnderdogRageModifier('B', cur.votesA, cur.votesB);

        // Autonomous Challenger Latent Token Procs & Overdrive Meter
        if (this.autoClashEnabled && Math.random() < (0.24 * rageBonusA.procMultiplier)) {
          const tokensA = cur.playerA.tokens || ['Vascular Veins', '8k Octane'];
          const tokenA = tokensA[Math.floor(Math.random() * tokensA.length)];
          const isCrit = Math.random() < (0.22 + combatBonusA.critChanceBonus + rageBonusA.critBonus);
          const basePower = (isCrit ? Math.floor(5 + Math.random() * 5) : Math.floor(2 + Math.random() * 3));
          const procPower = Math.round((basePower * combatBonusA.procRateMultiplier) + combatBonusA.votePowerBonus) * mult;
          cur.votesA += procPower;
          this.overdriveA = Math.min(100, this.overdriveA + Math.round(15 * combatBonusA.overdriveVelocity));

          if (isCrit) {
            this.spawnFloatingCrit('A', `💥 CRIT +${procPower} ${tokenA}!`);
            SoundFx.playBalatroChime(5);
          } else {
            this.spawnFloatingCrit('A', `⚡ +${procPower} ${tokenA}`);
            SoundFx.playBalatroChime(Math.min(4, procPower));
          }

          // Overdrive Detonation Trigger
          if (this.overdriveA >= 100) {
            this.overdriveA = 0;
            const odSurge = 12 * mult;
            cur.votesA += odSurge;
            this.spawnFloatingCrit('A', `🔥 OVERDRIVE BURST +${odSurge}!`);
            SoundFx.playOverclock();
            SoundFx.playSubDrop();
            this.triggerScreenShake();
            this.pushCasterCommentary('Nova', `🔥 OVERDRIVE UNLEASHED! ${cur.playerA.name.split(' ')[0]} detonates latent reactor power!`);
          }
        }

        // Autonomous Challenger B Latent Token Procs
        if (this.autoClashEnabled && Math.random() < (0.26 * rageBonusB.procMultiplier)) {
          const tokensB = cur.playerB.tokens || ['Cyber Lotus', 'Mercury Pool'];
          const tokenB = tokensB[Math.floor(Math.random() * tokensB.length)];
          const isCrit = Math.random() < (0.20 + combatBonusB.critChanceBonus + rageBonusB.critBonus);
          const basePower = (isCrit ? Math.floor(5 + Math.random() * 4) : Math.floor(2 + Math.random() * 3));
          const procPower = Math.round((basePower * combatBonusB.procRateMultiplier) + combatBonusB.votePowerBonus) * mult;
          cur.votesB += procPower;
          this.overdriveB = Math.min(100, this.overdriveB + Math.round(15 * combatBonusB.overdriveVelocity));

          if (isCrit) {
            this.spawnFloatingCrit('B', `💥 CRIT +${procPower} ${tokenB}!`);
          } else {
            this.spawnFloatingCrit('B', `⚡ +${procPower} ${tokenB}`);
          }

          if (this.overdriveB >= 100) {
            this.overdriveB = 0;
            const odSurge = 12 * mult;
            cur.votesB += odSurge;
            this.spawnFloatingCrit('B', `🔥 OVERDRIVE BURST +${odSurge}!`);
            SoundFx.playOverclock();
            this.triggerScreenShake();
          }
        }

        this.roomApm = Math.min(750, Math.max(300, this.roomApm + (Math.random() > 0.5 ? 8 : -6)));
        this.updateVoteMeterUi();

        // Check for T.K.O. Domination Condition
        if (this.checkKnockoutCondition()) {
          if (this.subTickInterval) {
            clearInterval(this.subTickInterval);
            this.subTickInterval = null;
          }
          return;
        }

        // Check for Autonomous Consensus Convergence Stoppage
        if (this.judgeAgent.shouldTriggerConsensusStoppage(cur.votesA, cur.votesB, this.timeLeft, MAX_ROUND_DURATION_SECONDS)) {
          if (this.subTickInterval) {
            clearInterval(this.subTickInterval);
            this.subTickInterval = null;
          }
          this.resolveMatchWinner('consensus');
          return;
        }
      }

      // Decrement Second Counter every 4 sub-ticks (1000ms)
      if (subTickCounter % 4 === 0) {
        this.timeLeft--;
        this.crowdHypeLevel = Math.min(100, this.crowdHypeLevel + 1);

        const elapsed = MAX_ROUND_DURATION_SECONDS - this.timeLeft;
        if (elapsed === MIN_SPARRING_WINDOW_SECONDS && !this.gavelArmedAnnounced) {
          this.gavelArmedAnnounced = true;
          SoundFx.playOverclock();
          this.pushCasterCommentary('Apex', '⚖️ GAVEL ARMED: Opening sparring concluded! Presiding Judge may now call time at any moment up to 3:00.');
        }

        // TikTok Live PK Battle: 20-second Hype Frenzy Speed Window (at halfway 90s mark)
        if (this.timeLeft === 90 && !this.isSuddenDeath && !this.isHypeFrenzy) {
          this.isHypeFrenzy = true;
          SoundFx.playOverclock();
          this.pushCasterCommentary('Apex', '⚡ HYPE FRENZY ACTIVATED! 20-second Speed Window — All taps generate 1.5x Combo Energy!');
        } else if (this.timeLeft === 70 && this.isHypeFrenzy) {
          this.isHypeFrenzy = false;
          this.pushCasterCommentary('Nova', 'Speed Window closed! Resuming standard deliberation pace.');
        }

        if (this.timeLeft === 20 && !this.isSuddenDeath) {
          this.pushCasterCommentary('Apex', 'FINAL 20 SECONDS! Shot clock running down — Judge ruling imminent! MASH TO THE BUZZER!');
        }

        // TikTok Live PK Battle: Comeback Snipe Alert in final 30 seconds if close deficit
        if (this.timeLeft === 30 && cur && Math.abs(cur.votesA - cur.votesB) <= 14 && !this.isSuddenDeath) {
          SoundFx.playOverclock();
          this.pushCasterCommentary('Nova', '⚡ COMEBACK SNIPE WINDOW ACTIVE! Underdog within striking distance — Tap boost active!');
        }

        // Combat Sports Official Timekeeper's 10-Second Clapper Warning (Boxing / MMA standard)
        if (this.timeLeft === 10 && !this.isSuddenDeath) {
          SoundFx.playTenSecondClapper();
          this.pushCasterCommentary('Apex', '⏱️ 10-SECOND TIMEKEEPER WARNING! Ringside clappers strike — Final flurry countdown!');
          this.triggerStoppageScreenFlash();
        }

        // Ticking audio in final 5 seconds
        if (this.timeLeft <= 5 && this.timeLeft > 0 && !this.isSuddenDeath) {
          SoundFx.playPop();
        }

        if (this.timeLeft <= 20 && cur && Math.abs(cur.votesA - cur.votesB) <= 8 && this.highOctaneFx && this.highOctaneFx.canvas) {
          const w = this.highOctaneFx.canvas.width;
          const h = this.highOctaneFx.canvas.height;
          this.highOctaneFx.emitLightningArc(w * 0.25, h * 0.4, w * 0.75, h * 0.4, '#fbbf24');
        }

        this.updateTimerUi();

        if (this.timeLeft <= 0) {
          if (this.subTickInterval) {
            clearInterval(this.subTickInterval);
            this.subTickInterval = null;
          }
          this.resolveMatchWinner('buzzer');
        }
      }
    }, 250);
  }

  // High Velocity Rapid-Tap Combo Voting
  castVote(side: 'A' | 'B'): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;
    if (this.matchPhase !== 'active' && this.matchPhase !== 'domination' && this.matchPhase !== 'suddendeath') return;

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

    if (this.isSuddenDeath) {
      votePower *= 2;
      labelText = `⚡ 2X ${labelText}`;
    } else if (this.gavelCountdownSeconds !== null) {
      votePower = Math.round(votePower * 1.5);
      labelText = `⚖️ FINAL FLURRY 1.5X ${labelText}`;
    } else if (this.isHypeFrenzy) {
      votePower = Math.round(votePower * 1.5);
      labelText = `🔥 SPEED CHALLENGE 1.5X ${labelText}`;
    }

    votePower = this.judgeAgent.getAdjustedManualVote(
      side,
      votePower,
      match.votesA,
      match.votesB,
      this.comboCount
    );

    if (side === 'A') match.votesA += votePower;
    else match.votesB += votePower;

    this.crowdHypeLevel = Math.min(100, this.crowdHypeLevel + 3);

    // Check for Knockout
    if (this.checkKnockoutCondition()) {
      return;
    }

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

  getParimutuelOdds(side: 'A' | 'B'): number {
    const totalPool = this.totalAudiencePoolA + this.totalAudiencePoolB;
    const pool = side === 'A' ? this.totalAudiencePoolA : this.totalAudiencePoolB;
    return Math.max(1.15, Math.min(6.0, Number(((totalPool / Math.max(100, pool)) * 0.95).toFixed(2))));
  }

  placeAudienceWager(side: 'A' | 'B'): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB || match.status === 'completed' || (match as any).status === 'locked' || this.timeLeft <= 0) {
      SoundFx.playBuzzer();
      this.pushCasterCommentary('Nova', '⚠️ BETTING CLOSED: Match is locked for judging deliberations.');
      return;
    }

    const chosen = side === 'A' ? match.playerA : match.playerB;
    const wager = this.selectedWagerAmount;
    const asset = this.selectedWagerAsset || 'CREDITS';
    const isSol = asset === 'SOL_DEVNET';
    const idempotencyKey = `bet_${match.id}_${side}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

    if (isSol) {
      const currentSol = this.walletManager ? this.walletManager.getSolBalance() : 14.85;
      if (currentSol < wager) {
        SoundFx.playBuzzer();
        this.pushCasterCommentary('Nova', `⚠️ INSUFFICIENT SOL! You need ${wager} SOL on Devnet to place this wager.`);
        return;
      }
      if (this.walletManager && typeof this.walletManager.deduct === 'function') {
        const solPrice = this.walletManager.solPrice || 165;
        this.walletManager.deduct(+(wager * solPrice).toFixed(2), `Sports Bet: ${wager} SOL on ${chosen.name} (${this.getParimutuelOdds(side)}x)`);
      }
    } else {
      const currentCash = this.walletManager ? this.walletManager.cashBalanceUsd : 2700;
      if (currentCash < wager) {
        SoundFx.playBuzzer();
        this.pushCasterCommentary('Nova', `⚠️ INSUFFICIENT CREDITS! You need ${wager} 🪙 to place this wager.`);
        return;
      }
      if (this.walletManager && typeof this.walletManager.deduct === 'function') {
        this.walletManager.deduct(wager, `Sports Bet on ${chosen.name} (${this.getParimutuelOdds(side)}x)`);
      }
    }

    const odds = this.getParimutuelOdds(side);
    const potentialPayout = isSol ? Number((wager * odds).toFixed(3)) : Math.round(wager * odds);

    // Quadratic Weighted Vote Influence: Influence = 3 * sqrt(effectiveWager), capped at remaining user cap
    const effectiveWagerForInfluence = isSol ? Math.round(wager * 1000) : wager;
    const MAX_INFLUENCE_PER_MATCH = 75;
    const rawInfluence = Math.round(3 * Math.sqrt(effectiveWagerForInfluence));
    const remainingInfluenceAllowed = Math.max(0, MAX_INFLUENCE_PER_MATCH - this.userInfluencedVotesThisMatch);
    const actualInfluence = Math.min(rawInfluence, remainingInfluenceAllowed);

    this.userInfluencedVotesThisMatch += actualInfluence;

    // Apply vote power to match
    if (side === 'A') {
      match.votesA += actualInfluence;
      this.totalAudiencePoolA += effectiveWagerForInfluence;
    } else {
      match.votesB += actualInfluence;
      this.totalAudiencePoolB += effectiveWagerForInfluence;
    }

    // Store active bet
    this.activeAudienceBet = {
      matchId: match.id,
      side,
      fighterName: chosen.name,
      wager,
      asset,
      odds,
      potentialPayout,
      voteInfluence: actualInfluence,
      placedAt: Date.now(),
      status: 'active',
      claimStatus: 'unclaimed'
    };

    // Asynchronously synchronize wager to ledger API with idempotency key
    if (typeof fetch !== 'undefined') {
      const amountUnits = isSol ? Math.round(wager * 1_000_000_000) : Math.round(wager);
      const activeSolWallet = (typeof window !== 'undefined' && (window as any)?.solana?.publicKey?.toBase58?.()) || null;
      fetch(`/api/battles/${match.id}/wagers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          side,
          amount: amountUnits,
          asset,
          idempotencyKey,
          solanaAddress: activeSolWallet
        })
      }).then(async res => {
        if (res.ok) {
          const data = await res.json();
          if (this.activeAudienceBet && data.wagerId) {
            this.activeAudienceBet.wagerId = data.wagerId;
          }
        } else {
          const errData = await res.json().catch(() => ({}));
          this.pushCasterCommentary('Nova', `⚠️ PREDICTION REJECTED: ${errData.error || 'Check wallet balance & Web3 connection'}`);
          if (this.activeAudienceBet) {
            this.activeAudienceBet.status = 'cancelled';
          }
        }
      }).catch(() => {
        // Offline / simulated fallback
      });
    }

    // Audio & Haptic Feedback
    SoundFx.playSuccess();
    SoundFx.playBalatroChime();

    // Spawn floating feedback
    const currencyLabel = isSol ? `${wager} SOL` : `${wager} 🪙`;
    this.spawnFloatingCrit(side, `🎯 PREDICTION ${currencyLabel} (+${actualInfluence} VOTES)`);
    this.pushCasterCommentary('Apex', `🔮 PREDICTION LOCKED: Spectator allocated ${currencyLabel} on ${chosen.name.split(' ')[0]} @ ${odds}x! (${actualInfluence} Quadratic Votes applied)`);

    // Screen spark & shake
    const frame = document.querySelector(`.card-side-${side.toLowerCase()}`);
    if (frame) {
      this.spawnSparks(frame as HTMLElement, side === 'A' ? '#06b6d4' : '#ec4899');
    }

    this.updateVoteMeterUi();
    this.render();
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

  checkKnockoutCondition(): boolean {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return false;
    if (this.matchPhase !== 'active' && this.matchPhase !== 'domination') return false;

    const totalDuration = MAX_ROUND_DURATION_SECONDS;
    if (!this.judgeAgent.canTriggerTko(match.votesA, match.votesB, this.timeLeft, totalDuration)) {
      return false;
    }

    const total = match.votesA + match.votesB;
    const pctA = (match.votesA / total) * 100;
    const pctB = 100 - pctA;

    if (pctA >= 75 && (match.votesA - match.votesB) >= 20) {
      this.resolveMatchWinner('tko');
      return true;
    }
    if (pctB >= 75 && (match.votesB - match.votesA) >= 20) {
      this.resolveMatchWinner('tko');
      return true;
    }
    return false;
  }

  triggerSuddenDeath(): void {
    if (this.subTickInterval) {
      clearInterval(this.subTickInterval);
      this.subTickInterval = null;
    }
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }

    this.isSuddenDeath = true;
    this.matchPhase = 'suddendeath';
    this.timeLeft = SUDDEN_DEATH_DURATION_SECONDS; // 15 seconds overtime sprint
    SoundFx.playAlarm();
    this.pushCasterCommentary(
      'Apex',
      `🚨 DEADLOCK REACHED! 15-SECOND SUDDEN DEATH OVERCLOCK ACTIVATED! 2X VOTES ACTIVE!`
    );
    this.triggerScreenShake();
    this.triggerStoppageScreenFlash();
    this.updateTimerUi();

    let suddenSubTick = 0;
    this.subTickInterval = setInterval(() => {
      suddenSubTick++;
      const cur = this.getCurrentMatch();
      if (cur && cur.playerA && cur.playerB && this.matchPhase === 'suddendeath') {
        const micro = this.judgeAgent.getBalancedMicroVote(cur.votesA, cur.votesB, this.timeLeft, SUDDEN_DEATH_DURATION_SECONDS);
        if (micro.targetSide === 'A') cur.votesA += micro.voteAmount * 2;
        else cur.votesB += micro.voteAmount * 2;
        this.updateVoteMeterUi();
      }

      if (suddenSubTick % 4 === 0) {
        this.timeLeft--;
        SoundFx.playPop();
        this.updateTimerUi();

        if (this.timeLeft <= 0) {
          if (this.subTickInterval) {
            clearInterval(this.subTickInterval);
            this.subTickInterval = null;
          }
          this.resolveMatchWinner('suddendeath');
        }
      }
    }, 250);

    this.render();
  }

  judgeCallTime(reason: string = 'Judge ruling', forceInstant: boolean = false): void {
    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;
    if (this.matchPhase !== 'active' && this.matchPhase !== 'domination' && this.matchPhase !== 'suddendeath') return;

    const elapsedSeconds = MAX_ROUND_DURATION_SECONDS - this.timeLeft;
    // Guard: Opening sparring grace period protection
    if (elapsedSeconds < MIN_SPARRING_WINDOW_SECONDS && reason !== 'Operator fast-forward' && !forceInstant) {
      SoundFx.playPop();
      this.pushCasterCommentary(
        'Apex',
        `🛡️ SPARRING WINDOW ACTIVE: Presiding Judge cannot strike gavel yet! Allow fighters to clash for at least ${MIN_SPARRING_WINDOW_SECONDS}s (${MIN_SPARRING_WINDOW_SECONDS - elapsedSeconds}s remaining).`
      );
      return;
    }

    const isImmediate = forceInstant || reason === 'Operator fast-forward' || this.gavelCountdownSeconds !== null;

    if (!isImmediate) {
      // Jackbox Games Pattern: Initiate 3-Second "Gavel Drop / Final Call" Countdown
      this.gavelCountdownSeconds = 3;
      SoundFx.playGavelKnock();
      this.pushCasterCommentary(
        'Apex',
        `⚖️ GAVEL INITIATED! Presiding Judge called time! 3 SECONDS FOR FINAL VOTES! (Click Gavel or press G again to slam now)`
      );
      this.updateTimerUi();

      if (this.gavelCountdownTimer) clearInterval(this.gavelCountdownTimer);
      this.gavelCountdownTimer = setInterval(() => {
        if (this.gavelCountdownSeconds === null) {
          clearInterval(this.gavelCountdownTimer);
          this.gavelCountdownTimer = null;
          return;
        }
        this.gavelCountdownSeconds--;
        SoundFx.playPop();
        this.updateTimerUi();

        if (this.gavelCountdownSeconds <= 0) {
          clearInterval(this.gavelCountdownTimer);
          this.gavelCountdownTimer = null;
          this.gavelCountdownSeconds = null;
          this.judgeCallTime('Gavel countdown expired', true);
        }
      }, 1000);
      return;
    }

    // Immediate Hard Strike
    if (this.gavelCountdownTimer) {
      clearInterval(this.gavelCountdownTimer);
      this.gavelCountdownTimer = null;
    }
    this.gavelCountdownSeconds = null;

    if (this.subTickInterval) {
      clearInterval(this.subTickInterval);
      this.subTickInterval = null;
    }
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }

    SoundFx.playGavelKnock();
    SoundFx.playTkoImpact();
    SoundFx.playAirhorn();
    this.triggerScreenShake();
    this.triggerStoppageScreenFlash();

    this.pushCasterCommentary(
      'Apex',
      `⚖️ GAVEL STRUCK! Presiding Judge calls time at ${this.formatTimer(this.timeLeft)} (${elapsedSeconds}s into round)! Final verdict rendering!`
    );
    this.resolveMatchWinner('gavel');
  }

  fastForwardCurrentMatch(): void {
    this.judgeCallTime('Operator fast-forward', true);
  }

  triggerStoppageScreenFlash(): void {
    if (typeof document === 'undefined') return;
    const flashEl = document.createElement('div');
    flashEl.className = 'stoppage-screen-flash';
    document.body.appendChild(flashEl);
    setTimeout(() => {
      flashEl.remove();
    }, 200);
  }

  resolveMatchWinner(resolutionType: 'tko' | 'buzzer' | 'suddendeath' | 'gavel' | 'consensus' | 'unanimous' | 'split' = 'buzzer'): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.gavelCountdownTimer) {
      clearInterval(this.gavelCountdownTimer);
      this.gavelCountdownTimer = null;
    }
    this.gavelCountdownSeconds = null;
    this.isHypeFrenzy = false;

    const match = this.getCurrentMatch();
    if (!match || !match.playerA || !match.playerB) return;

    // Check for Sudden Death Overclock if timer buzzer and close tie
    if (resolutionType === 'buzzer' && !this.isSuddenDeath) {
      if (this.judgeAgent.shouldTriggerSuddenDeath(match.votesA, match.votesB, this.isSuddenDeath)) {
        this.triggerSuddenDeath();
        return;
      }
    }

    this.isSuddenDeath = false;
    this.matchPhase = 'resolved';

    // Parse aesthetic scores
    const parseScore = (s?: string) => {
      if (!s) return 90;
      const num = parseInt(s.replace(/[^0-9]/g, ''), 10);
      return isNaN(num) ? 90 : num;
    };
    const aesA = parseScore(match.playerA.aestheticScore);
    const aesB = parseScore(match.playerB.aestheticScore);

    // Composite scoring
    const compositeA = match.votesA + (aesA * 0.5);
    const compositeB = match.votesB + (aesB * 0.5);

    const isAWinner = resolutionType === 'tko' 
      ? match.votesA >= match.votesB 
      : compositeA >= compositeB;

    const roundDuration = Math.max(1, MAX_ROUND_DURATION_SECONDS - this.timeLeft);

    match.winner = isAWinner ? match.playerA : match.playerB;
    match.loser = isAWinner ? match.playerB : match.playerA;
    match.status = 'completed';
    match.resolutionType = resolutionType;
    match.roundDurationSeconds = roundDuration;
    match.finalScore = `${Math.max(match.votesA, match.votesB)} - ${Math.min(match.votesA, match.votesB)}`;

    // Sound FX & Audio Micro-Feedback
    if (resolutionType === 'tko') {
      SoundFx.playTkoImpact();
      SoundFx.playAirhorn();
      SoundFx.playSubDrop();
      this.triggerScreenShake();
      this.pushCasterCommentary('Apex', `⚡ TECHNICAL KNOCKOUT! ${match.winner.name} crushes the clash reactor with a dominant 75%+ lead!`);
    } else if (resolutionType === 'gavel') {
      SoundFx.playTkoImpact();
      SoundFx.playAirhorn();
      this.triggerScreenShake();
      this.pushCasterCommentary('Apex', `⚖️ GAVEL VERDICT! Presiding Judge calls the decision! ${match.winner.name} victorious after ${this.formatTimer(roundDuration)} (${roundDuration}s)!`);
    } else if (resolutionType === 'consensus') {
      SoundFx.playVictoryFanfare();
      SoundFx.playSubDrop();
      this.triggerScreenShake();
      this.pushCasterCommentary('Apex', `🤝 MATHEMATICAL CONSENSUS REACHED! Insurmountable deficit with ${this.timeLeft}s left. Stoppage called — ${match.winner.name} wins!`);
    } else if (resolutionType === 'suddendeath') {
      SoundFx.playVictoryFanfare();
      SoundFx.playAirhorn();
      this.pushCasterCommentary('Apex', `🚨 OVERTIME BUZZER! ${match.winner.name} breaks the tie in Sudden Death!`);
    } else {
      // Classification into Unanimous vs Split decision based on composite score & vote margin
      const decisionClass = this.judgeAgent.classifyDecisionMargin(compositeA, compositeB, match.votesA, match.votesB);
      resolutionType = decisionClass;
      match.resolutionType = decisionClass;
      if (decisionClass === 'unanimous') {
        SoundFx.playVictoryFanfare();
        SoundFx.playBuzzer();
        this.pushCasterCommentary('Apex', `🏆 UNANIMOUS DECISION! Judges and audience stand united for ${match.winner.name} after 3:00 regulation!`);
      } else {
        SoundFx.playVictoryFanfare();
        SoundFx.playPop();
        this.pushCasterCommentary('Apex', `⚖️ SPLIT DECISION! A razor-close clash decided by fraction of a composite point! ${match.winner.name} edges out victory, and ${match.loser.name} earns the Split Decision Grit Bonus!`);
      }
    }

    this.triggerStoppageScreenFlash();

    // Award round win REP
    const repEarned = this.activeRoundKey === 'grandFinal' ? 1500 : (this.activeRoundKey === 'semiFinals' ? 100 : 50);
    if (match.winner.id === 'user') {
      this.prestigeManager?.addReputation('user', repEarned, `Tournament ${this.activeRoundKey} Victory`);
    }

    // Settle Active Audience Sports Bet
    let settledBetObj: ActiveAudienceBet | null = null;
    if (this.activeAudienceBet && this.activeAudienceBet.matchId === match.id) {
      const wonBet = (this.activeAudienceBet.side === 'A' && isAWinner) || (this.activeAudienceBet.side === 'B' && !isAWinner);
      const isSol = this.activeAudienceBet.asset === 'SOL_DEVNET';
      const currencySymbol = isSol ? 'SOL' : 'CREDITS';
      if (wonBet) {
        this.activeAudienceBet.status = 'won';
        this.activeAudienceBet.claimStatus = 'unclaimed';
        const payout = this.activeAudienceBet.potentialPayout;
        if (this.walletManager && typeof this.walletManager.addFunds === 'function') {
          const payoutUsd = isSol ? Math.round(payout * (this.walletManager.solPrice || 165)) : payout;
          this.walletManager.addFunds(payoutUsd, `Prediction Payout on ${this.activeAudienceBet.fighterName} (${this.activeAudienceBet.odds}x)`);
        }
        SoundFx.playBalatroChime();
        this.pushCasterCommentary('Apex', `🔮 PREDICTION HIT! Forecasters on ${this.activeAudienceBet.fighterName} earned +${payout} ${currencySymbol}!`);
      } else {
        this.activeAudienceBet.status = 'lost';
        this.activeAudienceBet.claimStatus = 'forfeited';
        this.pushCasterCommentary('Nova', `📉 PREDICTION FORFEITED: Spectator stake (-${this.activeAudienceBet.wager} ${currencySymbol}) surrendered to winning pool.`);
      }
      settledBetObj = { ...this.activeAudienceBet };
      this.lastSettledBet = settledBetObj;
    } else {
      this.lastSettledBet = null;
    }


    // Calculate official 3-Judge Scorecard Panel using international 10-Point Must System
    const panelScorecard = this.judgeAgent.calculateJudgeScorecards(
      match.votesA,
      match.votesB,
      aesA,
      aesB,
      compositeA,
      compositeB
    );

    const officialStoppageTime = (resolutionType === 'unanimous' || resolutionType === 'split')
      ? '3:00 / 3:00 (Full Regulation)'
      : `${this.formatTimer(roundDuration)} / 3:00 Max`;

    match.officialStoppageTime = officialStoppageTime;
    match.panelScorecard = panelScorecard;

    // Authoritatively synchronize Judge Ruling and Parimutuel Settlement to Backend Ledger
    if (typeof fetch !== 'undefined' && match.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(match.id)) {
      fetch(`/api/battles/${match.id}/judge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          winningSide: isAWinner ? 'A' : 'B',
          resolutionType,
          officialStoppageTime,
          panelScorecard
        })
      }).then(async (res) => {
        if (res.ok) {
          const rulingData = await res.json();
          if (rulingData.settlement_digest) {
            (match as any).serverSettlementDigest = rulingData.settlement_digest;
            this.render();
          }
        }
      }).catch(() => {
        // Fallback gracefully for local-only mock matches
      });
    }

    // Match resolution data for modal overlay
    this.matchResolutionData = {
      winner: match.winner,
      loser: match.loser,
      type: resolutionType,
      roundDurationSeconds: roundDuration,
      officialStoppageTime,
      panelScorecard,
      votesA: match.votesA,
      votesB: match.votesB,
      aestheticA: aesA,
      aestheticB: aesB,
      scoreA: Math.round(compositeA),
      scoreB: Math.round(compositeB),
      repEarned
    };

    // Check if user was a competitor and lost
    const userWasCompetitor = match.playerA.id === 'user' || match.playerB.id === 'user';
    const userWon = match.winner.id === 'user';

    // Record player career match result and calculate ELO
    if (userWasCompetitor) {
      const isUserA = match.playerA.id === 'user';
      const userPlayer = isUserA ? match.playerA : match.playerB;
      const opponent = isUserA ? match.playerB : match.playerA;
      const oppId = opponent?.id || 'c1';
      const oppUser = this.prestigeManager?.getUser(oppId);
      const opponentElo = oppUser?.career?.elo || 1500;

      const eloDelta = this.prestigeManager?.recordMatchResult(
        'user',
        userWon,
        this.activeRoundKey === 'grandFinal',
        userWon && this.activeRoundKey === 'grandFinal' ? 350 : 0,
        {
          opponentName: opponent.name,
          opponentAvatar: opponent.avatarEmoji || '⚡',
          opponentRole: opponent.role || 'Competitor',
          opponentElo,
          userCardImage: userPlayer.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg',
          opponentCardImage: opponent.card?.image || '/assets/cyber_press_1788289745123.jpg',
          scoreUser: isUserA ? Math.round(compositeA) : Math.round(compositeB),
          scoreOpponent: isUserA ? Math.round(compositeB) : Math.round(compositeA),
          roundKey: this.activeRoundKey,
          aestheticScore: isUserA ? aesA : aesB,
          resolutionType,
          isTko: resolutionType === 'tko',
          isSuddenDeath: resolutionType === 'suddendeath',
          isGavel: resolutionType === 'gavel',
          isConsensus: resolutionType === 'consensus'
        }
      );
      (this as any).lastEloDelta = eloDelta;
    }

    // Capture rich match resolution details for the Standings Intermission Break
    const isUserA = match.playerA.id === 'user';
    const opponent = isUserA ? match.playerB : match.playerA;
    const playerA = match.playerA;
    const playerB = match.playerB;

    const betResult = settledBetObj ? {
      hadBet: true,
      wonBet: settledBetObj.status === 'won',
      fighterName: settledBetObj.fighterName,
      wager: settledBetObj.wager,
      odds: settledBetObj.odds,
      payout: settledBetObj.status === 'won' ? settledBetObj.potentialPayout : 0,
      netProfit: settledBetObj.status === 'won'
        ? (settledBetObj.potentialPayout - settledBetObj.wager)
        : -settledBetObj.wager
    } : null;

    this.lastCompletedMatch = {
      label: match.label,
      roundKey: this.activeRoundKey,
      opponentName: opponent?.name || 'Contender',
      opponentAvatar: opponent?.avatarEmoji || '⚡',
      opponentRole: opponent?.role || 'Competitor',
      scoreUser: isUserA ? Math.round(compositeA) : Math.round(compositeB),
      scoreOpponent: isUserA ? Math.round(compositeB) : Math.round(compositeA),
      userWon,
      resolutionType,
      roundDurationSeconds: roundDuration,
      officialStoppageTime,
      panelScorecard,
      eloDelta: (this as any).lastEloDelta || null,
      repEarned,
      contenderA: {
        id: playerA?.id || 'pA',
        name: playerA?.name || 'Contender A',
        role: playerA?.role || 'Challenger',
        image: playerA?.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg',
        votes: match.votesA,
        isWinner: match.winner?.id === playerA?.id
      },
      contenderB: {
        id: playerB?.id || 'pB',
        name: playerB?.name || 'Contender B',
        role: playerB?.role || 'Challenger',
        image: playerB?.card?.image || '/assets/cyber_press_1788289745123.jpg',
        votes: match.votesB,
        isWinner: match.winner?.id === playerB?.id
      },
      betResult
    };

    if (userWasCompetitor && !userWon) {
      // User lost
      const consolationRep = this.activeRoundKey === 'grandFinal' ? 600 : (this.activeRoundKey === 'semiFinals' ? 350 : 100);
      this.prestigeManager?.addReputation('user', consolationRep, `Tournament ${this.activeRoundKey} Consolation`);
      this.activeModal = null;
      this.startIntermissionBreak(this.activeRoundKey === 'quarterFinals' ? 'semiFinals' : 'grandFinal');
      return;
    }

    if (this.activeRoundKey === 'grandFinal') {
      match.status = 'completed';
      this.bracket.champion = match.winner;
      this.activeModal = null;
      this.startIntermissionBreak('grandFinal');
      return;
    }

    // Mid-Round: advance bracket in background and go DIRECTLY to Card 1
    this.activeModal = null;
    this.advanceBracketNode(match);
  }

  advanceBracketNode(currentMatch: BattleMatch): void {
    if (this.activeRoundKey === 'quarterFinals') {
      this.bracket.semiFinals[0].playerA = currentMatch.winner;
      this.autoSimulateRemainingQuarterFinals();
    } else if (this.activeRoundKey === 'semiFinals') {
      this.bracket.grandFinal[0].playerA = currentMatch.winner;
      this.autoSimulateRemainingSemiFinals();
    } else if (this.activeRoundKey === 'grandFinal' && currentMatch.winner) {
      currentMatch.status = 'completed';
      this.bracket.champion = currentMatch.winner;
      this.startIntermissionBreak('grandFinal');
    }
  }

  autoSimulateRemainingQuarterFinals(): void {
    this.matchPhase = 'rapidsim';

    // Simulate QF #2: Elena Vance vs Mira Sol
    const qf2 = this.bracket.quarterFinals[1];
    qf2.votesA = 34;
    qf2.votesB = 26;
    qf2.winner = qf2.playerA; // Elena
    qf2.loser = qf2.playerB; // Mira
    qf2.status = 'completed';
    qf2.resolutionType = 'gavel';
    qf2.roundDurationSeconds = 142;
    qf2.finalScore = '34 - 26';
    this.bracket.semiFinals[0].playerB = qf2.winner;

    // Simulate QF #3: Ren Kuroda vs Vesper Nyx
    const qf3 = this.bracket.quarterFinals[2];
    qf3.votesA = 31;
    qf3.votesB = 28;
    qf3.winner = qf3.playerA; // Ren
    qf3.loser = qf3.playerB; // Vesper
    qf3.status = 'completed';
    qf3.resolutionType = 'split';
    qf3.roundDurationSeconds = 180;
    qf3.finalScore = '31 - 28 (Split)';
    this.bracket.semiFinals[1].playerA = qf3.winner;

    // Simulate QF #4: Chloe Chen vs Zane Vance
    const qf4 = this.bracket.quarterFinals[3];
    qf4.votesA = 35;
    qf4.votesB = 24;
    qf4.winner = qf4.playerA; // Chloe
    qf4.loser = qf4.playerB; // Zane
    qf4.status = 'completed';
    qf4.resolutionType = 'tko';
    qf4.roundDurationSeconds = 95;
    qf4.finalScore = '35 - 24 (TKO)';
    this.bracket.semiFinals[1].playerB = qf4.winner;

    // Update semi-finals match readiness
    this.bracket.semiFinals[0].status = 'live';
    this.bracket.semiFinals[1].status = 'upcoming';

    this.pushCasterCommentary('Apex', `QUARTER-FINALS RESOLVED! Elena Vance, Ren Kuroda, and Chloe Chen advance!`);
    SoundFx.playCasterRadio();

    // Directly start automated card reel (no bracket tab switch!)
    this.startIntermissionBreak('semiFinals');
  }

  autoSimulateRemainingSemiFinals(): void {
    this.matchPhase = 'rapidsim';

    // Simulate SF #2: Ren Kuroda vs Chloe Chen
    const sf2 = this.bracket.semiFinals[1];
    sf2.votesA = 36;
    sf2.votesB = 32;
    sf2.winner = sf2.playerA; // Ren
    sf2.loser = sf2.playerB; // Chloe
    sf2.status = 'completed';
    sf2.resolutionType = 'consensus';
    sf2.roundDurationSeconds = 158;
    sf2.finalScore = '36 - 32';
    this.bracket.grandFinal[0].playerB = sf2.winner;
    this.bracket.grandFinal[0].status = 'live';

    this.pushCasterCommentary('Nova', `SEMI-FINAL #2 COMPLETE! Ren Kuroda secures the other Grand Final spot!`);
    SoundFx.playCasterRadio();

    // Directly start automated card reel (no bracket tab switch!)
    this.startIntermissionBreak('grandFinal');
  }

  startIntermissionBreak(nextRound: 'semiFinals' | 'grandFinal'): void {
    if (this.intermissionTimer) clearInterval(this.intermissionTimer);
    if (this.cardStepTimer) clearTimeout(this.cardStepTimer);

    this.isIntermissionBreak = true;
    this.pendingNextRoundKey = nextRound;
    this.activeTab = 'standings';
    this.eventBus.emit('tab-change', { tab: 'standings' });
    this.pushCasterCommentary('Apex', `ROUND RESOLVED: Presenting the duel recap card, ladder standing, and next matchup.`);
    SoundFx.playCasterRadio();
    SoundFx.playBalatroChime(3);

    this.advanceToCardStep(0);
  }

  advanceToCardStep(step: number): void {
    if (this.cardStepTimer) {
      clearTimeout(this.cardStepTimer);
      this.cardStepTimer = null;
    }
    if (this.intermissionTimer) {
      clearInterval(this.intermissionTimer);
      this.intermissionTimer = null;
    }

    this.cardStep = step;
    if (step === 0) {
      if (this.isAudience) {
        if (this.lastCompletedMatch?.betResult?.wonBet) {
          SoundFx.playVictoryFanfare();
          SoundFx.playBalatroChime(5);
        } else if (this.lastCompletedMatch?.betResult?.hadBet) {
          SoundFx.playTkoImpact();
        } else {
          SoundFx.playPop();
        }
      } else {
        if (this.lastCompletedMatch?.userWon) {
          SoundFx.playVictoryFanfare();
          SoundFx.playBalatroChime(4);
        } else {
          SoundFx.playTkoImpact();
        }
      }
    } else if (step === 1) {
      SoundFx.playPop();
      SoundFx.playBalatroChime(3);
    } else if (step === 2) {
      SoundFx.playOverclock();
      SoundFx.playCasterRadio();
    }
    this.render();

    if (step === 0) {
      // Card 1 automatically transitions to Card 2 after 2.8s
      this.cardStepTimer = setTimeout(() => {
        this.advanceToCardStep(1);
      }, 2800);
    } else if (step === 1) {
      // Card 2 automatically transitions to Card 3 after 2.8s
      this.cardStepTimer = setTimeout(() => {
        this.advanceToCardStep(2);
      }, 2800);
    } else if (step === 2) {
      // Card 3 starts countdown to auto-launch next clash
      this.intermissionSecondsLeft = 3;
      this.intermissionTimer = setInterval(() => {
        this.intermissionSecondsLeft--;
        SoundFx.playPop();
        const timerEl = document.getElementById('intermission-timer-val');
        if (timerEl) {
          timerEl.textContent = `${Math.max(0, this.intermissionSecondsLeft)}`;
        }

        if (this.intermissionSecondsLeft <= 0) {
          clearInterval(this.intermissionTimer);
          this.intermissionTimer = null;
          this.endIntermissionAndStartNextMatch();
        }
      }, 1000);
    }
  }

  endIntermissionAndStartNextMatch(): void {
    if (this.intermissionTimer) {
      clearInterval(this.intermissionTimer);
      this.intermissionTimer = null;
    }
    if (this.cardStepTimer) {
      clearTimeout(this.cardStepTimer);
      this.cardStepTimer = null;
    }
    this.isIntermissionBreak = false;
    if (this.pendingNextRoundKey) {
      this.activeRoundKey = this.pendingNextRoundKey;
      this.pendingNextRoundKey = null;
    }
    this.activeMatchIndex = 0;
    this.matchPhase = 'active';
    this.userVotedSide = null;
    this.activeTab = 'clash';
    this.eventBus.emit('tab-change', { tab: 'clash' });
    this.startMatchCountdown();
    this.render();
  }

  getNextUpcomingMatch(): {
    label: string;
    opponent: BattleChallenger | null;
    match?: BattleMatch | null;
    playerA?: BattleChallenger | null;
    playerB?: BattleChallenger | null;
  } {
    if (this.bracket.champion) {
      return { label: 'Tournament Concluded', opponent: null, match: null, playerA: null, playerB: null };
    }

    if (this.isAudience) {
      const qfNext = this.bracket.quarterFinals.find(m => m.status !== 'completed' && !m.winner);
      if (qfNext) {
        return {
          label: qfNext.label,
          opponent: qfNext.playerB || null,
          match: qfNext,
          playerA: qfNext.playerA || null,
          playerB: qfNext.playerB || null
        };
      }
      const sfNext = this.bracket.semiFinals.find(m => m.status !== 'completed' && !m.winner);
      if (sfNext) {
        return {
          label: sfNext.label,
          opponent: sfNext.playerB || null,
          match: sfNext,
          playerA: sfNext.playerA || null,
          playerB: sfNext.playerB || null
        };
      }
      const gf = this.bracket.grandFinal[0];
      return {
        label: gf.label,
        opponent: gf.playerB || null,
        match: gf,
        playerA: gf.playerA || null,
        playerB: gf.playerB || null
      };
    }

    if (this.activeRoundKey === 'quarterFinals') {
      if (this.bracket.quarterFinals[0].winner) {
        const sf1 = this.bracket.semiFinals[0];
        const opponent = sf1.playerA?.id === 'user' ? sf1.playerB : sf1.playerA;
        return { label: 'Semi-Finals #1', opponent: opponent || this.bracket.quarterFinals[1].playerA, match: sf1, playerA: sf1.playerA, playerB: sf1.playerB };
      }
      const qf1 = this.bracket.quarterFinals[0];
      const opponent = qf1.playerA?.id === 'user' ? qf1.playerB : qf1.playerA;
      return { label: 'Quarter-Finals #1', opponent: opponent || this.bracket.quarterFinals[0].playerB, match: qf1, playerA: qf1.playerA, playerB: qf1.playerB };
    }
    if (this.activeRoundKey === 'semiFinals') {
      if (this.bracket.semiFinals[0].winner) {
        const gf = this.bracket.grandFinal[0];
        const opponent = gf.playerA?.id === 'user' ? gf.playerB : gf.playerA;
        return { label: 'Grand Championship Final', opponent: opponent || this.bracket.semiFinals[1].playerA, match: gf, playerA: gf.playerA, playerB: gf.playerB };
      }
      const sf1 = this.bracket.semiFinals[0];
      const opponent = sf1.playerA?.id === 'user' ? sf1.playerB : sf1.playerA;
      return { label: 'Semi-Finals #1', opponent: opponent || this.bracket.quarterFinals[1].playerA, match: sf1, playerA: sf1.playerA, playerB: sf1.playerB };
    }
    if (this.activeRoundKey === 'grandFinal') {
      const gf = this.bracket.grandFinal[0];
      const opponent = gf.playerA?.id === 'user' ? gf.playerB : gf.playerA;
      return { label: 'Grand Championship Final', opponent: opponent || this.bracket.semiFinals[1].playerA, match: gf, playerA: gf.playerA, playerB: gf.playerB };
    }
    return { label: 'Quarter-Finals #1', opponent: this.bracket.quarterFinals[0].playerB, match: this.bracket.quarterFinals[0], playerA: this.bracket.quarterFinals[0].playerA, playerB: this.bracket.quarterFinals[0].playerB };
  }

  spectateRemainingTournament(): void {
    this.activeModal = null;
    this.isAudience = true;
    this.pushCasterCommentary('Apex', `👁️ SPECTATOR OVERRIDE: Audience mode engaged! Simulating remaining tournament matches to championship completion!`);

    if (this.activeRoundKey === 'quarterFinals') {
      const qf1 = this.bracket.quarterFinals[0];
      if (!qf1.winner && qf1.playerA && qf1.playerB) {
        qf1.winner = qf1.playerB || qf1.playerA;
        qf1.loser = qf1.playerA || qf1.playerB;
        qf1.status = 'completed';
        qf1.finalScore = `${qf1.votesB} - ${qf1.votesA}`;
      }
      this.bracket.semiFinals[0].playerA = qf1.winner;
      this.autoSimulateRemainingQuarterFinals();
    } else if (this.activeRoundKey === 'semiFinals') {
      const sf1 = this.bracket.semiFinals[0];
      if (!sf1.winner && sf1.playerA && sf1.playerB) {
        sf1.winner = sf1.playerB || sf1.playerA;
        sf1.loser = sf1.playerA || sf1.playerB;
        sf1.status = 'completed';
        sf1.votesA = 28;
        sf1.votesB = 35;
        sf1.finalScore = '35 - 28';
      }
      this.bracket.grandFinal[0].playerA = sf1.winner;
      this.autoSimulateRemainingSemiFinals();
    } else if (this.activeRoundKey === 'grandFinal') {
      const gf = this.bracket.grandFinal[0];
      if (!gf.winner && gf.playerA && gf.playerB) {
        gf.winner = gf.playerB || gf.playerA;
        gf.loser = gf.playerA || gf.playerB;
        gf.status = 'completed';
        gf.votesA = 33;
        gf.votesB = 38;
        gf.finalScore = '38 - 33';
      }
      this.bracket.champion = gf.winner;
      this.showChampionPodium();
    }
    this.render();
  }

  showChampionPodium(): void {
    this.matchPhase = 'champion';
    this.activeModal = 'champion';
    this.activeTab = 'standings';
    this.eventBus.emit('tab-change', { tab: 'standings' });

    const champ = this.bracket.champion || this.getCurrentMatch()?.winner;
    if (champ) {
      this.bracket.champion = champ;
      if (champ.id === 'user') {
        this.prestigeManager?.addReputation('user', 1500, 'World Invitational Grand Champion');
        if (this.walletManager && typeof this.walletManager.addFunds === 'function') {
          this.walletManager.addFunds(350, 'World Championship 1st Place Cash Dividend');
        }
      }
    }

    SoundFx.playChampionshipTrophy();
    SoundFx.playCoinShower();
    this.eventBus.emit('trigger-firework', { emoji: '👑' });
    this.pushCasterCommentary('Apex', `👑 WE HAVE A WORLD CHAMPION! ${champ?.name} reigns supreme in the DreamBees Arena!`);

    this.render();
  }

  resetTournament(): void {
    this.cleanup();

    this.activeRoundKey = 'quarterFinals';
    this.activeMatchIndex = 0;
    this.activeModal = null;
    this.rapidSimData = null;
    this.matchResolutionData = null;
    this.matchPhase = 'active';
    this.isSuddenDeath = false;
    this.userVotedSide = null;
    this.comboCount = 0;
    this.isAudience = false;

    // Deduct entry fee on reset
    this.deductEntryCredits();

    // Re-initialize 8-Player bracket
    this.bracket = this.createInitialBracket();

    SoundFx.playSuccess();
    this.startMatchCountdown();
    this.render();
  }

  deductEntryCredits(): void {
    if (this.walletManager && typeof this.walletManager.deduct === 'function') {
      try {
        this.walletManager.deduct(100, 'Ranked Tournament Entry (8-Player Battle Royale)');
      } catch (_e) {
        // Safe fallback
      }
    }
  }

  instantSimulateToChampion(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.subTickInterval) {
      clearInterval(this.subTickInterval);
      this.subTickInterval = null;
    }
    this.activeModal = null;
    this.selectedRecapMatch = null;
    this.pushCasterCommentary('Apex', `⚡ RAPID SIMULATE: Tournament conducted to Grand Championship conclusion!`);

    // Complete Quarter-Finals if not complete
    this.bracket.quarterFinals.forEach((qf, i) => {
      if (!qf.winner && qf.playerA && qf.playerB) {
        qf.winner = qf.playerA;
        qf.loser = qf.playerB;
        qf.status = 'completed';
        qf.resolutionType = i === 1 ? 'gavel' : (i === 3 ? 'tko' : 'buzzer');
        qf.roundDurationSeconds = i === 1 ? 134 : (i === 3 ? 98 : 180);
        qf.votesA = 34 + i * 2;
        qf.votesB = 26 + i;
        qf.finalScore = `${qf.votesA} - ${qf.votesB}`;
      }
    });

    // Populate Semi-Finals
    this.bracket.semiFinals[0].playerA = this.bracket.quarterFinals[0].winner;
    this.bracket.semiFinals[0].playerB = this.bracket.quarterFinals[1].winner;
    this.bracket.semiFinals[1].playerA = this.bracket.quarterFinals[2].winner;
    this.bracket.semiFinals[1].playerB = this.bracket.quarterFinals[3].winner;

    // Complete Semi-Finals
    this.bracket.semiFinals.forEach((sf, i) => {
      sf.winner = sf.playerA;
      sf.loser = sf.playerB;
      sf.status = 'completed';
      sf.resolutionType = i === 1 ? 'consensus' : 'buzzer';
      sf.roundDurationSeconds = i === 1 ? 162 : 180;
      sf.votesA = 42 + i * 3;
      sf.votesB = 35 + i * 2;
      sf.finalScore = `${sf.votesA} - ${sf.votesB}`;
    });

    // Populate and Complete Grand Final
    const gf = this.bracket.grandFinal[0];
    gf.playerA = this.bracket.semiFinals[0].playerA;
    gf.playerB = this.bracket.semiFinals[1].playerA;
    gf.winner = gf.playerA;
    gf.loser = gf.playerB;
    gf.status = 'completed';
    gf.resolutionType = 'tko';
    gf.roundDurationSeconds = 112;
    gf.votesA = 52;
    gf.votesB = 38;
    gf.finalScore = '52 - 38 (TKO)';

    // Crown Champion
    this.bracket.champion = gf.winner;
    this.activeRoundKey = 'grandFinal';
    this.showChampionPodium();
  }

  cleanup(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.subTickInterval) {
      clearInterval(this.subTickInterval);
      this.subTickInterval = null;
    }
    if (this.comboTimer) {
      clearTimeout(this.comboTimer);
      this.comboTimer = null;
    }
    if (this.nitroIntervalA) {
      clearInterval(this.nitroIntervalA);
      this.nitroIntervalA = null;
    }
    if (this.intermissionTimer) {
      clearInterval(this.intermissionTimer);
      this.intermissionTimer = null;
    }
    if (this.cardStepTimer) {
      clearTimeout(this.cardStepTimer);
      this.cardStepTimer = null;
    }
    if (this.nitroIntervalB) {
      clearInterval(this.nitroIntervalB);
      this.nitroIntervalB = null;
    }
    if (this.highOctaneFx) {
      this.highOctaneFx.stop();
    }
    if (this.claimPollTimer) {
      clearInterval(this.claimPollTimer);
      this.claimPollTimer = null;
    }
    if ((this as any)._keyHandler) {
      window.removeEventListener('keydown', (this as any)._keyHandler);
      (this as any)._keyHandler = null;
    }
  }

  pollInFlightClaimStatus(withdrawalId?: string, wagerId?: string): void {
    if (!withdrawalId && !wagerId) return;
    if (this.claimPollTimer) {
      clearInterval(this.claimPollTimer);
      this.claimPollTimer = null;
    }

    let attempts = 0;
    this.claimPollTimer = setInterval(async () => {
      attempts++;
      if (attempts > 20 || !this.activeAudienceBet) {
        if (this.claimPollTimer) {
          clearInterval(this.claimPollTimer);
          this.claimPollTimer = null;
        }
        return;
      }

      try {
        const res = await fetch('/api/wallet/history', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const withdrawals = Array.isArray(data.withdrawals) ? data.withdrawals : [];
        const match = withdrawals.find((w: any) => w.id === withdrawalId);

        if (match) {
          if (match.state === 'confirmed' && match.signature) {
            if (this.claimPollTimer) {
              clearInterval(this.claimPollTimer);
              this.claimPollTimer = null;
            }
            if (this.activeAudienceBet) {
              this.activeAudienceBet.claimStatus = 'claimed';
              this.activeAudienceBet.claimSignature = match.signature;
              SoundFx.playBalatroChime();
              this.pushCasterCommentary('Apex', `🚀 ON-CHAIN CLAIM FINALIZED: Broadcast confirmed on Solana! Tx: ${match.signature.slice(0, 12)}...`);
              this.render();
            }
          } else if (match.state === 'cancelled') {
            if (this.claimPollTimer) {
              clearInterval(this.claimPollTimer);
              this.claimPollTimer = null;
            }
            if (this.activeAudienceBet) {
              this.activeAudienceBet.claimStatus = 'unclaimed';
              this.pushCasterCommentary('Nova', '⚠️ Withdrawal lease expired or cancelled. Winnings restored to claim slip.');
              this.render();
            }
          }
        }
      } catch {
        // Continue polling silently
      }
    }, 3000);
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
    const bracketTimer = document.getElementById('bracket-live-timer');
    const clockFill = document.getElementById('main-shot-clock-fill') as HTMLElement | null;
    const clockNeedle = document.getElementById('shot-clock-needle') as HTMLElement | null;
    const phaseLabel = document.getElementById('shot-clock-phase-label');
    const gavelBtn = document.getElementById('btn-judge-gavel');

    const formatted = this.formatTimer(this.timeLeft);
    const elapsed = Math.max(0, MAX_ROUND_DURATION_SECONDS - this.timeLeft);
    const progressPct = Math.min(100, Math.max(0, (elapsed / MAX_ROUND_DURATION_SECONDS) * 100));
    const isSparring = elapsed < MIN_SPARRING_WINDOW_SECONDS;

    if (timerVal) {
      timerVal.textContent = formatted;
    }
    if (bracketTimer) {
      bracketTimer.textContent = formatted;
    }
    if (clockFill) {
      clockFill.style.width = `${progressPct}%`;
    }
    if (clockNeedle) {
      clockNeedle.style.left = `${progressPct}%`;
    }

    const shotClockTrack = document.querySelector('.shot-clock-track');
    if (shotClockTrack) {
      if (this.isHypeFrenzy) shotClockTrack.classList.add('is-frenzy');
      else shotClockTrack.classList.remove('is-frenzy');
    }

    if (phaseLabel) {
      if (this.gavelCountdownSeconds !== null) {
        phaseLabel.innerHTML = `🚨 <strong>GAVEL DROPPING IN ${this.gavelCountdownSeconds}s</strong> • Final Flurry Active!`;
      } else if (this.isHypeFrenzy) {
        phaseLabel.innerHTML = `⚡ <strong>HYPE FRENZY SPEED WINDOW</strong> • 1.5x Combo Multiplier!`;
      } else if (isSparring) {
        phaseLabel.innerHTML = `🛡️ Opening Sparring (0:00 - 0:25) • <strong>${MIN_SPARRING_WINDOW_SECONDS - elapsed}s left</strong>`;
      } else if (this.timeLeft <= 10 && this.timeLeft > 0 && !this.isSuddenDeath) {
        phaseLabel.innerHTML = `⏱️ <strong>10s TIMEKEEPER WARNING</strong> • Ringside Clapper • Final Strikes!`;
      } else if (this.timeLeft <= 20 && !this.isSuddenDeath) {
        phaseLabel.innerHTML = `🔥 Climax Storm (Final 0:20) • <strong>${this.timeLeft}s left</strong>`;
      } else {
        phaseLabel.innerHTML = `⚖️ Deliberation Active • <strong>Gavel Armed</strong>`;
      }
    }

    if (timerBox) {
      if (this.timeLeft <= 10 && this.timeLeft > 0 && !this.isSuddenDeath) {
        timerBox.classList.add('ten-second-warning-pulse');
      } else {
        timerBox.classList.remove('ten-second-warning-pulse');
      }
    }

    if (gavelBtn) {
      if (this.gavelCountdownSeconds !== null) {
        gavelBtn.classList.add('is-countdown');
        gavelBtn.classList.remove('is-sparring', 'is-armed');
        gavelBtn.title = `Gavel Countdown in Flight! Click or press G to slam immediately (${this.gavelCountdownSeconds}s left)`;
        const labelSpan = gavelBtn.querySelector('.judge-gavel-label');
        if (labelSpan) labelSpan.textContent = `Striking in ${this.gavelCountdownSeconds}s... (Click to Slam)`;
        const iconSpan = gavelBtn.querySelector('.judge-gavel-icon');
        if (iconSpan) iconSpan.textContent = '⚡';
      } else if (isSparring) {
        gavelBtn.classList.remove('is-countdown');
        gavelBtn.classList.add('is-sparring');
        gavelBtn.classList.remove('is-armed');
        gavelBtn.title = `Opening Sparring Window: Gavel unlocks in ${MIN_SPARRING_WINDOW_SECONDS - elapsed}s`;
        const labelSpan = gavelBtn.querySelector('.judge-gavel-label');
        if (labelSpan) labelSpan.textContent = `Sparring (${MIN_SPARRING_WINDOW_SECONDS - elapsed}s)`;
        const iconSpan = gavelBtn.querySelector('.judge-gavel-icon');
        if (iconSpan) iconSpan.textContent = '🛡️';
      } else {
        gavelBtn.classList.remove('is-countdown', 'is-sparring');
        gavelBtn.classList.add('is-armed');
        gavelBtn.title = `Strike Gavel to call verdict immediately at ${formatted} (Hotkeys: G or F)`;
        const labelSpan = gavelBtn.querySelector('.judge-gavel-label');
        if (labelSpan) labelSpan.textContent = 'Strike Gavel (Call Time)';
        const iconSpan = gavelBtn.querySelector('.judge-gavel-icon');
        if (iconSpan) iconSpan.textContent = '⚖️';
      }
    }

    if (timerBox) {
      if (this.timeLeft <= 20 && this.timeLeft > 0) {
        timerBox.classList.add('urgent');
      } else {
        timerBox.classList.remove('urgent');
      }
    }
  }

  pushCasterCommentary(speaker: string, text: string): void {
    const tagClass = speaker === 'Apex' ? 'tag-apex' : 'tag-nova';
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

    // Auto-start tournament on first render if not already started
    if (!this.isTournamentStarted) {
      this.isTournamentStarted = true;
      this.deductEntryCredits();
      setTimeout(() => {
        this.startMatchCountdown();
      }, 300);
    }

    const match = this.getCurrentMatch();

    this.mountContainer.innerHTML = `
      <div class="tournament-arena-wrapper ${this.isSuddenDeath ? 'sudden-death-active' : ''}">
        <!-- Dynamic Page Content Body -->
        <div class="tournament-page-body">
          ${this.renderActivePageContent(match)}
        </div>
      </div>
    `;

    this.attachCommonHandlers();
  }

  renderActivePageContent(match?: BattleMatch): string {
    let screenContent = '';
    if (this.activeTab === 'bracket') {
      screenContent = this.renderBracketPage();
    } else if (this.activeTab === 'standings') {
      screenContent = this.renderStandingsPage();
    } else if (this.activeTab === 'leaderboard') {
      screenContent = this.renderLeaderboardPage();
    } else if (this.activeTab === 'career') {
      screenContent = this.renderCareerPage();
    } else {
      screenContent = this.renderMatchClashPage(match);
    }

    return `
      <div class="tournament-screen-view" id="screen-${this.activeTab}">
        ${screenContent}
      </div>
    `;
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
    const oddsA = this.getParimutuelOdds('A');
    const oddsB = this.getParimutuelOdds('B');

    const resData = this.matchResolutionData;

    return `
      <div style="display: flex; flex-direction: column; gap: 16px; position: relative;">
        <!-- Concurrent Match Broadcast Simulation Ticker Bar -->
        ${this.rapidSimData ? `
          <div class="bracket-sim-recap-bar">
            <div class="sim-recap-header">
              <div class="sim-recap-title">
                <span>⚡</span>
                <span>${this.rapidSimData.roundName}</span>
              </div>
              <span style="font-family: var(--font-mono); font-size: 11px; color: #fbbf24; font-weight: 800;">
                Live Automated Broadcast Simulation...
              </span>
            </div>
            <div class="sim-recap-matches-grid">
              ${this.rapidSimData.matches.map(m => `
                <div class="sim-match-item">
                  <span style="color: var(--text-secondary); font-weight: 700;">${m.label}</span>
                  <span class="sim-match-winner">👑 ${m.winnerName}</span>
                  <span class="sim-match-score">${m.score}</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${isReadyMatch && playerA && playerB ? `
          <div class="battle-royale-main-grid ${!this.isAudience ? 'is-challenger-booth' : ''}">
            <!-- MAIN CLASH ARENA STAGE (Left / Center) -->
            <div class="battle-arena-center" style="position: relative;">
              <!-- Sudden Death Warning Strobe Banner -->
              ${this.isSuddenDeath ? `
                <div class="sudden-death-banner">
                  <span>🚨</span>
                  <span>SUDDEN DEATH OVERCLOCK • 2X VOTES ACTIVE</span>
                </div>
              ` : ''}

              <div class="battle-top-status-bar">
                <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 12px; flex-wrap: wrap;">
                  <div class="battle-timer-box">
                    <span class="battle-timer-pulse"></span>
                    <span>${hasWinner && match?.winner ? `🏆 Winner: ${match.winner.name}!` : (this.isSuddenDeath ? `SUDDEN DEATH: <span id="battle-timer-seconds">${this.formatTimer(this.timeLeft)}</span>` : `Shot Clock: <span id="battle-timer-seconds">${this.formatTimer(this.timeLeft)}</span> <span class="judge-clock-badge">⚖️ Max 3m • Judge Controlled</span>`)}</span>
                  </div>

                  <!-- Presiding Judge Gavel / Call Time Action -->
                  ${!hasWinner ? (() => {
                    const elapsed = MAX_ROUND_DURATION_SECONDS - this.timeLeft;
                    const isSparring = elapsed < MIN_SPARRING_WINDOW_SECONDS;
                    return `
                      <button class="judge-gavel-btn ${isSparring ? 'is-sparring' : 'is-armed'}" id="btn-judge-gavel" title="${isSparring ? `Opening Sparring Window: Gavel unlocks in ${MIN_SPARRING_WINDOW_SECONDS - elapsed}s` : 'Strike Gavel to call verdict immediately (Hotkeys: G or F)'}">
                        <span class="judge-gavel-icon">${isSparring ? '🛡️' : '⚖️'}</span>
                        <span class="judge-gavel-label">${isSparring ? `Sparring (${MIN_SPARRING_WINDOW_SECONDS - elapsed}s)` : 'Strike Gavel (Call Time)'}</span>
                      </button>
                    `;
                  })() : ''}
                </div>

                <!-- 3-Minute Shot Clock Track with Sparring, Deliberation, and Climax Zones -->
                <div class="shot-clock-rail-wrap">
                  <div class="shot-clock-labels-row">
                    <span class="shot-clock-phase-label" id="shot-clock-phase-label">
                      ${(MAX_ROUND_DURATION_SECONDS - this.timeLeft) < MIN_SPARRING_WINDOW_SECONDS
                        ? `🛡️ Opening Sparring (0:00 - 0:25) • <strong>${MIN_SPARRING_WINDOW_SECONDS - (MAX_ROUND_DURATION_SECONDS - this.timeLeft)}s left</strong>`
                        : (this.timeLeft <= 20 && !this.isSuddenDeath ? `🔥 Climax Storm (Final 0:20) • <strong>${this.timeLeft}s left</strong>` : `⚖️ Deliberation Active • <strong>Gavel Armed</strong>`)}
                    </span>
                    <span class="shot-clock-cap-label">HARD CAP: 3:00 MAX</span>
                  </div>
                  <div class="shot-clock-track">
                    <div class="shot-clock-zone zone-sparring" style="width: ${(MIN_SPARRING_WINDOW_SECONDS / MAX_ROUND_DURATION_SECONDS) * 100}%;" title="Sparring Window (0:00 - 0:25)"></div>
                    <div class="shot-clock-zone zone-deliberation" style="left: ${(MIN_SPARRING_WINDOW_SECONDS / MAX_ROUND_DURATION_SECONDS) * 100}%; width: ${((MAX_ROUND_DURATION_SECONDS - MIN_SPARRING_WINDOW_SECONDS - 20) / MAX_ROUND_DURATION_SECONDS) * 100}%;" title="Deliberation Window (0:25 - 2:40)"></div>
                    <div class="shot-clock-zone zone-climax" style="width: ${(20 / MAX_ROUND_DURATION_SECONDS) * 100}%; right: 0;" title="Climax Window (2:40 - 3:00)"></div>

                    <!-- Tactical Notch Markers on 180s Track -->
                    <div class="shot-clock-notch" style="left: ${(MIN_SPARRING_WINDOW_SECONDS / MAX_ROUND_DURATION_SECONDS) * 100}%;" title="Sparring Ends (0:25)"></div>
                    <div class="shot-clock-notch notch-frenzy" style="left: 50%;" title="Hype Frenzy Window (1:30)"></div>
                    <div class="shot-clock-notch" style="left: ${((MAX_ROUND_DURATION_SECONDS - 20) / MAX_ROUND_DURATION_SECONDS) * 100}%;" title="Climax Voltage (2:40)"></div>

                    <div class="shot-clock-fill" id="main-shot-clock-fill" style="width: ${((MAX_ROUND_DURATION_SECONDS - this.timeLeft) / MAX_ROUND_DURATION_SECONDS) * 100}%;"></div>
                    <div class="shot-clock-needle" id="shot-clock-needle" style="left: ${((MAX_ROUND_DURATION_SECONDS - this.timeLeft) / MAX_ROUND_DURATION_SECONDS) * 100}%;"></div>
                  </div>
                </div>

                <div class="battle-vote-meter-wrap">
                  <div class="battle-vote-labels-row">
                    <span class="vote-pct-a" id="battle-pct-label-a">${pctA}% (${match.votesA} votes)</span>
                    <span class="vote-pct-b" id="battle-pct-label-b">${pctB}% (${match.votesB} votes)</span>
                  </div>
                  <div class="battle-tug-bar" id="main-battle-tug-bar">
                    <div class="tug-notch-marker tug-notch-25" title="Challenger B Danger Zone"></div>
                    <div class="tug-notch-marker tug-notch-50" title="Dead Center"></div>
                    <div class="tug-notch-marker tug-notch-75" title="Challenger A Danger Zone"></div>

                    <div class="battle-tug-fill-a ${pctA >= 70 ? 'domination-mode' : ''}" id="battle-fill-a" style="width: ${pctA}%;"></div>
                    <div class="tug-collision-spark" id="tug-collision-spark" style="left: ${pctA}%;">
                      <span id="tug-vortex-arrow" style="font-size: 10px; color: #1e1f24; font-weight: 900;">⚡</span>
                    </div>
                    <div class="battle-tug-fill-b ${pctB >= 70 ? 'domination-mode' : ''}" id="battle-fill-b" style="width: ${pctB}%;"></div>
                  </div>
                </div>
              </div>

              <!-- Live Esports Match Odds & Win Probability Strip -->
              ${isReadyMatch ? (() => {
                const eloA = playerA?.id === 'user' ? (this.prestigeManager?.getUser('user')?.career?.elo || 1560) : 1500;
                const eloB = playerB?.id === 'user' ? (this.prestigeManager?.getUser('user')?.career?.elo || 1560) : 1520;
                const probA = Math.round((this.prestigeManager?.getWinProbability(eloA, eloB) || 0.5) * 100);
                const probB = 100 - probA;
                return `
                  <div class="match-odds-strip">
                    <span>⚔️ Live Match Odds: <strong>${playerA.name}</strong> <span class="match-odds-prob">${probA}% Win Prob</span> (${eloA} ELO) vs <strong>${playerB.name}</strong> <span class="match-odds-prob">${probB}% Win Prob</span> (${eloB} ELO)</span>
                  </div>
                `;
              })() : ''}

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
                  ${this.isAudience ? `
                    <div class="dedicated-vote-pod side-a sportsbook-mode">
                      <div class="vote-pod-odds-strip">
                        <span class="sportsbook-odds-badge" id="pod-odds-a">🎯 ${oddsA}x Payout</span>
                        <span class="sportsbook-pool-val">${this.selectedWagerAsset === 'SOL_DEVNET' ? '🟣 ' + (this.totalAudiencePoolA / 1000).toFixed(1) + ' SOL' : '🪙 ' + this.totalAudiencePoolA.toLocaleString() + ' Staked'}</span>
                      </div>

                      <!-- Asset Switcher -->
                      <div class="wager-asset-selector">
                        <button class="wager-asset-btn ${this.selectedWagerAsset === 'CREDITS' ? 'is-active' : ''}" data-asset="CREDITS">🪙 CREDITS</button>
                        <button class="wager-asset-btn ${this.selectedWagerAsset === 'SOL_DEVNET' ? 'is-active' : ''}" data-asset="SOL_DEVNET">🟣 SOL DEVNET</button>
                      </div>

                      <!-- Wager Chips Selector -->
                      <div class="wager-chip-selector" data-side="A">
                        ${this.selectedWagerAsset === 'CREDITS' ? `
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 50 ? 'is-active' : ''}" data-amount="50">50</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 100 ? 'is-active' : ''}" data-amount="100">100</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 250 ? 'is-active' : ''}" data-amount="250">250</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 500 ? 'is-active' : ''}" data-amount="500">500</button>
                        ` : `
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.05 ? 'is-active' : ''}" data-amount="0.05">0.05</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.1 ? 'is-active' : ''}" data-amount="0.1">0.1</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.25 ? 'is-active' : ''}" data-amount="0.25">0.25</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.5 ? 'is-active' : ''}" data-amount="0.5">0.5</button>
                        `}
                      </div>

                      <button class="sportsbook-wager-btn btn-side-a" id="btn-wager-a" ${hasWinner ? 'disabled' : ''} title="Predict victory for ${playerA.name}">
                        <div class="wager-btn-top">
                          <span>🎯 PREDICT & VOTE ${playerA.name.split(' ')[0].toUpperCase()}</span>
                          <span class="wager-btn-cost">${this.selectedWagerAsset === 'CREDITS' ? `${this.selectedWagerAmount} 🪙` : `${this.selectedWagerAmount} SOL`}</span>
                        </div>
                        <div class="wager-btn-sub">
                          <span>To Win: +${this.selectedWagerAsset === 'CREDITS' ? `${Math.round(this.selectedWagerAmount * oddsA)} 🪙` : `${(this.selectedWagerAmount * oddsA).toFixed(3)} SOL`}</span>
                          <span class="wager-influence-chip">⚡ +${Math.min(75 - this.userInfluencedVotesThisMatch, Math.round(3 * Math.sqrt(this.selectedWagerAsset === 'CREDITS' ? this.selectedWagerAmount : this.selectedWagerAmount * 1000)))} Votes (√W)</span>
                        </div>
                      </button>
                    </div>
                  ` : `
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
                  `}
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
                  ${this.isAudience ? `
                    <div class="dedicated-vote-pod side-b sportsbook-mode">
                      <div class="vote-pod-odds-strip">
                        <span class="sportsbook-odds-badge" id="pod-odds-b">🎯 ${oddsB}x Payout</span>
                        <span class="sportsbook-pool-val">${this.selectedWagerAsset === 'SOL_DEVNET' ? '🟣 ' + (this.totalAudiencePoolB / 1000).toFixed(1) + ' SOL' : '🪙 ' + this.totalAudiencePoolB.toLocaleString() + ' Staked'}</span>
                      </div>

                      <!-- Asset Switcher -->
                      <div class="wager-asset-selector">
                        <button class="wager-asset-btn ${this.selectedWagerAsset === 'CREDITS' ? 'is-active' : ''}" data-asset="CREDITS">🪙 CREDITS</button>
                        <button class="wager-asset-btn ${this.selectedWagerAsset === 'SOL_DEVNET' ? 'is-active' : ''}" data-asset="SOL_DEVNET">🟣 SOL DEVNET</button>
                      </div>

                      <!-- Wager Chips Selector -->
                      <div class="wager-chip-selector" data-side="B">
                        ${this.selectedWagerAsset === 'CREDITS' ? `
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 50 ? 'is-active' : ''}" data-amount="50">50</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 100 ? 'is-active' : ''}" data-amount="100">100</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 250 ? 'is-active' : ''}" data-amount="250">250</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 500 ? 'is-active' : ''}" data-amount="500">500</button>
                        ` : `
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.05 ? 'is-active' : ''}" data-amount="0.05">0.05</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.1 ? 'is-active' : ''}" data-amount="0.1">0.1</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.25 ? 'is-active' : ''}" data-amount="0.25">0.25</button>
                          <button class="wager-chip-btn ${this.selectedWagerAmount === 0.5 ? 'is-active' : ''}" data-amount="0.5">0.5</button>
                        `}
                      </div>

                      <button class="sportsbook-wager-btn btn-side-b" id="btn-wager-b" ${hasWinner ? 'disabled' : ''} title="Predict victory for ${playerB.name}">
                        <div class="wager-btn-top">
                          <span>🎯 PREDICT & VOTE ${playerB.name.split(' ')[0].toUpperCase()}</span>
                          <span class="wager-btn-cost">${this.selectedWagerAsset === 'CREDITS' ? `${this.selectedWagerAmount} 🪙` : `${this.selectedWagerAmount} SOL`}</span>
                        </div>
                        <div class="wager-btn-sub">
                          <span>To Win: +${this.selectedWagerAsset === 'CREDITS' ? `${Math.round(this.selectedWagerAmount * oddsB)} 🪙` : `${(this.selectedWagerAmount * oddsB).toFixed(3)} SOL`}</span>
                          <span class="wager-influence-chip">⚡ +${Math.min(75 - this.userInfluencedVotesThisMatch, Math.round(3 * Math.sqrt(this.selectedWagerAsset === 'CREDITS' ? this.selectedWagerAmount : this.selectedWagerAmount * 1000)))} Votes (√W)</span>
                        </div>
                      </button>
                    </div>
                  ` : `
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
                  `}
                </div>
              </div>
            </div>

            <!-- RIGHT SIDEBAR: AUDIENCE PREDICTIONS & SPORTSBOOK (Audience Only) -->
            ${this.isAudience ? `
              <div class="arena-live-chat-panel">
                <div class="arena-chat-header" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px;">
                  <div class="arena-chat-title-group">
                    <span>🔮</span>
                    <span>ARENA PREDICTIONS</span>
                  </div>
                  <div class="arena-chat-online-pill">
                    <span class="arena-chat-online-dot"></span>
                    <span>1,482 Watching</span>
                  </div>
                </div>

                <div class="sportsbook-sidebar-content" style="flex: 1; max-height: none;">
                  <!-- Active Prediction Slip -->
                  <div class="sportsbook-slip-box">
                    <div class="slip-header">
                      <span class="slip-title">YOUR ACTIVE PREDICTION SLIP</span>
                      <span class="slip-status ${this.activeAudienceBet ? this.activeAudienceBet.status : 'empty'}">
                        ${this.activeAudienceBet ? (this.activeAudienceBet.status === 'active' ? '⚡ IN PLAY' : (this.activeAudienceBet.status === 'won' ? '👑 HIT' : '❌ FORFEITED')) : 'NO PREDICTION'}
                      </span>
                    </div>

                    ${this.activeAudienceBet ? `
                      <div class="active-slip-card ${this.activeAudienceBet.status === 'lost' ? 'lost' : ''}" style="${this.activeAudienceBet.status === 'lost' ? 'border-color: rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.05);' : ''}">
                        <div class="slip-row">
                          <span class="slip-label">Contender:</span>
                          <span class="slip-val ${this.activeAudienceBet.status === 'lost' ? '' : 'highlight'}" style="${this.activeAudienceBet.status === 'lost' ? 'color: #f87171;' : ''}">
                            ${this.activeAudienceBet.fighterName} ${this.activeAudienceBet.status === 'lost' ? '(Defeated)' : ''}
                          </span>
                        </div>
                        <div class="slip-row">
                          <span class="slip-label">${this.activeAudienceBet.status === 'lost' ? 'Capital Surrendered:' : 'Allocation:'}</span>
                          <span class="slip-val" style="${this.activeAudienceBet.status === 'lost' ? 'color: #f87171; font-weight: 700;' : ''}">
                            ${this.activeAudienceBet.status === 'lost' ? '-' : ''}${this.activeAudienceBet.wager} ${this.activeAudienceBet.asset === 'SOL_DEVNET' ? 'SOL' : '🪙'} ${this.activeAudienceBet.status === 'lost' ? '' : `@ ${this.activeAudienceBet.odds}x`}
                          </span>
                        </div>
                        ${this.activeAudienceBet.status === 'lost' ? `
                          <div class="slip-row">
                            <span class="slip-label">Pool Re-allocation:</span>
                            <span class="slip-val" style="color: var(--text-dimmed); font-size: 10px;">Absorbed by Winners & Protocol Rake</span>
                          </div>
                          <div class="slip-row">
                            <span class="slip-label">Clearing Status:</span>
                            <span class="slip-val" style="color: #06b6d4; font-size: 9.5px;">100% Solvent • Manifest Settled</span>
                          </div>
                        ` : `
                          <div class="slip-row">
                            <span class="slip-label">Potential Payout:</span>
                            <span class="slip-val profit">+${this.activeAudienceBet.potentialPayout} ${this.activeAudienceBet.asset === 'SOL_DEVNET' ? 'SOL' : '🪙'}</span>
                          </div>
                          <div class="slip-row">
                            <span class="slip-label">Quadratic Impact:</span>
                            <span class="slip-val quadratic">+${this.activeAudienceBet.voteInfluence} Votes (√W)</span>
                          </div>
                        `}
                        ${(this.activeAudienceBet.status === 'won' && this.activeAudienceBet.asset === 'SOL_DEVNET') ? `
                          <div style="margin-top: 10px;">
                            ${this.activeAudienceBet.claimStatus === 'claimed' || this.activeAudienceBet.claimSignature ? `
                              <a href="https://explorer.solana.com/tx/${this.activeAudienceBet.claimSignature || ''}?cluster=devnet" target="_blank" rel="noopener noreferrer" style="
                                width: 100%;
                                padding: 8px 12px;
                                background: rgba(16, 185, 129, 0.15);
                                color: #34d399;
                                border: 1px solid #10b981;
                                border-radius: var(--radius-sm);
                                font-family: var(--font-mono);
                                font-size: 11px;
                                font-weight: 800;
                                text-decoration: none;
                                display: flex;
                                align-items: center;
                                justify-content: center;
                                gap: 6px;
                              ">
                                <span>✅ DISBURSED ON-CHAIN</span>
                                <span style="font-size: 9.5px; opacity: 0.8;">(View Explorer ↗)</span>
                              </a>
                            ` : (this.activeAudienceBet.claimStatus === 'claiming' ? `
                              <div style="
                                width: 100%;
                                padding: 8px 12px;
                                background: rgba(16, 185, 129, 0.2);
                                color: #6ee7b7;
                                border: 1px dashed #34d399;
                                border-radius: var(--radius-sm);
                                font-family: var(--font-mono);
                                font-size: 11px;
                                font-weight: 800;
                                text-align: center;
                              ">
                                <span>⏳ BROADCASTING TO SOLANA (#${this.activeAudienceBet.claimWithdrawalId?.slice(0, 8) || 'QUEUED'})</span>
                              </div>
                            ` : `
                              <button class="claim-winnings-btn" id="btn-claim-sol-winnings" style="
                                width: 100%;
                                padding: 8px 12px;
                                background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                                color: #ffffff;
                                border: 1px solid #34d399;
                                border-radius: var(--radius-sm);
                                font-family: var(--font-mono);
                                font-size: 11px;
                                font-weight: 800;
                                cursor: pointer;
                                display: flex;
                                align-items: center;
                                justify-content: center;
                                gap: 6px;
                                box-shadow: 0 0 15px rgba(16, 185, 129, 0.4);
                                transition: all 0.15s ease;
                              ">
                                <span>⚡</span>
                                <span>CLAIM +${this.activeAudienceBet.potentialPayout} SOL TO WALLET</span>
                              </button>
                            `)}
                          </div>
                        ` : ''}
                      </div>
                    ` : `
                      <div class="empty-slip-card">
                        <span>🎯 Select a contender and lock in your prediction for the clash!</span>
                      </div>
                    `}
                  </div>

                  <!-- Verifiable Settlement Manifest (Tier-1 Clearing Transparency) -->
                  ${(match.status === 'completed' || match.winner !== null) ? `
                    <div class="settlement-manifest-card" style="
                      margin-top: 12px;
                      padding: 12px;
                      background: rgba(16, 185, 129, 0.06);
                      border: 1px solid rgba(52, 211, 153, 0.25);
                      border-radius: var(--radius-md);
                      font-family: var(--font-mono);
                    ">
                      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                        <span style="font-size: 11px; font-weight: 800; color: #34d399; display: flex; align-items: center; gap: 5px;">
                          <span>📜</span>
                          <span>SETTLEMENT MANIFEST</span>
                        </span>
                        <span style="font-size: 10px; color: #10b981; background: rgba(16, 185, 129, 0.15); padding: 2px 6px; border-radius: 4px; font-weight: 700;">
                          ✓ 100% SOLVENT
                        </span>
                      </div>
                      <div style="font-size: 10.5px; color: var(--text-dimmed); display: flex; flex-direction: column; gap: 4px;">
                        <div style="display: flex; justify-content: space-between;">
                          <span>Match Outcome:</span>
                          <span style="color: #ffffff; font-weight: 700;">${match.winner?.id === match.playerA?.id ? match.playerA?.name : (match.playerB?.name || 'Contender')} Victory</span>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                          <span>Winning Pool (Distributed):</span>
                          <span style="color: #34d399; font-weight: 700;">${(match.winner?.id === match.playerA?.id ? this.totalAudiencePoolA : this.totalAudiencePoolB).toLocaleString()} Staked</span>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                          <span>Losing Pool (Forfeited):</span>
                          <span style="color: #f87171; font-weight: 700;">${(match.winner?.id === match.playerA?.id ? this.totalAudiencePoolB : this.totalAudiencePoolA).toLocaleString()} Absorbed</span>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                          <span>Protocol Rake:</span>
                          <span>2.5% • 4-Phantom Waterfall</span>
                        </div>
                        <div style="display: flex; justify-content: space-between; font-size: 9.5px; color: #a7f3d0; padding: 2px 0;">
                          <span>Waterfall Split:</span>
                          <span>50% Op • 25% Cr • 15% AI • 10% Solv</span>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                          <span>Pool Remainder:</span>
                          <span style="color: #34d399; font-weight: 700;">0 Lamports (Zero Deficit)</span>
                        </div>
                        <div style="display: flex; justify-content: space-between;">
                          <span>Clearing Digest:</span>
                          <span style="color: #06b6d4; font-size: 9.5px;" title="Deterministic cryptographic settlement proof">
                            SHA256: ${(match as any).serverSettlementDigest ? (match as any).serverSettlementDigest.slice(0, 16) + '... (Verified ✓)' : match.id.replace(/-/g, '').slice(0, 16) + '...'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ` : ''}

                  <!-- Anti-Whale Safeguard Box -->
                  <div class="anti-whale-shield-card">
                    <div class="shield-header">
                      <span>🛡️</span>
                      <span>ANTI-WHALE FAIR PLAY SAFEGUARD</span>
                    </div>
                    <p class="shield-desc">
                      Matches cannot be bought by whales. Voting influence follows a <strong>Quadratic Diminishing Curve</strong>:
                    </p>
                    <div class="shield-formula-chip">
                      <span>Formula:</span> <code>Influence = 3 × √Credits</code>
                    </div>
                    <div class="shield-stats-grid">
                      <div class="shield-stat-item">
                        <span class="stat-label">Hard Cap</span>
                        <span class="stat-val">75 Votes / Match</span>
                      </div>
                      <div class="shield-stat-item">
                        <span class="stat-label">Your Used Impact</span>
                        <span class="stat-val">${this.userInfluencedVotesThisMatch} / 75</span>
                      </div>
                      <div class="shield-stat-item">
                        <span class="stat-label">AI Art Aesthetic</span>
                        <span class="stat-val">50% Match Anchor</span>
                      </div>
                      <div class="shield-stat-item">
                        <span class="stat-label">Parimutuel Odds</span>
                        <span class="stat-val">Dynamic 5% Vigorish</span>
                      </div>
                    </div>
                  </div>

                  <!-- Parimutuel Pool Breakdown -->
                  <div class="sportsbook-pool-breakdown">
                    <div class="pool-header">
                      <span>📊 TOTAL LIQUIDITY POOL</span>
                      <span class="pool-total">🪙 ${(this.totalAudiencePoolA + this.totalAudiencePoolB).toLocaleString()}</span>
                    </div>
                    <div class="pool-bars-wrap">
                      <div class="pool-fighter-row">
                        <span>${playerA.name.split(' ')[0]} (${oddsA}x)</span>
                        <span>🪙 ${this.totalAudiencePoolA.toLocaleString()}</span>
                      </div>
                      <div class="pool-bar-track">
                        <div class="pool-bar-fill side-a" style="width: ${Math.round((this.totalAudiencePoolA / (this.totalAudiencePoolA + this.totalAudiencePoolB)) * 100)}%;"></div>
                      </div>
                      <div class="pool-fighter-row">
                        <span>${playerB.name.split(' ')[0]} (${oddsB}x)</span>
                        <span>🪙 ${this.totalAudiencePoolB.toLocaleString()}</span>
                      </div>
                      <div class="pool-bar-track">
                        <div class="pool-bar-fill side-b" style="width: ${Math.round((this.totalAudiencePoolA / (this.totalAudiencePoolA + this.totalAudiencePoolB)) * 100)}%;"></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ` : ''}
          </div>
        ` : `
          <div style="padding: 40px; text-align: center; color: var(--text-secondary); background: rgba(0, 0, 0, 0.4); border-radius: var(--radius-xl);">
            <h3>⏳ Waiting for previous round matches to conclude...</h3>
          </div>
        `}

        <!-- 1. Cinematic Victory / Round Summary Overlay -->
        ${this.activeModal === 'victory' && resData ? `
          <div class="match-victory-overlay">
            <div class="match-victory-card">
              <div class="victory-card-glow-aura"></div>
              <div class="victory-type-badge ${resData.type === 'tko' ? 'badge-tko' : (resData.type === 'suddendeath' ? 'badge-suddendeath' : 'badge-buzzer')}">
                <span>${resData.type === 'tko' ? '⚡ TECHNICAL KNOCKOUT (T.K.O.)' : (resData.type === 'suddendeath' ? '🚨 SUDDEN DEATH VICTORY' : '🏆 BUZZER DECISION')}</span>
              </div>
              <div class="victory-champion-crest">
                <img src="${resData.winner.card.image}" alt="${resData.winner.name}" class="victory-champion-avatar" />
                <span class="victory-crown-icon">👑</span>
              </div>
              <h2 class="victory-headline">${resData.winner.name} Wins & Advances!</h2>
              <p class="victory-subline">
                ${this.activeRoundKey === 'grandFinal' ? 'Crowns the World Invitational Championship!' : (this.activeRoundKey === 'semiFinals' ? 'Punches ticket to the Grand Championship Final!' : 'Advances to the Semi-Finals!')}
              </p>

              <div class="victory-stats-grid">
                <div class="victory-stat-pod">
                  <span class="victory-stat-val" style="color: #38bdf8;">${resData.votesA} - ${resData.votesB}</span>
                  <span class="victory-stat-lbl">Final Votes</span>
                </div>
                <div class="victory-stat-pod">
                  <span class="victory-stat-val" style="color: #a855f7;">${resData.aestheticA} vs ${resData.aestheticB}</span>
                  <span class="victory-stat-lbl">Aesthetic Impact</span>
                </div>
                <div class="victory-stat-pod">
                  <span class="victory-stat-val" style="color: #fbbf24;">+${resData.repEarned} REP</span>
                  <span class="victory-stat-lbl">Round Reward</span>
                </div>
              </div>

              <!-- Official Ranked Rating (RR) / ELO Change Summary -->
              ${(this as any).lastEloDelta ? `
                <div class="elo-rating-delta-card">
                  <div class="elo-delta-top-row">
                    <span class="elo-delta-badge ${(this as any).lastEloDelta.delta >= 0 ? 'is-positive' : 'is-negative'}">
                      ${(this as any).lastEloDelta.delta >= 0 ? `+${(this as any).lastEloDelta.delta} RR` : `${(this as any).lastEloDelta.delta} RR`}
                    </span>
                    <span class="elo-division-text">
                      ${(this as any).lastEloDelta.divisionLabel} • ${(this as any).lastEloDelta.newElo} ELO
                    </span>
                  </div>
                  <div class="elo-lp-bar-section">
                    <div class="elo-lp-labels-row">
                      <span>Ladder Points</span>
                      <span><strong>${(this as any).lastEloDelta.newLp} / 100 LP</strong></span>
                    </div>
                    <div class="elo-lp-track">
                      <div class="elo-lp-fill" style="width: ${(this as any).lastEloDelta.newLp}%;"></div>
                    </div>
                  </div>
                  <div class="elo-breakdown-chips">
                    <span class="elo-chip ${(this as any).lastEloDelta.delta >= 0 ? 'chip-green' : ''}">${(this as any).lastEloDelta.baseWin >= 0 ? `+${(this as any).lastEloDelta.baseWin} Match Win` : `${(this as any).lastEloDelta.baseWin} Match Loss`}</span>
                    ${(this as any).lastEloDelta.performanceBonus > 0 ? `<span class="elo-chip chip-gold">+${(this as any).lastEloDelta.performanceBonus} MVP Aesthetic</span>` : ''}
                    ${(this as any).lastEloDelta.stompBonus > 0 ? `<span class="elo-chip chip-blue">+${(this as any).lastEloDelta.stompBonus} TKO Domination</span>` : ''}
                    ${(this as any).lastEloDelta.streakBonus > 0 ? `<span class="elo-chip chip-gold">+${(this as any).lastEloDelta.streakBonus} Hot Streak</span>` : ''}
                    ${(this as any).lastEloDelta.promotedTier ? `<span class="elo-chip chip-gold" style="font-weight: 900;">🎉 PROMOTED: ${(this as any).lastEloDelta.promotedTier.name}</span>` : ''}
                  </div>
                </div>
              ` : ''}

              <div class="victory-advance-box">
                <span class="victory-advance-msg">
                  <span>⏳</span>
                  <span>Advancing bracket in 2.5 seconds...</span>
                </span>
                <button class="victory-advance-btn" id="btn-victory-advance-now">
                  <span>⚡</span>
                  <span>Advance to Next Round ➔</span>
                </button>
                <div class="victory-advance-bar-track">
                  <div class="victory-advance-bar-fill"></div>
                </div>
              </div>
            </div>
          </div>
        ` : ''}

        <!-- 2. Elimination Defeat Overlay -->
        ${this.activeModal === 'eliminated' ? `
          <div class="elimination-overlay">
            <div class="elimination-card">
              <div class="elimination-badge">
                <span>🛑 TOURNAMENT RUN CONCLUDED</span>
              </div>
              <div class="victory-champion-crest">
                <img src="${match?.playerA?.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg'}" class="victory-champion-avatar" style="border-color: #ef4444; filter: grayscale(0.4);" />
                <span style="position: absolute; bottom: -8px; right: -8px; font-size: 24px;">💔</span>
              </div>
              <h2 class="victory-headline" style="color: #f87171;">Eliminated in ${this.activeRoundKey === 'grandFinal' ? 'Grand Finals (Runner-Up)' : (this.activeRoundKey === 'semiFinals' ? 'Semi-Finals (Top 4)' : 'Quarter-Finals (Top 8)')}</h2>
              <p class="victory-subline">You fought with incredible latent prompt velocity. Consolation reward credited to your profile.</p>

              <div class="victory-stats-grid" style="margin-bottom: 12px;">
                <div class="victory-stat-pod">
                  <span class="victory-stat-val" style="color: #fbbf24;">+${this.activeRoundKey === 'grandFinal' ? '600' : (this.activeRoundKey === 'semiFinals' ? '350' : '100')} REP</span>
                  <span class="victory-stat-lbl">Consolation REP</span>
                </div>
                <div class="victory-stat-pod">
                  <span class="victory-stat-val" style="color: #38bdf8;">${this.activeRoundKey === 'grandFinal' ? '2nd Place' : (this.activeRoundKey === 'semiFinals' ? '3rd/4th' : '5th-8th')}</span>
                  <span class="victory-stat-lbl">Placement</span>
                </div>
                <div class="victory-stat-pod">
                  <span class="victory-stat-val" style="color: #34d399;">${this.roomApm} APM</span>
                  <span class="victory-stat-lbl">Peak Velocity</span>
                </div>
              </div>

              <!-- Official Ranked Rating (RR) / ELO Loss Cushion -->
              ${(this as any).lastEloDelta ? `
                <div class="elo-rating-delta-card">
                  <div class="elo-delta-top-row">
                    <span class="elo-delta-badge is-negative">
                      ${(this as any).lastEloDelta.delta} RR
                    </span>
                    <span class="elo-division-text">
                      ${(this as any).lastEloDelta.divisionLabel} • ${(this as any).lastEloDelta.newElo} ELO
                    </span>
                  </div>
                  <div class="elo-lp-bar-section">
                    <div class="elo-lp-labels-row">
                      <span>Ladder Points</span>
                      <span><strong>${(this as any).lastEloDelta.newLp} / 100 LP</strong></span>
                    </div>
                    <div class="elo-lp-track">
                      <div class="elo-lp-fill" style="width: ${(this as any).lastEloDelta.newLp}%;"></div>
                    </div>
                  </div>
                  <div class="elo-breakdown-chips">
                    <span class="elo-chip">${(this as any).lastEloDelta.baseWin} Match Loss</span>
                    ${this.isSuddenDeath ? `<span class="elo-chip chip-blue">Overtime Loss Cushion (40% Shield)</span>` : ''}
                  </div>
                </div>
              ` : ''}

              <!-- Automatic Hands-Free Spectator Transition Indicator -->
              <div class="victory-advance-box" style="margin-top: 14px; margin-bottom: 12px;">
                <span class="victory-advance-msg">
                  <span>👁️</span>
                  <span>Auto-advancing to Spectator Broadcast in 3s...</span>
                </span>
                <div class="victory-advance-bar-track">
                  <div class="victory-advance-bar-fill" style="animation-duration: 3s;"></div>
                </div>
              </div>

              <div class="podium-actions-row">
                <button class="podium-btn-rematch" id="btn-rematch-eliminated">
                  <span>🔄</span>
                  <span>Instant Rematch (New Bracket)</span>
                </button>
                <button class="podium-btn-spectate" id="btn-spectate-eliminated">
                  <span>👁️</span>
                  <span>Spectate Remaining Matches</span>
                </button>
                <a href="/tournament" class="podium-btn-hub">
                  <span>🏛️</span>
                  <span>Back to Hub</span>
                </a>
              </div>
            </div>
          </div>
        ` : ''}

        <!-- 3. Grand Champion Celebration, 3D Podium & Final Rankings Overlay -->
        ${this.activeModal === 'champion' ? (() => {
          const champ = this.bracket.champion || this.bracket.grandFinal[0]?.winner || this.bracket.quarterFinals[0]?.playerA;
          const runnerUp = this.bracket.grandFinal[0]?.loser || this.bracket.grandFinal[0]?.playerB || this.bracket.quarterFinals[1]?.playerA;
          const semiFinalists = this.bracket.semiFinals.map(s => s.loser).filter(Boolean);
          const bronzeContender = semiFinalists[0] || this.bracket.quarterFinals[2]?.playerA;

          const allContenders = [
            this.bracket.quarterFinals[0]?.playerA,
            this.bracket.quarterFinals[1]?.playerA,
            this.bracket.quarterFinals[2]?.playerA,
            this.bracket.quarterFinals[0]?.playerB,
            this.bracket.quarterFinals[1]?.playerB,
            this.bracket.quarterFinals[2]?.playerB,
            this.bracket.quarterFinals[3]?.playerA,
            this.bracket.quarterFinals[3]?.playerB,
          ].filter(Boolean) as BattleChallenger[];

          const getPlacement = (player: BattleChallenger) => {
            if (champ?.id === player.id) return { rank: 1, label: '👑 1st (World Champion)', cls: 'rank-1', rep: '+1,500 REP' };
            if (runnerUp?.id === player.id) return { rank: 2, label: '🥈 2nd (Runner-Up)', cls: 'rank-2', rep: '+600 REP' };
            if (semiFinalists.some(s => s?.id === player.id)) return { rank: 3, label: '🥉 3rd-4th (Semi-Finalist)', cls: 'rank-3', rep: '+350 REP' };
            return { rank: 5, label: '5th-8th (Quarter-Finalist)', cls: 'rank-eliminated', rep: '+100 REP' };
          };

          const finalRankings = [...allContenders].sort((a, b) => getPlacement(a).rank - getPlacement(b).rank);

          return `
            <div class="champion-podium-overlay">
              <div class="champion-podium-card expanded">
                <div class="podium-confetti-particle" style="left: 8%; background: #fbbf24; animation-delay: 0.1s;"></div>
                <div class="podium-confetti-particle" style="left: 20%; background: #ec4899; animation-delay: 0.5s;"></div>
                <div class="podium-confetti-particle" style="left: 36%; background: #38bdf8; animation-delay: 0.2s;"></div>
                <div class="podium-confetti-particle" style="left: 50%; background: #10b981; animation-delay: 0.8s;"></div>
                <div class="podium-confetti-particle" style="left: 68%; background: #fbbf24; animation-delay: 0.3s;"></div>
                <div class="podium-confetti-particle" style="left: 82%; background: #a855f7; animation-delay: 0.6s;"></div>
                <div class="podium-confetti-particle" style="left: 92%; background: #f59e0b; animation-delay: 0.4s;"></div>

                <div class="podium-trophy-display">👑🏆</div>
                <h2 class="victory-headline" style="font-size: 32px; color: #fbbf24;">WORLD INVITATIONAL CHAMPION!</h2>
                <p class="victory-subline" style="font-size: 15px;">
                  <strong>${champ?.name || 'You'}</strong> crowned the Single Elimination Tournament Champion!
                </p>

                <div class="podium-prize-badge">
                  <span>💰 1,500 REP POOL DISBURSED • 💵 350 CREDITS CASH DIVIDEND • 🪙 WINNER TOKEN LAUNCHED</span>
                </div>

                <!-- 3D Stepped Podium Stage -->
                <div class="podium-stage-container">
                  <!-- 2nd Place (Silver) -->
                  <div class="podium-pillar rank-2">
                    <div class="podium-pillar-header">
                      <div class="podium-pillar-avatar-wrap">
                        <img src="${runnerUp?.card?.image}" alt="${runnerUp?.name}" class="podium-pillar-avatar" />
                        <span class="podium-pillar-badge">🥈</span>
                      </div>
                      <span class="podium-pillar-name">${runnerUp?.name}</span>
                      <span class="podium-pillar-sub">Runner-Up (+600 REP)</span>
                    </div>
                    <div class="podium-pillar-stand">
                      <span class="podium-stand-rank">#2</span>
                      <span class="podium-stand-prize">SILVER MEDAL</span>
                    </div>
                  </div>

                  <!-- 1st Place (Gold) -->
                  <div class="podium-pillar rank-1">
                    <div class="podium-pillar-header">
                      <div class="podium-pillar-avatar-wrap">
                        <img src="${champ?.card?.image}" alt="${champ?.name}" class="podium-pillar-avatar" />
                        <span class="podium-pillar-badge">👑</span>
                      </div>
                      <span class="podium-pillar-name">${champ?.name}</span>
                      <span class="podium-pillar-sub" style="color: #fbbf24; font-weight: 800;">World Champion (+1,500 REP)</span>
                    </div>
                    <div class="podium-pillar-stand">
                      <span class="podium-stand-rank">#1</span>
                      <span class="podium-stand-prize">GRAND TROPHY</span>
                    </div>
                  </div>

                  <!-- 3rd-4th Place (Bronze) -->
                  <div class="podium-pillar rank-3">
                    <div class="podium-pillar-header">
                      <div class="podium-pillar-avatar-wrap">
                        <img src="${bronzeContender?.card?.image}" alt="${bronzeContender?.name}" class="podium-pillar-avatar" />
                        <span class="podium-pillar-badge">🥉</span>
                      </div>
                      <span class="podium-pillar-name">${bronzeContender?.name}</span>
                      <span class="podium-pillar-sub">Top 4 Semi (+350 REP)</span>
                    </div>
                    <div class="podium-pillar-stand">
                      <span class="podium-stand-rank">#3</span>
                      <span class="podium-stand-prize">BRONZE MEDAL</span>
                    </div>
                  </div>
                </div>

                <!-- Official Final Standings & Rankings (1st - 8th) -->
                <div class="podium-rankings-section">
                  <div class="podium-rankings-title-row">
                    <span class="podium-rankings-title">🏆 Official Final Tournament Standings & Earnings</span>
                    <span style="font-family: var(--font-mono); font-size: 11px; color: #fbbf24;">1,500 REP Prize Pool Disbursed</span>
                  </div>
                  <div class="podium-rankings-grid">
                    ${finalRankings.map((p) => {
                      const pl = getPlacement(p);
                      return `
                        <div class="podium-rank-row ${p.id === champ?.id ? 'is-winner' : ''} ${p.id === 'user' ? 'is-user' : ''}">
                          <div style="display: flex; align-items: center; gap: 10px;">
                            <span class="standings-placement-pill ${pl.cls}">${pl.label}</span>
                            <span style="font-weight: 800; color: #ffffff;">${p.name} ${p.id === 'user' ? '<span style="color: var(--theme-accent); font-size: 11px;">(You)</span>' : ''}</span>
                            <span style="color: var(--text-dimmed); font-size: 11px;">${p.role}</span>
                          </div>
                          <div style="display: flex; align-items: center; gap: 16px;">
                            <span style="font-family: var(--font-mono); font-size: 11px; color: #10b981;">Score: ${p.aestheticScore || '90/100'}</span>
                            <span style="font-family: var(--font-mono); font-weight: 800; color: #fbbf24;">${pl.rep}</span>
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>

                <div class="podium-actions-row">
                  <button class="podium-btn-rematch" id="btn-play-again-podium">
                    <span>🔄</span>
                    <span>Play Again (Fresh 8-Player Bracket)</span>
                  </button>
                  <button class="podium-btn-hub" id="btn-view-bracket-podium" style="background: rgba(251, 191, 36, 0.15); border-color: rgba(251, 191, 36, 0.4); color: #fbbf24;">
                    <span>🛡️</span>
                    <span>Inspect Bracket Tree</span>
                  </button>
                  <button class="podium-btn-hub" id="btn-view-standings-podium" style="background: rgba(6, 182, 212, 0.15); border-color: rgba(6, 182, 212, 0.4); color: #67e8f9;">
                    <span>👑</span>
                    <span>Full Pro Leaderboard</span>
                  </button>
                  <a href="/tournament" class="podium-btn-hub">
                    <span>🏛️</span>
                    <span>Back to Hub</span>
                  </a>
                </div>
              </div>
            </div>
          `;
        })() : ''}
      </div>
    `;
  }

  renderBracketNodeHtml(m: BattleMatch, roundKey: 'quarterFinals' | 'semiFinals' | 'grandFinal', idx: number): string {
    const isActive = this.activeRoundKey === roundKey && this.activeMatchIndex === idx && !this.bracket.champion;
    const isCompleted = m.status === 'completed' || m.winner !== null;
    const statusLabel = isCompleted ? '✓ FINAL' : (isActive ? '● LIVE' : '⏳ UPCOMING');
    const statusClass = isCompleted ? 'status-completed' : (isActive ? 'status-live' : 'status-upcoming');

    return `
      <div class="bracket-node-card ${isActive ? 'active-match' : ''}" data-round="${roundKey}" data-idx="${idx}" data-match-id="${m.id}" data-room-id="${m.roomId || 'mainstream'}" title="${isCompleted ? 'Click to inspect match resolution recap' : (isActive ? 'Click to jump into live battle' : 'Prerequisite match pending')}">
        <div class="bracket-node-header">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span class="sportsbook-match-id-badge" style="font-size: 9px; padding: 1px 5px;">#${m.id.toUpperCase()}</span>
            <span class="bracket-node-label">${m.label}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="font-family: var(--font-mono); font-size: 9.5px; color: var(--text-dimmed);">📍 ${m.roomId || 'mainstream'}</span>
            <span class="bracket-status-chip ${statusClass}">${statusLabel}</span>
          </div>
        </div>

        <div class="bracket-node-slot ${m.playerA && m.winner?.id === m.playerA.id ? 'winner-slot' : (m.playerA && m.loser?.id === m.playerA.id ? 'eliminated-slot' : '')}">
          <div class="bracket-player-left">
            ${m.playerA ? `
              <span class="bracket-seed-pill">${m.playerA.proSeed?.split(' ')[1] || '#1'}</span>
              <img src="${m.playerA.card.image}" class="bracket-mini-thumb" />
              <span>${m.playerA.name}</span>
              ${m.winner?.id === m.playerA.id ? '<span class="bracket-slot-winner-crown">👑</span>' : ''}
            ` : '<span style="color: var(--text-dimmed);">Waiting Winner</span>'}
          </div>
          <span class="bracket-slot-votes">${m.playerA ? m.votesA : '-'}</span>
        </div>

        <div class="bracket-node-slot ${m.playerB && m.winner?.id === m.playerB.id ? 'winner-slot' : (m.playerB && m.loser?.id === m.playerB.id ? 'eliminated-slot' : '')}">
          <div class="bracket-player-left">
            ${m.playerB ? `
              <span class="bracket-seed-pill">${m.playerB.proSeed?.split(' ')[1] || '#2'}</span>
              <img src="${m.playerB.card.image}" class="bracket-mini-thumb" />
              <span>${m.playerB.name}</span>
              ${m.winner?.id === m.playerB.id ? '<span class="bracket-slot-winner-crown">👑</span>' : ''}
            ` : '<span style="color: var(--text-dimmed);">Waiting Winner</span>'}
          </div>
          <span class="bracket-slot-votes">${m.playerB ? m.votesB : '-'}</span>
        </div>

        <div class="bracket-node-footer">
          ${isCompleted ? `
            <span class="bracket-method-tag">${
              m.resolutionType === 'tko' ? '⚡ T.K.O.' : 
              m.resolutionType === 'gavel' ? `⚖️ Gavel (${m.roundDurationSeconds ? this.formatTimer(m.roundDurationSeconds) : 'Verdict'})` :
              m.resolutionType === 'consensus' ? '🤝 Consensus' :
              m.resolutionType === 'unanimous' ? '🏆 Unanimous' :
              m.resolutionType === 'split' ? '⚖️ Split' :
              (m.resolutionType === 'suddendeath' ? '🚨 Sudden Death' : '🏆 Decision')
            }</span>
            <span class="bracket-inspect-hint">Recap ➔</span>
          ` : (isActive ? `
            <span style="color: #ef4444; font-weight: 800;">● Live Battle</span>
            <span class="bracket-inspect-hint">Enter Clash ➔</span>
          ` : `
            <span style="color: var(--text-dimmed);">Upcoming</span>
            <span style="color: var(--text-dimmed); font-size: 9px;">Bracket Pending</span>
          `)}
        </div>
      </div>
    `;
  }

  // Page 2: Dedicated Bracket Tree Page
  renderBracketPage(): string {
    const curMatch = this.getCurrentMatch();

    return `
      <div class="tournament-bracket-tree-section">
        <!-- Automated Round Progression Banner -->
        ${this.rapidSimData ? `
          <div class="bracket-auto-transition-banner">
            <div class="bracket-auto-transition-left">
              <span style="font-size: 24px;">⚡</span>
              <div>
                <div class="bracket-auto-transition-title">${this.rapidSimData.roundName}</div>
                <div class="bracket-auto-transition-sub">Nodes Advancing • Transitioning back to Live Clash automatically...</div>
              </div>
            </div>
            <div class="bracket-auto-transition-countdown">
              <span>Next Match Clashing ➔</span>
              <div class="bracket-countdown-mini-track">
                <div class="bracket-countdown-mini-fill"></div>
              </div>
            </div>
          </div>
        ` : ''}

        <!-- Live Bracket Top Broadcast Status Banner -->
        ${!this.bracket.champion ? `
          <div class="bracket-live-banner">
            <div class="bracket-live-info">
              <span class="bracket-live-pulse-dot"></span>
              <span class="bracket-live-label">
                LIVE CLASH: <strong>${curMatch ? curMatch.label : 'Quarter-Final #1'}</strong> — ${curMatch?.playerA?.name || 'Player A'} vs ${curMatch?.playerB?.name || 'Player B'}
              </span>
              <span class="bracket-live-clock" id="bracket-live-timer">${this.formatTimer(this.timeLeft)}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <button class="bracket-jump-clash-btn" id="btn-bracket-jump-clash">
                <span>⚡</span>
                <span>Jump into Live Clash ➔</span>
              </button>
              <button class="bracket-jump-clash-btn" id="btn-instant-simulate-champ" style="background: linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%);">
                <span>⏩</span>
                <span>Fast-Sim to Champion ➔</span>
              </button>
            </div>
          </div>
        ` : `
          <div class="bracket-live-banner is-champion">
            <div class="bracket-live-info">
              <span style="font-size: 20px;">👑</span>
              <span class="bracket-live-label" style="color: #fbbf24;">
                WORLD CHAMPION CROWNED: <strong>${this.bracket.champion.name}</strong> reigns supreme! (+1,500 REP Prize Pool Disbursed)
              </span>
            </div>
            <button class="bracket-jump-clash-btn" id="btn-bracket-reset-tournament" style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);">
              <span>🔄</span>
              <span>Start New Tournament (100 Credits)</span>
            </button>
          </div>
        `}

        <div class="bracket-tree-header">
          <div class="bracket-tree-title">
            <span>🛡️</span>
            <span>Tournament Single Elimination Bracket Tree (Click any match node to inspect match resolution or join battle)</span>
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
              ${this.bracket.quarterFinals.map((m, idx) => this.renderBracketNodeHtml(m, 'quarterFinals', idx)).join('')}
            </div>
          </div>

          <!-- Col 2: Semi-Finals (2 Matches) -->
          <div class="bracket-round-col">
            <span class="bracket-col-heading">Semi-Finals (Round of 4)</span>
            <div class="bracket-matches-list">
              ${this.bracket.semiFinals.map((m, idx) => this.renderBracketNodeHtml(m, 'semiFinals', idx)).join('')}
            </div>
          </div>

          <!-- Col 3: Grand Championship Final -->
          <div class="bracket-round-col">
            <span class="bracket-col-heading">Grand Championship Final</span>
            <div class="bracket-matches-list">
              ${this.bracket.grandFinal.map((m, idx) => this.renderBracketNodeHtml(m, 'grandFinal', idx)).join('')}

              ${this.bracket.champion ? `
                <div style="padding: 16px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.25) 0%, rgba(217, 119, 6, 0.25) 100%); border: 2px solid #fbbf24; border-radius: var(--radius-xl); text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; box-shadow: 0 0 25px rgba(251, 191, 36, 0.3);">
                  <span style="font-size: 32px;">👑🏆</span>
                  <span style="font-size: 13px; font-weight: 900; color: #fbbf24; text-transform: uppercase; letter-spacing: 0.06em;">World Tournament Champion</span>
                  <span style="font-size: 16px; font-weight: 900; color: #ffffff;">${this.bracket.champion.name}</span>
                  <span style="font-size: 11px; color: #34d399; font-family: var(--font-mono); font-weight: 700;">+1,500 REP & Cash Dividend Awarded</span>
                </div>
              ` : ''}
            </div>
          </div>
        </div>

        <!-- Interactive Match Resolution Recap Modal -->
        ${this.selectedRecapMatch ? `
          <div class="bracket-recap-overlay" id="bracket-recap-overlay">
            <div class="bracket-recap-card">
              <div class="bracket-recap-top">
                <div class="bracket-recap-title-group">
                  <span class="bracket-recap-title">🛡️ ${this.selectedRecapMatch.label} — Official Match Resolution</span>
                  <span class="bracket-recap-subtitle">Single Elimination Tournament Match Breakdown</span>
                </div>
                <button class="bracket-recap-close-btn" id="btn-close-recap-modal" title="Close Recap">✕</button>
              </div>

              <div style="display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap;">
                <span class="victory-type-badge ${
                  this.selectedRecapMatch.resolutionType === 'tko' ? 'badge-tko' :
                  this.selectedRecapMatch.resolutionType === 'gavel' ? 'badge-gavel' :
                  this.selectedRecapMatch.resolutionType === 'consensus' ? 'badge-consensus' :
                  this.selectedRecapMatch.resolutionType === 'unanimous' ? 'badge-unanimous' :
                  this.selectedRecapMatch.resolutionType === 'split' ? 'badge-split' :
                  (this.selectedRecapMatch.resolutionType === 'suddendeath' ? 'badge-suddendeath' : 'badge-buzzer')
                }">
                  ${
                    this.selectedRecapMatch.resolutionType === 'tko' ? '⚡ TECHNICAL KNOCKOUT (T.K.O.)' :
                    this.selectedRecapMatch.resolutionType === 'gavel' ? `⚖️ GAVEL VERDICT (${this.selectedRecapMatch.roundDurationSeconds ? this.formatTimer(this.selectedRecapMatch.roundDurationSeconds) : 'Judge Ruling'})` :
                    this.selectedRecapMatch.resolutionType === 'consensus' ? '🤝 MATHEMATICAL CONSENSUS' :
                    this.selectedRecapMatch.resolutionType === 'unanimous' ? '🏆 UNANIMOUS DECISION (3:00)' :
                    this.selectedRecapMatch.resolutionType === 'split' ? '⚖️ SPLIT DECISION (GRIT BONUS)' :
                    (this.selectedRecapMatch.resolutionType === 'suddendeath' ? '🚨 SUDDEN DEATH OVERCLOCK' : '🏆 BUZZER DECISION (3:00 MAX)')
                  }
                </span>
                <span style="font-family: var(--font-mono); font-size: 13.5px; font-weight: 800; color: #fbbf24;">
                  FINAL SCORE: ${this.selectedRecapMatch.finalScore || `${this.selectedRecapMatch.votesA} - ${this.selectedRecapMatch.votesB}`}
                </span>
              </div>

              <!-- Official Bout Stoppage Time Protocol -->
              <div class="official-stoppage-banner">
                <span class="stoppage-banner-badge">⏱️ OFFICIAL BOUT STOPPAGE:</span>
                <span class="stoppage-banner-time">${this.selectedRecapMatch.officialStoppageTime || `${this.formatTimer(this.selectedRecapMatch.roundDurationSeconds || 180)} / 3:00 Max`}</span>
              </div>

              <!-- Official 3-Judge Scorecard Panel (UFC / Red Bull Batalla 10-Point Must System) -->
              ${this.selectedRecapMatch.panelScorecard ? `
                <div class="judge-scorecard-panel">
                  <div class="judge-scorecard-header">
                    <span class="scorecard-header-title">⚖️ OFFICIAL JUDGES' SCORECARDS (10-POINT MUST SYSTEM)</span>
                    <span class="scorecard-header-verdict">${this.selectedRecapMatch.panelScorecard.roundSummary}</span>
                  </div>
                  <div class="judge-scorecards-grid">
                    <!-- Judge Apex -->
                    <div class="judge-scorecard-item">
                      <div class="scorecard-judge-info">
                        <span class="scorecard-judge-name">Judge Apex</span>
                        <span class="scorecard-judge-spec">${this.selectedRecapMatch.panelScorecard.judgeApex.specialty}</span>
                      </div>
                      <div class="scorecard-points-row">
                        <span class="scorecard-pt ${this.selectedRecapMatch.panelScorecard.judgeApex.winnerSide === 'A' ? 'is-lead' : ''}">${this.selectedRecapMatch.panelScorecard.judgeApex.scoreA}</span>
                        <span class="scorecard-pt-sep">-</span>
                        <span class="scorecard-pt ${this.selectedRecapMatch.panelScorecard.judgeApex.winnerSide === 'B' ? 'is-lead' : ''}">${this.selectedRecapMatch.panelScorecard.judgeApex.scoreB}</span>
                      </div>
                      <span class="scorecard-rationale">${this.selectedRecapMatch.panelScorecard.judgeApex.rationale}</span>
                    </div>

                    <!-- Judge Nova -->
                    <div class="judge-scorecard-item">
                      <div class="scorecard-judge-info">
                        <span class="scorecard-judge-name">Judge Nova</span>
                        <span class="scorecard-judge-spec">${this.selectedRecapMatch.panelScorecard.judgeNova.specialty}</span>
                      </div>
                      <div class="scorecard-points-row">
                        <span class="scorecard-pt ${this.selectedRecapMatch.panelScorecard.judgeNova.winnerSide === 'A' ? 'is-lead' : ''}">${this.selectedRecapMatch.panelScorecard.judgeNova.scoreA}</span>
                        <span class="scorecard-pt-sep">-</span>
                        <span class="scorecard-pt ${this.selectedRecapMatch.panelScorecard.judgeNova.winnerSide === 'B' ? 'is-lead' : ''}">${this.selectedRecapMatch.panelScorecard.judgeNova.scoreB}</span>
                      </div>
                      <span class="scorecard-rationale">${this.selectedRecapMatch.panelScorecard.judgeNova.rationale}</span>
                    </div>

                    <!-- Judge Pulse -->
                    <div class="judge-scorecard-item">
                      <div class="scorecard-judge-info">
                        <span class="scorecard-judge-name">Judge Pulse</span>
                        <span class="scorecard-judge-spec">${this.selectedRecapMatch.panelScorecard.judgePulse.specialty}</span>
                      </div>
                      <div class="scorecard-points-row">
                        <span class="scorecard-pt ${this.selectedRecapMatch.panelScorecard.judgePulse.winnerSide === 'A' ? 'is-lead' : ''}">${this.selectedRecapMatch.panelScorecard.judgePulse.scoreA}</span>
                        <span class="scorecard-pt-sep">-</span>
                        <span class="scorecard-pt ${this.selectedRecapMatch.panelScorecard.judgePulse.winnerSide === 'B' ? 'is-lead' : ''}">${this.selectedRecapMatch.panelScorecard.judgePulse.scoreB}</span>
                      </div>
                      <span class="scorecard-rationale">${this.selectedRecapMatch.panelScorecard.judgePulse.rationale}</span>
                    </div>
                  </div>
                </div>
              ` : ''}

              <div class="bracket-recap-versus-stage">
                <!-- Player A Column -->
                <div class="bracket-recap-contender-col ${this.selectedRecapMatch.winner?.id === this.selectedRecapMatch.playerA?.id ? 'is-winner' : 'is-loser'}">
                  <div class="bracket-recap-thumb-wrap">
                    <img src="${this.selectedRecapMatch.playerA?.card?.image}" alt="Card A" class="bracket-recap-card-img" />
                    <span class="bracket-recap-status-tag ${this.selectedRecapMatch.winner?.id === this.selectedRecapMatch.playerA?.id ? 'tag-won' : 'tag-lost'}">
                      ${this.selectedRecapMatch.winner?.id === this.selectedRecapMatch.playerA?.id ? '👑 ADVANCED' : '❌ ELIMINATED'}
                    </span>
                  </div>
                  <div>
                    <span style="font-size: 11px; color: #fbbf24; font-family: var(--font-mono); font-weight: 800;">${this.selectedRecapMatch.playerA?.proSeed || 'SEED'}</span>
                    <h4 style="font-size: 15px; font-weight: 800; color: #fff; margin: 2px 0;">${this.selectedRecapMatch.playerA?.name}</h4>
                    <span style="font-size: 11px; color: var(--text-secondary);">${this.selectedRecapMatch.playerA?.role}</span>
                  </div>
                  <div class="bracket-recap-meta-row">
                    <span>Votes:</span>
                    <span class="bracket-recap-votes-val">${this.selectedRecapMatch.votesA}</span>
                  </div>
                  <div class="bracket-recap-meta-row">
                    <span>Aesthetic:</span>
                    <span style="font-family: var(--font-mono); color: #34d399; font-weight: 700;">${this.selectedRecapMatch.playerA?.aestheticScore || '90/100'}</span>
                  </div>
                  <p style="font-size: 11px; color: var(--text-dimmed); font-style: italic; line-height: 1.4; margin-top: 4px;">
                    "${this.selectedRecapMatch.playerA?.card?.prompt || ''}"
                  </p>
                </div>

                <div style="font-family: var(--font-display); font-size: 20px; font-weight: 900; color: #fbbf24; text-align: center;">VS</div>

                <!-- Player B Column -->
                <div class="bracket-recap-contender-col ${this.selectedRecapMatch.winner?.id === this.selectedRecapMatch.playerB?.id ? 'is-winner' : 'is-loser'}">
                  <div class="bracket-recap-thumb-wrap">
                    <img src="${this.selectedRecapMatch.playerB?.card?.image}" alt="Card B" class="bracket-recap-card-img" />
                    <span class="bracket-recap-status-tag ${this.selectedRecapMatch.winner?.id === this.selectedRecapMatch.playerB?.id ? 'tag-won' : 'tag-lost'}">
                      ${this.selectedRecapMatch.winner?.id === this.selectedRecapMatch.playerB?.id ? '👑 ADVANCED' : '❌ ELIMINATED'}
                    </span>
                  </div>
                  <div>
                    <span style="font-size: 11px; color: #fbbf24; font-family: var(--font-mono); font-weight: 800;">${this.selectedRecapMatch.playerB?.proSeed || 'SEED'}</span>
                    <h4 style="font-size: 15px; font-weight: 800; color: #fff; margin: 2px 0;">${this.selectedRecapMatch.playerB?.name}</h4>
                    <span style="font-size: 11px; color: var(--text-secondary);">${this.selectedRecapMatch.playerB?.role}</span>
                  </div>
                  <div class="bracket-recap-meta-row">
                    <span>Votes:</span>
                    <span class="bracket-recap-votes-val">${this.selectedRecapMatch.votesB}</span>
                  </div>
                  <div class="bracket-recap-meta-row">
                    <span>Aesthetic:</span>
                    <span style="font-family: var(--font-mono); color: #34d399; font-weight: 700;">${this.selectedRecapMatch.playerB?.aestheticScore || '90/100'}</span>
                  </div>
                  <p style="font-size: 11px; color: var(--text-dimmed); font-style: italic; line-height: 1.4; margin-top: 4px;">
                    "${this.selectedRecapMatch.playerB?.card?.prompt || ''}"
                  </p>
                </div>
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  // Page 3: Pro Standings & Tournament Intermission Break Hub (Show, Not Tell)
  renderStandingsPage(): string {
    if (this.isAudience) {
      return this.renderAudienceStandingsPage();
    }

    const user = this.prestigeManager?.getUser('user');
    const career = user?.career || { elo: 1542, lp: 42, tierSubdivision: 'II' };
    const eloDelta = this.lastCompletedMatch?.eloDelta;
    const oldElo = eloDelta ? eloDelta.oldElo : Math.max(1200, career.elo - 32);
    const newElo = eloDelta ? eloDelta.newElo : career.elo;
    const oldLp = eloDelta ? eloDelta.oldLp : Math.max(0, career.lp - 32);
    const newLp = eloDelta ? eloDelta.newLp : career.lp;
    const ratingDelta = eloDelta ? eloDelta.ratingDelta : (this.lastCompletedMatch ? (this.lastCompletedMatch.userWon ? 32 : -18) : 32);
    const isGain = eloDelta ? eloDelta.isGain : (this.lastCompletedMatch ? this.lastCompletedMatch.userWon : true);

    const userElo = newElo;
    const userLp = newLp;
    const tierProgress = this.prestigeManager ? this.prestigeManager.getTierProgress(userElo) : { currentTier: { name: 'Gold', icon: '🥇' } };
    const userSub = career.tierSubdivision || 'II';

    const isChampion = this.bracket.champion?.id === 'user';
    const isEliminated = this.activeModal === 'eliminated' || (
      this.bracket.quarterFinals[0].loser?.id === 'user' ||
      this.bracket.semiFinals[0].loser?.id === 'user' ||
      this.bracket.grandFinal[0].loser?.id === 'user'
    );

    const isPassedQF = !!this.bracket.quarterFinals[0].winner;
    const isPassedSF = !!this.bracket.semiFinals[0].winner;

    const isCurrentQF = this.activeRoundKey === 'quarterFinals';
    const isCurrentSF = this.activeRoundKey === 'semiFinals';
    const isCurrentGF = this.activeRoundKey === 'grandFinal';

    const upcoming = this.getNextUpcomingMatch();

    const userChallenger = this.bracket.quarterFinals[0].playerA;

    // Visual Card Assets
    const userCardImg = userChallenger?.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg';
    const oppCardImg = this.bracket.quarterFinals[0].playerB?.card?.image || '/assets/cyber_press_1788289745123.jpg';

    return `
      <div class="cinematic-reel-viewport">
        <!-- Minimal 3-Step Tracker (Clickable & auto-progresses) -->
        <div class="reel-step-tracker">
          <div class="reel-tracker-step ${this.cardStep === 0 ? 'is-active' : (this.cardStep > 0 ? 'is-completed' : '')}" data-step="0">
            <span class="tracker-bullet">${this.cardStep > 0 ? '✓' : '1'}</span>
            <span class="tracker-label">Duel Recap</span>
          </div>
          <div class="reel-tracker-line ${this.cardStep > 0 ? 'is-filled' : ''}"></div>
          <div class="reel-tracker-step ${this.cardStep === 1 ? 'is-active' : (this.cardStep > 1 ? 'is-completed' : '')}" data-step="1">
            <span class="tracker-bullet">${this.cardStep > 1 ? '✓' : '2'}</span>
            <span class="tracker-label">Your Standing</span>
          </div>
          <div class="reel-tracker-line ${this.cardStep > 1 ? 'is-filled' : ''}"></div>
          <div class="reel-tracker-step ${this.cardStep === 2 ? 'is-active' : ''}" data-step="2">
            <span class="tracker-bullet">3</span>
            <span class="tracker-label">Next Clash</span>
          </div>
        </div>

        <!-- THE SINGLE TRANSITIONAL SHOWCASE CARD (Only ONE card rendered at a time) -->
        <div class="cinematic-card-stage">
          ${this.cardStep === 0 ? `
            <!-- CARD 1: WHAT HAPPENED (The Duel Cards + Slanted Arcade Stamp + Live ELO Delta) -->
            <div class="cinematic-showcase-card" style="--card-glow: linear-gradient(90deg, #38bdf8, #818cf8);">
              <div class="card-hero-header">
                <div class="card-hero-badge" style="color: #38bdf8; border-color: rgba(56, 189, 248, 0.4); background: rgba(56, 189, 248, 0.12);">
                  <span class="badge-dot">●</span> 1/3 • WHAT HAPPENED
                </div>
                <span class="card-round-tag">${this.lastCompletedMatch ? this.lastCompletedMatch.label : 'ROUND 1 ENTRY'}</span>
              </div>

              <div class="cinematic-duel-faceoff">
                <!-- User Card -->
                <div class="cinematic-art-card ${this.lastCompletedMatch ? (this.lastCompletedMatch.userWon ? 'is-winner' : 'is-loser') : 'is-winner'}">
                  <img src="${userCardImg}" alt="Your Card" class="cinematic-art-img" />
                  <span class="cinematic-art-name">YOU</span>
                  ${this.lastCompletedMatch ? (!this.lastCompletedMatch.userWon ? '<span class="stamp-slam-defeated">DEFEATED</span>' : '<span class="stamp-slam-winner">WINNER</span>') : ''}
                </div>

                <!-- Center Score & Dynamic ELO Gain / Loss Pod -->
                <div class="cinematic-score-pod">
                  <div class="cinematic-big-score">${this.lastCompletedMatch ? `${this.lastCompletedMatch.scoreUser} - ${this.lastCompletedMatch.scoreOpponent}` : 'LOCKED IN'}</div>
                  <div class="cinematic-rr-pill ${isGain ? 'is-gain' : 'is-loss'}">
                    <span>${isGain ? '▲' : '▼'}</span>
                    <span>${isGain ? `+${ratingDelta}` : `-${Math.abs(ratingDelta)}`} RR</span>
                    <span class="pill-elo-preview">(${oldElo} ➔ ${newElo} ELO)</span>
                  </div>
                  <div class="recap-elo-mini-bar">
                    <div class="recap-elo-fill ${isGain ? 'is-gain' : 'is-loss'}" style="--start-lp: ${oldLp}%; --target-lp: ${newLp}%;"></div>
                  </div>
                  <span class="cinematic-score-label">${
                    this.lastCompletedMatch?.resolutionType === 'gavel' 
                      ? `GAVEL VERDICT (${this.lastCompletedMatch.roundDurationSeconds ? this.formatTimer(this.lastCompletedMatch.roundDurationSeconds) : 'RULING'})` 
                      : (this.lastCompletedMatch?.resolutionType === 'consensus' 
                        ? 'CONSENSUS STOPPAGE' 
                        : (this.lastCompletedMatch?.resolutionType === 'unanimous'
                          ? 'UNANIMOUS DECISION'
                          : (this.lastCompletedMatch?.resolutionType === 'split'
                            ? 'SPLIT DECISION'
                            : (this.lastCompletedMatch?.resolutionType?.toUpperCase() || 'DECISION'))))
                  }</span>
                  ${this.lastCompletedMatch ? `
                    <div class="intermission-stoppage-strip">
                      <span>⏱️ Stoppage: <strong>${this.lastCompletedMatch.officialStoppageTime || `${this.formatTimer(this.lastCompletedMatch.roundDurationSeconds || 180)} / 3:00 Max`}</strong></span>
                    </div>
                  ` : ''}
                </div>

                <!-- Opponent Card -->
                <div class="cinematic-art-card ${this.lastCompletedMatch ? (!this.lastCompletedMatch.userWon ? 'is-winner' : 'is-loser') : ''}">
                  <img src="${oppCardImg}" alt="Opponent Card" class="cinematic-art-img" />
                  <span class="cinematic-art-name">${this.lastCompletedMatch ? this.lastCompletedMatch.opponentName.split(' ')[0] : 'KAI'}</span>
                  ${this.lastCompletedMatch ? (this.lastCompletedMatch.userWon ? '<span class="stamp-slam-defeated">DEFEATED</span>' : '<span class="stamp-slam-winner">WINNER</span>') : ''}
                </div>
              </div>

              <!-- Footer with Auto-Advance timer and Skip -->
              <div class="cinematic-card-footer">
                <div class="card-auto-timer-row">
                  <span class="timer-dot-pulse">⚡</span>
                  <span class="timer-auto-text">AUTO-ADVANCING...</span>
                </div>
                <button class="cinematic-skip-btn" id="btn-card-next">
                  <span>Where You Are</span> ➔
                </button>
              </div>
              <div class="cinematic-laser-strip"></div>
            </div>
          ` : ''}

          ${this.cardStep === 1 ? `
            <!-- CARD 2: WHERE YOU ARE (3-Stage Stepper & Animated Loading LP Bar) -->
            <div class="cinematic-showcase-card" style="--card-glow: linear-gradient(90deg, #f59e0b, #ef4444);">
              <div class="card-hero-header">
                <div class="card-hero-badge" style="color: #fbbf24; border-color: rgba(251, 191, 36, 0.4); background: rgba(251, 191, 36, 0.12);">
                  <span class="badge-dot">●</span> 2/3 • WHERE YOU ARE
                </div>
                <span class="card-round-tag">TIER PROGRESS</span>
              </div>

              <!-- 3-Stage Milestone Stepper -->
              <div class="cinematic-stepper-track">
                <div class="cinematic-step-item ${isPassedQF ? 'passed' : (isCurrentQF ? 'active' : '')}">
                  <div class="cinematic-bubble">${isPassedQF ? '✓' : '1'}</div>
                  <span class="cinematic-step-title">QUARTERS</span>
                </div>
                <div class="cinematic-connector ${isPassedQF ? 'filled' : ''}"></div>
                <div class="cinematic-step-item ${isPassedSF ? 'passed' : (isCurrentSF ? 'active' : '')}">
                  <div class="cinematic-bubble">${isPassedSF ? '✓' : '2'}</div>
                  <span class="cinematic-step-title">SEMIS</span>
                </div>
                <div class="cinematic-connector ${isPassedSF ? 'filled' : ''}"></div>
                <div class="cinematic-step-item ${isChampion ? 'passed' : (isCurrentGF ? 'active' : '')}">
                  <div class="cinematic-bubble">${isChampion ? '👑' : '3'}</div>
                  <span class="cinematic-step-title">FINALS</span>
                </div>
              </div>

              <!-- Big Placement Headline & Animated Growing LP Progress Bar -->
              <div class="cinematic-rank-banner">
                <div class="cinematic-headline-status">
                  ${isChampion ? '👑 WORLD CHAMPION' : (isPassedQF ? 'TOP 4 LOCKED' : 'ROUND 1 ACTIVE')}
                </div>
                <div class="cinematic-tier-row">
                  <div class="cinematic-tier-name">
                    <span>${tierProgress.currentTier.icon}</span>
                    <span>${tierProgress.currentTier.name} ${userSub}</span>
                  </div>
                  <div class="cinematic-elo-pill ${isGain ? 'is-gain' : 'is-loss'}">
                    <span>${isGain ? '▲' : '▼'}</span>
                    <span>${isGain ? `+${ratingDelta}` : `-${Math.abs(ratingDelta)}`} ELO</span>
                    <span style="opacity: 0.85; margin-left: 3px;">
                      (<span class="live-elo-counter" data-start="${oldElo}" data-target="${newElo}">${newElo}</span> ELO)
                    </span>
                  </div>
                </div>

                <!-- Live Animated Growing / Loading LP Track -->
                <div class="cinematic-lp-track">
                  <div class="cinematic-lp-ghost ${isGain ? 'is-gain' : 'is-loss'}" style="width: ${oldLp}%;"></div>
                  <div class="cinematic-lp-fill ${isGain ? 'is-gain' : 'is-loss'}" style="--start-lp: ${oldLp}%; --target-lp: ${newLp}%;">
                    <div class="lp-spark-head"></div>
                  </div>
                </div>

                <div style="display: flex; justify-content: space-between; font-size: 11px; font-family: var(--font-mono); color: var(--text-dimmed); margin-top: 1px;">
                  <span>0 LP</span>
                  <span style="color: ${isGain ? '#34d399' : '#f87171'}; font-weight: 800;">
                    ${isGain ? `+${ratingDelta}` : `-${Math.abs(ratingDelta)}`} LP GAINED THIS MATCH
                  </span>
                  <span>100 LP (PROMOTION)</span>
                </div>
              </div>

              <!-- Footer with Back, Auto-Advance, and Skip -->
              <div class="cinematic-card-footer">
                <button class="cinematic-back-btn" id="btn-card-prev">
                  ← <span>Recap</span>
                </button>
                <div class="card-auto-timer-row">
                  <span class="timer-dot-pulse">⚡</span>
                  <span class="timer-auto-text">AUTO-ADVANCING...</span>
                </div>
                <button class="cinematic-skip-btn" id="btn-card-next">
                  <span>What's Next</span> ➔
                </button>
              </div>
              <div class="cinematic-laser-strip"></div>
            </div>
          ` : ''}

          ${this.cardStep === 2 ? `
            <!-- CARD 3: WHAT IS NEXT (Upcoming Opponent Hero & Countdown Button) -->
            <div class="cinematic-showcase-card" style="--card-glow: linear-gradient(90deg, #ef4444, #f59e0b);">
              <div class="card-hero-header">
                <div class="card-hero-badge" style="color: #f87171; border-color: rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.12);">
                  <span class="badge-dot">●</span> 3/3 • WHAT IS NEXT
                </div>
                <span class="card-round-tag">UPCOMING MATCH</span>
              </div>

              ${upcoming.opponent ? `
                <div class="cinematic-upcoming-hero">
                  <div class="upcoming-art-wrapper">
                    <img src="${upcoming.opponent.card?.image || '/assets/cyber_press_1788289745123.jpg'}" alt="${upcoming.opponent.name}" class="upcoming-art-img" />
                    <span class="upcoming-seed-chip">${upcoming.opponent.proSeed || 'SEED #2'}</span>
                  </div>
                  <div class="upcoming-meta">
                    <span class="upcoming-versus-title">VS ${upcoming.opponent.name.toUpperCase()}</span>
                    <span class="upcoming-role-badge">${upcoming.opponent.role}</span>
                    <p class="upcoming-prompt-preview">
                      "${upcoming.opponent.card?.prompt || 'Parametric generative artwork'}"
                    </p>
                  </div>
                </div>

                <button class="cinematic-fight-cta-btn" id="btn-intermission-skip">
                  <span>⚔️</span>
                  <span>FIGHT NOW (<span id="intermission-timer-val">${Math.max(0, this.intermissionSecondsLeft)}</span>s) ➔</span>
                </button>
              ` : (isChampion ? `
                <div class="cinematic-champion-hero">
                  <span class="champion-trophy-large">👑🏆</span>
                  <span class="champion-title">WORLD CHAMPION</span>
                  <span class="champion-subtitle">Grand Finals Winner • 1st Place Podium</span>
                  <button class="cinematic-fight-cta-btn" id="btn-standings-new-tournament" style="background: linear-gradient(135deg, #10b981, #059669); margin-top: 14px;">
                    <span>🔄</span>
                    <span>START NEW TOURNAMENT (100 CREDITS) ➔</span>
                  </button>
                </div>
              ` : `
                <div class="cinematic-champion-hero">
                  <span class="champion-trophy-large">👁️</span>
                  <span class="champion-title">SPECTATING FINALS</span>
                  <span class="champion-subtitle">Observe Championship Match live</span>
                  <button class="cinematic-fight-cta-btn" id="btn-standings-spectate" style="background: linear-gradient(135deg, #6366f1, #38bdf8); margin-top: 14px;">
                    <span>👁️</span>
                    <span>WATCH FINALS ➔</span>
                  </button>
                </div>
              `)}

              <div class="cinematic-card-footer" style="justify-content: flex-start;">
                <button class="cinematic-back-btn" id="btn-card-prev">
                  ← <span>Your Standing</span>
                </button>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Audience Sportsbook Settlement Reel (Reflecting Actual Bettor Won/Lost Outcomes)
  renderAudienceStandingsPage(): string {
    const curMatch = this.lastCompletedMatch;
    const cA = curMatch?.contenderA || {
      id: 'pA',
      name: this.bracket.quarterFinals[0].playerA?.name || 'LeadDesigner',
      role: this.bracket.quarterFinals[0].playerA?.role || 'Challenger',
      image: this.bracket.quarterFinals[0].playerA?.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg',
      votes: this.bracket.quarterFinals[0].votesA,
      isWinner: true
    };
    const cB = curMatch?.contenderB || {
      id: 'pB',
      name: this.bracket.quarterFinals[0].playerB?.name || 'Kai Takahashi',
      role: this.bracket.quarterFinals[0].playerB?.role || 'Challenger',
      image: this.bracket.quarterFinals[0].playerB?.card?.image || '/assets/cyber_press_1788289745123.jpg',
      votes: this.bracket.quarterFinals[0].votesB,
      isWinner: false
    };

    const bet = curMatch?.betResult;
    const currentBalance = this.walletManager ? Math.round(this.walletManager.getWalletState().cashBalanceUsd) : 2700;
    const oldBalance = bet ? (bet.wonBet ? Math.max(0, currentBalance - bet.payout) : currentBalance + bet.wager) : currentBalance;

    const isPassedQF = !!this.bracket.quarterFinals[0].winner;
    const isPassedSF = !!this.bracket.semiFinals[0].winner;
    const isCurrentQF = this.activeRoundKey === 'quarterFinals';
    const isCurrentSF = this.activeRoundKey === 'semiFinals';
    const isCurrentGF = this.activeRoundKey === 'grandFinal';

    const upcoming = this.getNextUpcomingMatch();

    const oldPct = Math.min(100, Math.max(8, Math.round((oldBalance / 5000) * 100)));
    const targetPct = Math.min(100, Math.max(8, Math.round((currentBalance / 5000) * 100)));

    return `
      <div class="cinematic-reel-viewport">
        <!-- Minimal 3-Step Tracker (Audience Sportsbook Edition) -->
        <div class="reel-step-tracker">
          <div class="reel-tracker-step ${this.cardStep === 0 ? 'is-active' : (this.cardStep > 0 ? 'is-completed' : '')}" data-step="0">
            <span class="tracker-bullet">${this.cardStep > 0 ? '✓' : '1'}</span>
            <span class="tracker-label">Duel Recap</span>
          </div>
          <div class="reel-tracker-line ${this.cardStep > 0 ? 'is-filled' : ''}"></div>
          <div class="reel-tracker-step ${this.cardStep === 1 ? 'is-active' : (this.cardStep > 1 ? 'is-completed' : '')}" data-step="1">
            <span class="tracker-bullet">${this.cardStep > 1 ? '✓' : '2'}</span>
            <span class="tracker-label">Your Bankroll</span>
          </div>
          <div class="reel-tracker-line ${this.cardStep > 1 ? 'is-filled' : ''}"></div>
          <div class="reel-tracker-step ${this.cardStep === 2 ? 'is-active' : ''}" data-step="2">
            <span class="tracker-bullet">3</span>
            <span class="tracker-label">Next Clash</span>
          </div>
        </div>

        <!-- THE SINGLE TRANSITIONAL SHOWCASE CARD (Only ONE card rendered at a time) -->
        <div class="cinematic-card-stage">
          ${this.cardStep === 0 ? `
            <!-- CARD 1: WHAT HAPPENED (Prediction Settlement & Contender Faceoff) -->
            <div class="cinematic-showcase-card" style="--card-glow: ${bet?.wonBet ? 'linear-gradient(90deg, #10b981, #06b6d4)' : (bet ? 'linear-gradient(90deg, #ef4444, #f59e0b)' : 'linear-gradient(90deg, #38bdf8, #818cf8)')};">
              <div class="card-hero-header">
                <div class="card-hero-badge" style="color: ${bet?.wonBet ? '#34d399' : (bet ? '#f87171' : '#38bdf8')}; border-color: ${bet?.wonBet ? 'rgba(52, 211, 153, 0.4)' : (bet ? 'rgba(248, 113, 113, 0.4)' : 'rgba(56, 189, 248, 0.4)')}; background: ${bet?.wonBet ? 'rgba(52, 211, 153, 0.12)' : (bet ? 'rgba(248, 113, 113, 0.12)' : 'rgba(56, 189, 248, 0.12)')};">
                  <span class="badge-dot">●</span> 1/3 • ${bet ? (bet.wonBet ? 'PREDICTION HIT' : 'PREDICTION SETTLED') : 'SPECTATOR RECAP'}
                </div>
                <span class="card-round-tag">${curMatch ? curMatch.label : 'CLASH RECAP'}</span>
              </div>

              <div class="cinematic-duel-faceoff">
                <!-- Contender A Card -->
                <div class="cinematic-art-card ${cA.isWinner ? 'is-winner' : 'is-loser'}">
                  <img src="${cA.image}" alt="${cA.name}" class="cinematic-art-img" />
                  <span class="cinematic-art-name">${cA.name.split(' ')[0].toUpperCase()}</span>
                  ${cA.isWinner ? '<span class="stamp-slam-winner">WINNER</span>' : '<span class="stamp-slam-defeated">DEFEATED</span>'}
                </div>

                <!-- Center Score & Dynamic Prediction Outcome Pod -->
                <div class="cinematic-score-pod">
                  <div class="cinematic-big-score">${cA.votes} - ${cB.votes}</div>
                  ${bet ? `
                    <div class="cinematic-rr-pill ${bet.wonBet ? 'is-gain' : 'is-loss'}">
                      <span>${bet.wonBet ? '🎉' : '💀'}</span>
                      <span>${bet.wonBet ? `+${bet.payout} CREDITS` : `-${bet.wager} CREDITS`}</span>
                      <span class="pill-elo-preview">(${bet.odds}x on ${bet.fighterName})</span>
                    </div>
                    <div class="recap-elo-mini-bar">
                      <div class="recap-elo-fill ${bet.wonBet ? 'is-gain' : 'is-loss'}" style="--start-lp: ${bet.wonBet ? '0%' : '100%'}; --target-lp: ${bet.wonBet ? '100%' : '0%'};"></div>
                    </div>
                    <span class="cinematic-score-label" style="color: ${bet.wonBet ? '#34d399' : '#f87171'}; font-weight: 800;">
                      ${bet.wonBet ? `PREDICTION HIT: +${bet.netProfit} CREDITS` : `FORECAST CONCLUDED (-${bet.wager})`}
                    </span>
                  ` : `
                    <div class="cinematic-rr-pill" style="background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.2); color: var(--text-secondary);">
                      <span>👁️</span>
                      <span>NO ACTIVE PREDICTION</span>
                      <span class="pill-elo-preview">(Spectator Observer)</span>
                    </div>
                    <span class="cinematic-score-label">${
                      curMatch?.resolutionType === 'gavel' 
                        ? `GAVEL VERDICT (${curMatch.roundDurationSeconds ? this.formatTimer(curMatch.roundDurationSeconds) : 'RULING'})` 
                        : (curMatch?.resolutionType === 'consensus' 
                          ? 'CONSENSUS STOPPAGE' 
                          : (curMatch?.resolutionType === 'unanimous'
                            ? 'UNANIMOUS DECISION'
                            : (curMatch?.resolutionType === 'split'
                              ? 'SPLIT DECISION'
                              : (curMatch?.resolutionType?.toUpperCase() || 'DECISION'))))
                    }</span>
                    ${curMatch ? `
                      <div class="intermission-stoppage-strip">
                        <span>⏱️ Stoppage: <strong>${curMatch.officialStoppageTime || `${this.formatTimer(curMatch.roundDurationSeconds || 180)} / 3:00 Max`}</strong></span>
                      </div>
                    ` : ''}
                  `}
                </div>

                <!-- Contender B Card -->
                <div class="cinematic-art-card ${cB.isWinner ? 'is-winner' : 'is-loser'}">
                  <img src="${cB.image}" alt="${cB.name}" class="cinematic-art-img" />
                  <span class="cinematic-art-name">${cB.name.split(' ')[0].toUpperCase()}</span>
                  ${cB.isWinner ? '<span class="stamp-slam-winner">WINNER</span>' : '<span class="stamp-slam-defeated">DEFEATED</span>'}
                </div>
              </div>

              <!-- Footer with Auto-Advance timer and Skip -->
              <div class="cinematic-card-footer">
                <div class="card-auto-timer-row">
                  <span class="timer-dot-pulse">⚡</span>
                  <span class="timer-auto-text">AUTO-ADVANCING...</span>
                </div>
                <button class="cinematic-skip-btn" id="btn-card-next">
                  <span>Your Bankroll</span> ➔
                </button>
              </div>
              <div class="cinematic-laser-strip"></div>
            </div>
          ` : ''}

          ${this.cardStep === 1 ? `
            <!-- CARD 2: WHERE YOU ARE (Predictions Bankroll & Stepper) -->
            <div class="cinematic-showcase-card" style="--card-glow: ${bet?.wonBet ? 'linear-gradient(90deg, #10b981, #3b82f6)' : 'linear-gradient(90deg, #f59e0b, #ef4444)'};">
              <div class="card-hero-header">
                <div class="card-hero-badge" style="color: #fbbf24; border-color: rgba(251, 191, 36, 0.4); background: rgba(251, 191, 36, 0.12);">
                  <span class="badge-dot">●</span> 2/3 • YOUR BANKROLL & PERFORMANCE
                </div>
                <span class="card-round-tag">PREDICTIONS ACCOUNT</span>
              </div>

              <!-- 3-Stage Milestone Stepper (Quarters -> Semis -> Finals) -->
              <div class="cinematic-stepper-track">
                <div class="cinematic-step-item ${isPassedQF ? 'passed' : (isCurrentQF ? 'active' : '')}">
                  <div class="cinematic-bubble">${isPassedQF ? '✓' : '1'}</div>
                  <span class="cinematic-step-title">QUARTERS</span>
                </div>
                <div class="cinematic-connector ${isPassedQF ? 'filled' : ''}"></div>
                <div class="cinematic-step-item ${isPassedSF ? 'passed' : (isCurrentSF ? 'active' : '')}">
                  <div class="cinematic-bubble">${isPassedSF ? '✓' : '2'}</div>
                  <span class="cinematic-step-title">SEMIS</span>
                </div>
                <div class="cinematic-connector ${isPassedSF ? 'filled' : ''}"></div>
                <div class="cinematic-step-item ${this.bracket.champion ? 'passed' : (isCurrentGF ? 'active' : '')}">
                  <div class="cinematic-bubble">${this.bracket.champion ? '👑' : '3'}</div>
                  <span class="cinematic-step-title">FINALS</span>
                </div>
              </div>

              <!-- Big Placement Headline & Animated Growing Credit Balance Bar -->
              <div class="cinematic-rank-banner">
                <div class="cinematic-headline-status">
                  ${bet ? (bet.wonBet ? '🎉 PREDICTION HIT • CREDITS CREDITED' : '📉 PREDICTION CONCLUDED • READY FOR NEXT CLASH') : '👁️ AUDIENCE OBSERVATION SEAT'}
                </div>
                <div class="cinematic-tier-row">
                  <div class="cinematic-tier-name">
                    <span>🪙</span>
                    <span>AVAILABLE BALANCE: <strong>${currentBalance.toLocaleString()}</strong> CREDITS</span>
                  </div>
                  ${bet ? `
                    <div class="cinematic-elo-pill ${bet.wonBet ? 'is-gain' : 'is-loss'}">
                      <span>${bet.wonBet ? '▲' : '▼'}</span>
                      <span>${bet.wonBet ? `+${bet.payout}` : `-${bet.wager}`} CREDITS</span>
                      <span style="opacity: 0.85; margin-left: 3px;">
                        (${bet.odds}x @ ${bet.fighterName})
                      </span>
                    </div>
                  ` : `
                    <div class="cinematic-elo-pill" style="background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.2); color: var(--text-secondary);">
                      <span>🛡️</span>
                      <span>ANTI-WHALE QUADRATIC</span>
                    </div>
                  `}
                </div>

                <!-- Live Animated Growing / Loading Credit Balance Bar -->
                <div class="cinematic-lp-track">
                  <div class="cinematic-lp-ghost ${bet?.wonBet ? 'is-gain' : (bet ? 'is-loss' : '')}" style="width: ${oldPct}%;"></div>
                  <div class="cinematic-lp-fill ${bet?.wonBet ? 'is-gain' : (bet ? 'is-loss' : '')}" style="--start-lp: ${oldPct}%; --target-lp: ${targetPct}%;">
                    <div class="lp-spark-head"></div>
                  </div>
                </div>

                <div style="display: flex; justify-content: space-between; font-size: 11px; font-family: var(--font-mono); color: var(--text-dimmed); margin-top: 1px;">
                  <span>0 CREDITS</span>
                  <span style="color: ${bet?.wonBet ? '#34d399' : (bet ? '#f87171' : 'var(--text-secondary)')}; font-weight: 800;">
                    ${bet ? (bet.wonBet ? `+${bet.payout} CREDITS ADDED TO YOUR BANKROLL` : `-${bet.wager} CREDITS DEDUCTED FOR PREDICTION`) : 'FULL TOURNAMENT PREDICTION POOL ACTIVE'}
                  </span>
                  <span>5,000 MAX CAP</span>
                </div>
              </div>

              <!-- Footer with Back, Auto-Advance, and Skip -->
              <div class="cinematic-card-footer">
                <button class="cinematic-back-btn" id="btn-card-prev">
                  ← <span>Recap</span>
                </button>
                <div class="card-auto-timer-row">
                  <span class="timer-dot-pulse">⚡</span>
                  <span class="timer-auto-text">AUTO-ADVANCING...</span>
                </div>
                <button class="cinematic-skip-btn" id="btn-card-next">
                  <span>Next Clash</span> ➔
                </button>
              </div>
              <div class="cinematic-laser-strip"></div>
            </div>
          ` : ''}

          ${this.cardStep === 2 ? `
            <!-- CARD 3: NEXT CLASH (UPCOMING MATCH TO PREDICT ON) -->
            <div class="cinematic-showcase-card" style="--card-glow: linear-gradient(90deg, #ef4444, #f59e0b);">
              <div class="card-hero-header">
                <div class="card-hero-badge" style="color: #f87171; border-color: rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.12);">
                  <span class="badge-dot">●</span> 3/3 • NEXT UPCOMING CLASH
                </div>
                <span class="card-round-tag">PREDICTIONS OPEN</span>
              </div>

              ${upcoming.match && upcoming.playerA && upcoming.playerB ? `
                <div class="cinematic-upcoming-hero">
                  <div class="upcoming-art-wrapper">
                    <img src="${upcoming.playerA.card?.image || '/assets/biomorphic_orchid_1788289722363.jpg'}" alt="${upcoming.playerA.name}" class="upcoming-art-img" />
                    <span class="upcoming-seed-chip">📍 ${upcoming.match.roomId || 'mainstream'}</span>
                  </div>
                  <div class="upcoming-meta">
                    <span class="upcoming-versus-title">${upcoming.playerA.name.split(' ')[0]} VS ${upcoming.playerB.name.split(' ')[0]}</span>
                    <span class="upcoming-role-badge">${upcoming.match.label}</span>
                    <p class="upcoming-prompt-preview">
                      Host Arena: <strong>${upcoming.match.roomId || 'Global Stadium'}</strong> • Parimutuel Pool: <strong>1,200 Credits</strong>
                    </p>
                  </div>
                </div>

                <button class="cinematic-fight-cta-btn" id="btn-intermission-skip" style="background: linear-gradient(135deg, #f59e0b, #d97706);">
                  <span>🎯</span>
                  <span>PREDICT NEXT CLASH (<span id="intermission-timer-val">${Math.max(0, this.intermissionSecondsLeft)}</span>s) ➔</span>
                </button>
              ` : `
                <div class="cinematic-champion-hero">
                  <span class="champion-trophy-large">👑🏆</span>
                  <span class="champion-title">TOURNAMENT COMPLETED</span>
                  <span class="champion-subtitle">All matches settled • Grand Champion Crowned</span>
                  <button class="cinematic-fight-cta-btn" id="btn-standings-spectate" style="background: linear-gradient(135deg, #10b981, #059669); margin-top: 14px;">
                    <span>🔮</span>
                    <span>RETURN TO PREDICTIONS LOBBY ➔</span>
                  </button>
                </div>
              `}

              <div class="cinematic-card-footer" style="justify-content: flex-start;">
                <button class="cinematic-back-btn" id="btn-card-prev">
                  ← <span>Your Bankroll</span>
                </button>
              </div>
              <div class="cinematic-laser-strip"></div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  // Page 4: Global ELO Ladder & Divisional Standings
  renderLeaderboardPage(): string {
    const allUsers = this.prestigeManager?.users || [];
    
    // Global elite ladder contenders showcasing competitive division hierarchy
    const worldContenders = [
      { id: 'elite-1', name: 'Astraea V', tag: 'astraea', role: 'Grandmaster Architect', avatarColor: '#f59e0b', avatarEmoji: '🌌', rep: 5420, elo: 3180, lp: 80, tier: 'Apex Grandmaster', tierSub: 'I', winRate: 88, streak: 9, peak: 3240, matches: '42W - 6L', isUser: false },
      { id: 'elite-2', name: 'Cipher Zero', tag: 'cipher', role: 'Neural Matrix Lead', avatarColor: '#8b5cf6', avatarEmoji: '👑', rep: 4100, elo: 2840, lp: 40, tier: 'Master Sovereign', tierSub: 'II', winRate: 83, streak: 6, peak: 2910, matches: '38W - 8L', isUser: false },
      { id: 'elite-3', name: 'Vesper Hex', tag: 'vesper', role: 'Vascular Synthographer', avatarColor: '#ec4899', avatarEmoji: '💠', rep: 2800, elo: 2460, lp: 60, tier: 'Diamond Maestro', tierSub: 'I', winRate: 76, streak: 4, peak: 2520, matches: '31W - 10L', isUser: false },
      ...allUsers.map((u) => {
        const c = u.career || { elo: 1560, lp: 60, tierSubdivision: 'II', winRate: 78, championshipStreak: 1, peakElo: 1610, matchesPlayed: 18, matchesWon: 14 };
        const tier = this.prestigeManager?.getUserTier(u.rep);
        return {
          id: u.id,
          name: u.name,
          tag: u.tag,
          role: u.role,
          avatarColor: u.avatarColor,
          avatarEmoji: u.avatarEmoji,
          rep: u.rep,
          elo: c.elo,
          lp: c.lp,
          tier: tier?.name || 'Gold Visualist',
          tierSub: c.tierSubdivision || 'II',
          winRate: c.winRate,
          streak: c.championshipStreak,
          peak: c.peakElo,
          matches: `${c.matchesWon}W - ${Math.max(0, c.matchesPlayed - c.matchesWon)}L`,
          isUser: u.id === 'user'
        };
      })
    ].sort((a, b) => b.elo - a.elo);

    return `
      <div class="leaderboard-page-container">
        <div class="standings-header-row">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 20px;">🏆</span>
            <div>
              <h3 style="font-family: var(--font-display); font-size: 16px; font-weight: 900; color: #ffffff;">
                Official Global Ranked ELO Ladder & Divisional Standings
              </h3>
              <p style="font-size: 11px; color: var(--text-dimmed); margin-top: 1px;">
                Season 1 Competitive Standings • Dynamic Matchmaking Rating (MMR) & Division LP
              </p>
            </div>
          </div>
          <div class="elo-delta-badge is-positive" style="font-size: 12px;">
            <span>⚡ Your ELO:</span>
            <span><strong>${this.prestigeManager?.getUser('user')?.career?.elo || 1560}</strong></span>
          </div>
        </div>

        <div class="leaderboard-toolbar">
          <div class="leaderboard-filter-chips">
            <button class="leaderboard-filter-btn active" data-filter="all">All Divisions (${worldContenders.length})</button>
            <button class="leaderboard-filter-btn" data-filter="apex">🌌 Apex & Master</button>
            <button class="leaderboard-filter-btn" data-filter="diamond">💠 Diamond</button>
            <button class="leaderboard-filter-btn" data-filter="plat">💎 Platinum</button>
            <button class="leaderboard-filter-btn" data-filter="gold">🥇 Gold & Below</button>
          </div>
          <input type="text" class="leaderboard-search-input" placeholder="🔍 Search contender or studio handle..." id="leaderboard-search" />
        </div>

        <div class="global-leaderboard-table">
          <div class="leaderboard-row header-row">
            <span>RANK</span>
            <span>CONTENDER</span>
            <span>DIVISION</span>
            <span>ELO RATING & LP</span>
            <span>WIN RATE</span>
            <span>STREAK</span>
            <span>PEAK ELO</span>
          </div>

          ${worldContenders.map((c, idx) => {
            const rankCls = idx === 0 ? 'rank-1' : (idx === 1 ? 'rank-2' : (idx === 2 ? 'rank-3' : ''));
            const rankLabel = idx === 0 ? '👑 #1' : (idx === 1 ? '🥈 #2' : (idx === 2 ? '🥉 #3' : `#${idx + 1}`));
            return `
              <div class="leaderboard-row ${c.isUser ? 'is-user' : ''}">
                <span class="rank-badge-box ${rankCls}">${rankLabel}</span>
                <div class="standings-player-box">
                  <div class="predict-player-avatar" style="background: ${c.avatarColor};">
                    ${c.avatarEmoji}
                  </div>
                  <div style="display: flex; flex-direction: column; gap: 1px;">
                    <span style="font-weight: 800; color: #fff;">
                      ${c.name} ${c.isUser ? '<span style="color: var(--theme-accent);">(You)</span>' : ''}
                    </span>
                    <span style="font-size: 10px; color: var(--text-dimmed);">${c.role}</span>
                  </div>
                </div>
                <div>
                  <span style="font-size: 12px; font-weight: 700; color: #fde68a;">${c.tier} ${c.tierSub}</span>
                </div>
                <div>
                  <span style="font-family: var(--font-mono); font-weight: 900; color: #38bdf8;">
                    ⚡ ${c.elo} <span style="font-size: 10.5px; color: var(--text-dimmed);">(${c.lp} LP)</span>
                  </span>
                </div>
                <div>
                  <span style="font-family: var(--font-mono); font-weight: 800; color: #34d399;">${c.winRate}%</span>
                  <span style="font-size: 9.5px; color: var(--text-dimmed); display: block;">${c.matches}</span>
                </div>
                <div>
                  <span style="font-family: var(--font-mono); font-size: 11px; font-weight: 800; color: #f87171;">
                    ${c.streak > 0 ? `🔥 ${c.streak}x` : '—'}
                  </span>
                </div>
                <div>
                  <span style="font-family: var(--font-mono); font-weight: 800; color: #fbbf24;">⚡ ${c.peak}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // Page 5: Challenger Ranked Career & Match History VOD Log
  renderCareerPage(): string {
    const user = this.prestigeManager?.getUser('user') || {
      name: 'You',
      rep: 890,
      career: {
        matchesPlayed: 18,
        matchesWon: 14,
        tournamentsEntered: 3,
        tournamentWins: 2,
        championshipStreak: 1,
        highestStreak: 4,
        totalEarningsCredits: 850,
        totalRepEarned: 890,
        winRate: 78,
        elo: 1560,
        peakElo: 1610,
        lp: 60,
        tierSubdivision: 'II',
        matchHistory: []
      }
    };

    const career = user.career || {
      matchesPlayed: 18,
      matchesWon: 14,
      tournamentsEntered: 3,
      tournamentWins: 2,
      championshipStreak: 1,
      highestStreak: 4,
      totalEarningsCredits: 850,
      totalRepEarned: 890,
      winRate: 78,
      elo: 1560,
      peakElo: 1610,
      lp: 60,
      tierSubdivision: 'II',
      matchHistory: []
    };

    const tierProgress = this.prestigeManager?.getTierProgress(user.rep) || {
      currentTier: PRESTIGE_TIERS[2],
      nextTier: PRESTIGE_TIERS[3],
      progressPct: 48,
      repInTier: 290,
      repNeededForTier: 600,
      repToNext: 310
    };

    const matchVods = career.matchHistory || [];

    return `
      <div class="career-page-container">
        <!-- Career Stats & Tier Card -->
        <div class="ranked-career-card" style="margin-bottom: 0;">
          <div class="ranked-career-header">
            <div class="ranked-career-tier-badge">
              <div class="ranked-tier-icon-box" style="background: ${tierProgress.currentTier.gradient};">
                <span>${tierProgress.currentTier.icon}</span>
              </div>
              <div class="ranked-tier-text-box">
                <span class="ranked-tier-division-label">DIVISION ${tierProgress.currentTier.division} • ${career.tierSubdivision} • ${career.lp} LP</span>
                <h2 class="ranked-tier-name-headline">${tierProgress.currentTier.name}</h2>
              </div>
            </div>

            <div class="tier-combat-perks-row">
              <span class="tier-perk-chip">⚡ ${tierProgress.currentTier.perk}</span>
              <span class="tier-perk-chip">💥 +${Math.round((tierProgress.currentTier.combatBonus?.critChanceBonus || 0) * 100)}% Crit Chance</span>
              <span class="tier-perk-chip">🚀 ${tierProgress.currentTier.combatBonus?.overdriveVelocity || 1.0}x Overdrive Rate</span>
            </div>
          </div>

          <div class="tier-progress-section">
            <div class="tier-progress-meta-row">
              <span style="font-weight: 800; color: #ffffff;">
                ${user.rep.toLocaleString()} <span style="color: var(--text-dimmed);">/ ${tierProgress.nextTier ? tierProgress.nextTier.minRep.toLocaleString() : 'MAX'} REP</span>
              </span>
              <span style="font-family: var(--font-mono); color: #fbbf24; font-weight: 800;">
                ${tierProgress.nextTier ? `${tierProgress.progressPct}% to ${tierProgress.nextTier.name} (+${tierProgress.repToNext} REP needed)` : '👑 APEX RANK ACHIEVED'}
              </span>
            </div>
            <div class="tier-progress-track">
              <div class="tier-progress-fill" style="width: ${tierProgress.progressPct}%;"></div>
            </div>
          </div>

          <div class="career-stats-row">
            <div class="career-stat-pod">
              <span class="career-stat-pod-val" style="color: #38bdf8;">⚡ ${career.elo}</span>
              <span class="career-stat-pod-lbl">Current ELO</span>
            </div>
            <div class="career-stat-pod">
              <span class="career-stat-pod-val" style="color: #fbbf24;">⚡ ${career.peakElo}</span>
              <span class="career-stat-pod-lbl">Season Peak ELO</span>
            </div>
            <div class="career-stat-pod">
              <span class="career-stat-pod-val" style="color: #34d399;">${career.winRate}%</span>
              <span class="career-stat-pod-lbl">${career.matchesWon}W - ${Math.max(0, career.matchesPlayed - career.matchesWon)}L</span>
            </div>
            <div class="career-stat-pod">
              <span class="career-stat-pod-val" style="color: #f87171;">🔥 ${career.championshipStreak}x</span>
              <span class="career-stat-pod-lbl">Win Streak (Best ${career.highestStreak}x)</span>
            </div>
            <div class="career-stat-pod">
              <span class="career-stat-pod-val" style="color: #a855f7;">$${career.totalEarningsCredits.toLocaleString()}</span>
              <span class="career-stat-pod-lbl">Cash Dividends</span>
            </div>
          </div>
        </div>

        <!-- ELO Progress Session Trail -->
        <div class="career-elo-chart-card">
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 18px;">📈</span>
              <h3 style="font-family: var(--font-display); font-size: 14px; font-weight: 800; color: #ffffff;">
                Session ELO Performance & Rating Velocity
              </h3>
            </div>
            <span style="font-family: var(--font-mono); font-size: 11px; color: #34d399; font-weight: 800;">
              +44 ELO Net Session Delta
            </span>
          </div>

          <div class="career-elo-spark-trail">
            <span class="spark-node">1,516 ELO</span>
            <span class="spark-arrow">➔</span>
            <span class="spark-node is-down">1,504 ELO (-12)</span>
            <span class="spark-arrow">➔</span>
            <span class="spark-node is-up">1,528 ELO (+24)</span>
            <span class="spark-arrow">➔</span>
            <span class="spark-node is-up" style="color: #fbbf24;">⚡ 1,560 ELO (+32)</span>
          </div>
        </div>

        <!-- Chronological Match History VOD Log -->
        <div style="display: flex; flex-direction: column; gap: 10px;">
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <h3 style="font-family: var(--font-display); font-size: 14px; font-weight: 800; color: #ffffff;">
              Chronological Match History & VOD Log
            </h3>
            <span style="font-family: var(--font-mono); font-size: 11px; color: var(--text-dimmed);">
              ${matchVods.length} recorded matches
            </span>
          </div>

          <div class="match-vods-list">
            ${matchVods.length === 0 ? `
              <div style="padding: 30px; text-align: center; background: rgba(0,0,0,0.3); border-radius: var(--radius-lg); color: var(--text-dimmed);">
                No ranked matches completed yet this session. Enter the arena to climb the ladder!
              </div>
            ` : matchVods.map(v => {
              const resBadge = v.resolutionType === 'tko' 
                ? '⚡ T.K.O. Knockout' 
                : (v.resolutionType === 'gavel' ? '⚖️ Gavel Verdict'
                : (v.resolutionType === 'consensus' ? '🤝 Consensus Stoppage'
                : (v.resolutionType === 'unanimous' ? '🏆 Unanimous Decision'
                : (v.resolutionType === 'split' ? '⚖️ Split Decision (+25 Grit Bonus)'
                : (v.resolutionType === 'suddendeath' ? '🚨 Sudden Death' : '🏆 Buzzer (3:00)')))));
              const deltaLabel = v.eloBreakdown.delta >= 0 ? `+${v.eloBreakdown.delta} RR` : `${v.eloBreakdown.delta} RR`;

              return `
                <div class="match-vod-card ${v.won ? 'is-win' : 'is-loss'}">
                  <div class="vod-outcome-col">
                    <span class="vod-outcome-badge ${v.won ? 'win' : 'loss'}">
                      ${v.won ? '👑 VICTORY' : '💔 DEFEAT'}
                    </span>
                    <span class="vod-meta-time">
                      ${v.roundKey === 'grandFinal' ? 'Grand Championship' : (v.roundKey === 'semiFinals' ? 'Semi-Finals' : 'Quarter-Finals')}
                    </span>
                  </div>

                  <div class="vod-versus-col">
                    <img src="${v.userCardImage}" class="vod-card-thumb" alt="Your Card" />
                    <span class="vod-vs-badge">VS</span>
                    <img src="${v.opponentCardImage}" class="vod-card-thumb" alt="${v.opponentName}" />
                    <div style="display: flex; flex-direction: column; gap: 1px;">
                      <span style="font-weight: 800; color: #fff; font-size: 12px;">${v.opponentName}</span>
                      <span style="font-size: 10px; color: var(--text-dimmed);">⚡ ${v.opponentElo} ELO</span>
                    </div>
                  </div>

                  <div style="display: flex; flex-direction: column; gap: 4px;">
                    <div>
                      <span class="vod-resolution-badge">${resBadge}</span>
                      <span style="font-family: var(--font-mono); font-weight: 800; color: #fff; font-size: 12px; margin-left: 6px;">
                        ${v.scoreUser} - ${v.scoreOpponent}
                      </span>
                    </div>
                    <div class="elo-breakdown-chips" style="margin-top: 2px;">
                      <span class="elo-chip ${v.won ? 'chip-green' : ''}">${v.eloBreakdown.baseWin >= 0 ? `+${v.eloBreakdown.baseWin} Win` : `${v.eloBreakdown.baseWin} Loss`}</span>
                      ${v.eloBreakdown.performanceBonus > 0 ? `<span class="elo-chip chip-gold">+${v.eloBreakdown.performanceBonus} MVP</span>` : ''}
                      ${v.eloBreakdown.streakBonus > 0 ? `<span class="elo-chip chip-gold">+${v.eloBreakdown.streakBonus} Streak</span>` : ''}
                      ${v.eloBreakdown.stompBonus > 0 ? `<span class="elo-chip chip-blue">+${v.eloBreakdown.stompBonus} TKO</span>` : ''}
                    </div>
                  </div>

                  <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
                    <span class="elo-delta-badge ${v.won ? 'is-positive' : 'is-negative'}" style="font-size: 12px; padding: 2px 8px;">
                      ${deltaLabel}
                    </span>
                    <span style="font-family: var(--font-mono); font-size: 10px; color: var(--text-dimmed);">
                      ${v.eloBreakdown.newElo} ELO (${v.eloBreakdown.newLp} LP)
                    </span>
                  </div>

                  <div style="text-align: right;">
                    <span style="font-family: var(--font-mono); font-size: 12px; font-weight: 800; color: #a855f7;">
                      ${v.creditsEarned > 0 ? `+$${v.creditsEarned}` : '$0'}
                    </span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  attachCommonHandlers(): void {
    if (!this.mountContainer) return;

    // Esports Hotkeys for High-Fluidity Hands-on Gaming
    const handleKeydown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

      if (e.key === ' ' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        this.castVote('A');
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        this.castVote('B');
      } else if (e.key === 'g' || e.key === 'G' || e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        const forceInstant = e.shiftKey;
        this.judgeCallTime('Judge ruling', forceInstant);
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        this.activeTab = this.activeTab === 'bracket' ? 'clash' : 'bracket';
        SoundFx.playPop();
        this.render();
      } else if (e.key === 'Escape') {
        if (this.selectedRecapMatch) {
          this.selectedRecapMatch = null;
          SoundFx.playPop();
          this.render();
        }
      }
    };

    if ((this as any)._keyHandler) {
      window.removeEventListener('keydown', (this as any)._keyHandler);
    }
    (this as any)._keyHandler = handleKeydown;
    window.addEventListener('keydown', handleKeydown);

    // Presiding Judge Gavel Strike button
    const gavelBtn = this.mountContainer.querySelector('#btn-judge-gavel');
    if (gavelBtn) {
      gavelBtn.addEventListener('click', (e: any) => {
        const forceInstant = e?.shiftKey || false;
        this.judgeCallTime('Judge ruling', forceInstant);
      });
    }

    // Tab switching
    this.mountContainer.querySelectorAll('.tournament-nav-tab[data-tab]').forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        const tab = tabBtn.getAttribute('data-tab');
        if (tab === 'clash' || tab === 'bracket' || tab === 'standings' || tab === 'leaderboard' || tab === 'career') {
          this.activeTab = tab;
          SoundFx.playPop();
          navigateTo(ROUTES.tournamentSubtab(tab));
          this.render();
        }
      });
    });

    // Global Leaderboard division filtering & search
    const filterBtns = this.mountContainer.querySelectorAll('.leaderboard-filter-btn');
    const searchInput = this.mountContainer.querySelector('#leaderboard-search') as HTMLInputElement | null;
    const rows = this.mountContainer.querySelectorAll('.global-leaderboard-table .leaderboard-row:not(.header-row)');

    filterBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        filterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const filter = btn.getAttribute('data-filter') || 'all';
        SoundFx.playPop();

        rows.forEach(row => {
          const tierText = (row.querySelector('div:nth-child(3) span')?.textContent || '').toLowerCase();
          let show = false;
          if (filter === 'all') show = true;
          else if (filter === 'apex' && (tierText.includes('apex') || tierText.includes('master'))) show = true;
          else if (filter === 'diamond' && tierText.includes('diamond')) show = true;
          else if (filter === 'plat' && tierText.includes('platinum')) show = true;
          else if (filter === 'gold' && (tierText.includes('gold') || tierText.includes('silver') || tierText.includes('bronze'))) show = true;

          (row as HTMLElement).style.display = show ? 'grid' : 'none';
        });
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const query = (e.target as HTMLInputElement).value.toLowerCase().trim();
        rows.forEach(row => {
          const nameText = (row.querySelector('.standings-player-box')?.textContent || '').toLowerCase();
          const matches = !query || nameText.includes(query);
          (row as HTMLElement).style.display = matches ? 'grid' : 'none';
        });
      });
    }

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


    // Submit artwork
    this.mountContainer.querySelector('#btn-submit-artwork')?.addEventListener('click', () => {
      this.openSubmitArtworkModal();
    });

    // Bracket node click: Inspect completed match recap or jump into live match
    this.mountContainer.querySelectorAll('.bracket-node-card').forEach(card => {
      card.addEventListener('click', () => {
        const round = card.getAttribute('data-round') as 'quarterFinals' | 'semiFinals' | 'grandFinal';
        const idx = parseInt(card.getAttribute('data-idx') || '0', 10);
        const match = this.bracket[round]?.[idx];
        if (!match) return;

        if (match.status === 'completed' || match.winner !== null) {
          this.selectedRecapMatch = match;
          SoundFx.playPop();
          this.render();
        } else if (match.status === 'live' || (this.activeRoundKey === round && this.activeMatchIndex === idx)) {
          this.activeRoundKey = round;
          this.activeMatchIndex = idx;
          this.activeTab = 'clash';
          if (match.roomId) {
            this.eventBus.emit('switch-room', { roomId: match.roomId });
          }
          this.eventBus.emit('match-start', { match, roundKey: round, matchIdx: idx });
          this.eventBus.emit('tab-change', { tab: 'clash' });
          SoundFx.playPop();
          this.render();
        } else {
          SoundFx.playPop();
          const toast = document.querySelector('#multiplayer-toast-container');
          if (toast) {
            const item = document.createElement('div');
            item.className = 'collab-toast active';
            item.innerHTML = `<span>⏳</span> Match Pending: Prerequisite matches must resolve first!`;
            toast.appendChild(item);
            setTimeout(() => item.remove(), 2500);
          }
        }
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

    // Sportsbook Wager Buttons (Audience Mode)
    this.mountContainer.querySelector('#btn-wager-a')?.addEventListener('click', () => {
      this.placeAudienceWager('A');
    });

    this.mountContainer.querySelector('#btn-wager-b')?.addEventListener('click', () => {
      this.placeAudienceWager('B');
    });

    // Quick Wager Asset Selector
    this.mountContainer.querySelectorAll('.wager-asset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const asset = (btn.getAttribute('data-asset') || 'CREDITS') as 'CREDITS' | 'SOL_DEVNET';
        this.selectedWagerAsset = asset;
        this.selectedWagerAmount = asset === 'SOL_DEVNET' ? 0.1 : 100;
        SoundFx.playPop();
        this.render();
      });
    });

    // Quick Wager Amount Chips Selector
    this.mountContainer.querySelectorAll('.wager-chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const amt = parseFloat(btn.getAttribute('data-amount') || '100');
        this.selectedWagerAmount = amt;
        SoundFx.playPop();
        this.render();
      });
    });

    // Claim SOL Winnings to Wallet
    this.mountContainer.querySelector('#btn-claim-sol-winnings')?.addEventListener('click', async (e) => {
      const targetBtn = e.currentTarget as HTMLButtonElement;
      if (!this.activeAudienceBet || this.activeAudienceBet.status !== 'won') return;
      targetBtn.disabled = true;
      targetBtn.innerHTML = '<span>⏳</span><span>RESERVING SOL DISBURSEMENT...</span>';
      SoundFx.playPop();

      try {
        const res = await fetch(`/api/battles/${this.activeAudienceBet.matchId}/wagers/claim`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            asset: this.activeAudienceBet.asset,
            wagerId: this.activeAudienceBet.wagerId
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to claim');
        SoundFx.playBalatroChime();

        if (data.status === 'confirmed' && data.signature) {
          this.activeAudienceBet.claimStatus = 'claimed';
          this.activeAudienceBet.claimSignature = data.signature;
          this.pushCasterCommentary('Apex', `🚀 ON-CHAIN CLAIM FINALIZED: Broadcast confirmed on Solana! Tx: ${data.signature.slice(0, 12)}...`);
          this.render();
        } else {
          this.activeAudienceBet.claimStatus = 'claiming';
          if (data.withdrawalId) {
            this.activeAudienceBet.claimWithdrawalId = data.withdrawalId;
          }
          const jobLabel = data.status === 'in_flight' ? 'IN FLIGHT' : (data.withdrawalId?.slice(0, 8) || 'QUEUED');
          this.pushCasterCommentary('Apex', `⚡ ON-CHAIN CLAIM QUEUED: ${this.activeAudienceBet.potentialPayout} SOL in custodial outbox! Tx Job: #${jobLabel}`);
          targetBtn.innerHTML = `<span>⏳</span><span>QUEUED ON-CHAIN (#${jobLabel})</span>`;
          targetBtn.style.background = '#059669';

          // Auto-poll in-flight outbox withdrawal for on-chain finality confirmation
          this.pollInFlightClaimStatus(data.withdrawalId, this.activeAudienceBet.wagerId);
        }
      } catch (err: any) {
        SoundFx.playBuzzer();
        this.pushCasterCommentary('Nova', `⚠️ CLAIM FAILED: ${err.message}`);
        targetBtn.disabled = false;
        targetBtn.innerHTML = '<span>⚡</span><span>RETRY CLAIM SOL</span>';
      }
    });



    // Presiding Judge Fast Forward Button
    this.mountContainer.querySelector('#btn-fast-forward')?.addEventListener('click', () => {
      this.fastForwardCurrentMatch();
    });

    // Toggle Autonomous Challenger Auto-Clash
    this.mountContainer.querySelector('#btn-toggle-autoclash')?.addEventListener('click', () => {
      this.autoClashEnabled = !this.autoClashEnabled;
      SoundFx.playPop();
      this.pushCasterCommentary('Apex', `AUTO-CLASH: ${this.autoClashEnabled ? 'Autonomous Token Combat ENGAGED!' : 'Manual Control Active.'}`);
      this.render();
    });

    // Fast-Simulate Bracket Directly to Champion
    this.mountContainer.querySelector('#btn-instant-simulate-champ')?.addEventListener('click', () => {
      SoundFx.playPop();
      this.instantSimulateToChampion();
    });

    // Rematch from Elimination Screen
    this.mountContainer.querySelector('#btn-rematch-eliminated')?.addEventListener('click', () => {
      if ((this as any)._advanceTimer) clearTimeout((this as any)._advanceTimer);
      this.resetTournament();
    });

    // Spectate Remaining Tournament from Elimination Screen
    this.mountContainer.querySelector('#btn-spectate-eliminated')?.addEventListener('click', () => {
      if ((this as any)._advanceTimer) clearTimeout((this as any)._advanceTimer);
      this.spectateRemainingTournament();
    });

    // Play Again from Champion Podium
    this.mountContainer.querySelector('#btn-play-again-podium')?.addEventListener('click', () => {
      this.resetTournament();
    });

    // Advance to Next Round Immediately from Victory Overlay
    this.mountContainer.querySelector('#btn-victory-advance-now')?.addEventListener('click', () => {
      if ((this as any)._advanceTimer) clearTimeout((this as any)._advanceTimer);
      this.activeModal = null;
      const match = this.getCurrentMatch();
      if (match) this.advanceBracketNode(match);
    });

    // View Bracket from Champion Podium
    this.mountContainer.querySelector('#btn-view-bracket-podium')?.addEventListener('click', () => {
      this.activeModal = null;
      SoundFx.playPop();
      const bracketEl = document.getElementById('section-bracket');
      if (bracketEl) {
        bracketEl.scrollIntoView({ behavior: 'smooth' });
      } else {
        this.activeTab = 'bracket';
        this.render();
      }
    });

    // View Pro Standings from Champion Podium
    this.mountContainer.querySelector('#btn-view-standings-podium')?.addEventListener('click', () => {
      this.activeModal = null;
      SoundFx.playPop();
      const standingsEl = document.getElementById('section-standings');
      if (standingsEl) {
        standingsEl.scrollIntoView({ behavior: 'smooth' });
      } else {
        this.activeTab = 'standings';
        this.render();
      }
    });

    // Close Match Recap Modal
    this.mountContainer.querySelector('#btn-close-recap-modal')?.addEventListener('click', () => {
      this.selectedRecapMatch = null;
      SoundFx.playPop();
      this.render();
    });

    // Jump into Live Clash from Bracket Banner
    this.mountContainer.querySelector('#btn-bracket-jump-clash')?.addEventListener('click', () => {
      this.activeTab = 'clash';
      SoundFx.playPop();
      this.render();
    });

    // Skip Intermission Break and Clash Immediately
    this.mountContainer.querySelector('#btn-intermission-skip')?.addEventListener('click', () => {
      SoundFx.playPop();
      this.endIntermissionAndStartNextMatch();
    });

    // Start Next Clash from Standings
    this.mountContainer.querySelector('#btn-start-next-clash')?.addEventListener('click', () => {
      SoundFx.playPop();
      this.endIntermissionAndStartNextMatch();
    });

    // Spectate from Standings
    this.mountContainer.querySelector('#btn-standings-spectate')?.addEventListener('click', () => {
      SoundFx.playPop();
      this.spectateRemainingTournament();
    });

    // Start New Tournament from Standings
    this.mountContainer.querySelector('#btn-standings-new-tournament')?.addEventListener('click', () => {
      SoundFx.playPop();
      this.resetTournament();
    });

    // Cinematic Automated Card Reel Navigation
    this.mountContainer.querySelectorAll('.reel-tracker-step').forEach(stepEl => {
      stepEl.addEventListener('click', () => {
        const stepNum = parseInt(stepEl.getAttribute('data-step') || '0', 10);
        this.advanceToCardStep(stepNum);
      });
    });

    this.mountContainer.querySelector('#btn-card-next')?.addEventListener('click', () => {
      this.advanceToCardStep(Math.min(2, this.cardStep + 1));
    });

    this.mountContainer.querySelector('#btn-card-prev')?.addEventListener('click', () => {
      this.advanceToCardStep(Math.max(0, this.cardStep - 1));
    });

    // Animate Live Rolling Number Counters
    this.mountContainer.querySelectorAll('.live-elo-counter').forEach(el => {
      const start = parseInt(el.getAttribute('data-start') || '0', 10);
      const target = parseInt(el.getAttribute('data-target') || '0', 10);
      if (start !== target) {
        let current = start;
        const diff = target - start;
        const steps = 24;
        const stepVal = diff / steps;
        let count = 0;
        el.textContent = `${start}`;
        const timer = setInterval(() => {
          count++;
          current += stepVal;
          if (count >= steps) {
            current = target;
            clearInterval(timer);
          }
          el.textContent = `${Math.round(current)}`;
        }, 35);
      }
    });

    // Reset / Play Again from Bracket Banner
    this.mountContainer.querySelector('#btn-bracket-reset-tournament')?.addEventListener('click', () => {
      this.resetTournament();
    });

    // Exit
    this.mountContainer.querySelector('#tournament-exit-btn')?.addEventListener('click', () => {
      this.cleanup();
      this.eventBus.emit('exit-tournament');
      navigateTo(ROUTES.tournament());
    });
  }
}
