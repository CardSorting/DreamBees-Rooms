/**
 * DreamBees Rooms - Social Hierarchy & Prestige Reputation Engine
 * Manages studio reputation, curator favor, prestige hierarchy tiers, and peer endorsements.
 */

import { Author, Artwork, IEventBus } from '../types/index';
import { SoundFx } from './soundFx';

export interface PrestigeTier {
  id: string;
  division: number;
  name: string;
  minRep: number;
  maxRep: number;
  icon: string;
  badge: string;
  color: string;
  gradient: string;
  perk: string;
  combatBonus: {
    procRateMultiplier: number;
    critChanceBonus: number;
    overdriveVelocity: number;
    votePowerBonus: number;
  };
}

export interface EloBreakdown {
  delta: number;
  baseWin: number;
  performanceBonus: number;
  streakBonus: number;
  stompBonus: number;
  oldElo: number;
  newElo: number;
  oldLp: number;
  newLp: number;
  divisionLabel: string;
  promotedTier?: PrestigeTier;
  demotedTier?: PrestigeTier;
}

export interface MatchHistoryRecord {
  id: string;
  timestamp: number;
  opponentName: string;
  opponentAvatar: string;
  opponentRole: string;
  opponentElo: number;
  userCardImage: string;
  opponentCardImage: string;
  won: boolean;
  scoreUser: number;
  scoreOpponent: number;
  roundKey: string;
  resolutionType: 'tko' | 'suddendeath' | 'buzzer' | 'gavel' | 'consensus' | 'unanimous' | 'split';
  eloBreakdown: EloBreakdown;
  creditsEarned: number;
}

export interface PlayerCareerStats {
  matchesPlayed: number;
  matchesWon: number;
  tournamentsEntered: number;
  tournamentWins: number;
  championshipStreak: number;
  highestStreak: number;
  totalEarningsCredits: number;
  totalRepEarned: number;
  winRate: number;
  elo: number;
  peakElo: number;
  lp: number; // 0 to 100 Ladder Points
  tierSubdivision: 'IV' | 'III' | 'II' | 'I';
  lastEloDelta?: EloBreakdown;
  matchHistory?: MatchHistoryRecord[];
}

export interface PrestigeUser extends Author {
  id: string;
  rep: number;
  favorsBestowed?: number;
  career?: PlayerCareerStats;
}

export const PRESTIGE_TIERS: PrestigeTier[] = [
  {
    id: 'tier-bronze',
    division: 1,
    name: 'Bronze Initiate',
    minRep: 0,
    maxRep: 249,
    icon: '🌱',
    badge: '🥉 Bronze',
    color: '#cd7f32',
    gradient: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
    perk: 'Base Latent Reactor • 1x Nitro Multiplier',
    combatBonus: { procRateMultiplier: 1.0, critChanceBonus: 0, overdriveVelocity: 1.0, votePowerBonus: 0 }
  },
  {
    id: 'tier-silver',
    division: 2,
    name: 'Silver Stylist',
    minRep: 250,
    maxRep: 599,
    icon: '🥈',
    badge: '🥈 Silver',
    color: '#94a3b8',
    gradient: 'linear-gradient(135deg, #94a3b8 0%, #475569 100%)',
    perk: 'DNA Synthesis Contributor • +10% Latent Proc Velocity',
    combatBonus: { procRateMultiplier: 1.1, critChanceBonus: 0.05, overdriveVelocity: 1.1, votePowerBonus: 1 }
  },
  {
    id: 'tier-gold',
    division: 3,
    name: 'Gold Visualist',
    minRep: 600,
    maxRep: 1199,
    icon: '🥇',
    badge: '🥇 Gold',
    color: '#fbbf24',
    gradient: 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)',
    perk: 'S-Tier Vote Weight • +15% Critical Hit Chance',
    combatBonus: { procRateMultiplier: 1.2, critChanceBonus: 0.15, overdriveVelocity: 1.25, votePowerBonus: 2 }
  },
  {
    id: 'tier-platinum',
    division: 4,
    name: 'Platinum Virtuoso',
    minRep: 1200,
    maxRep: 1999,
    icon: '💎',
    badge: '💎 Platinum',
    color: '#38bdf8',
    gradient: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 100%)',
    perk: 'Overdrive Resonance • 1.5x Token Yield • Priority Seeding',
    combatBonus: { procRateMultiplier: 1.3, critChanceBonus: 0.20, overdriveVelocity: 1.4, votePowerBonus: 3 }
  },
  {
    id: 'tier-diamond',
    division: 5,
    name: 'Diamond Maestro',
    minRep: 2000,
    maxRep: 3199,
    icon: '💠',
    badge: '💠 Diamond',
    color: '#818cf8',
    gradient: 'linear-gradient(135deg, #818cf8 0%, #4f46e5 100%)',
    perk: 'High-Octane Spark Surge • Custom Holo Card Aura',
    combatBonus: { procRateMultiplier: 1.4, critChanceBonus: 0.25, overdriveVelocity: 1.5, votePowerBonus: 4 }
  },
  {
    id: 'tier-master',
    division: 6,
    name: 'Master Sovereign',
    minRep: 3200,
    maxRep: 4999,
    icon: '👑',
    badge: '👑 Master',
    color: '#ec4899',
    gradient: 'linear-gradient(135deg, #ec4899 0%, #be185d 100%)',
    perk: "Director's Favor Seal • 2x Cash Dividends • Exclusive Crown",
    combatBonus: { procRateMultiplier: 1.5, critChanceBonus: 0.30, overdriveVelocity: 1.65, votePowerBonus: 5 }
  },
  {
    id: 'tier-apex',
    division: 7,
    name: 'Apex Grandmaster',
    minRep: 5000,
    maxRep: 99999,
    icon: '🌌',
    badge: '🌌 Grandmaster',
    color: '#a855f7',
    gradient: 'linear-gradient(135deg, #a855f7 0%, #7c3aed 100%)',
    perk: 'Eternal Arena Aura • Global Hall of Fame Induction • World Invite',
    combatBonus: { procRateMultiplier: 1.7, critChanceBonus: 0.35, overdriveVelocity: 2.0, votePowerBonus: 7 }
  }
];

export class PrestigeManager {
  eventBus: IEventBus;
  users: PrestigeUser[];

  constructor(eventBus: IEventBus) {
    this.eventBus = eventBus;

    // Leaderboard state with initialized career stats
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
        favorsBestowed: 18,
        career: {
          matchesPlayed: 24,
          matchesWon: 19,
          tournamentsEntered: 4,
          tournamentWins: 3,
          championshipStreak: 2,
          highestStreak: 5,
          totalEarningsCredits: 1200,
          totalRepEarned: 1240,
          winRate: 79,
          elo: 1840,
          peakElo: 1880,
          lp: 40,
          tierSubdivision: 'IV'
        }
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
        favorsBestowed: 9,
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
          matchHistory: [
            {
              id: 'match-prev-1',
              timestamp: Date.now() - 1000 * 60 * 45,
              opponentName: 'Elena Vance',
              opponentAvatar: '⚡',
              opponentRole: 'Art Director',
              opponentElo: 1840,
              userCardImage: '/assets/biomorphic_orchid_1788289722363.jpg',
              opponentCardImage: '/assets/cyber_press_1788289745123.jpg',
              won: true,
              scoreUser: 94,
              scoreOpponent: 82,
              roundKey: 'grandFinal',
              resolutionType: 'tko',
              eloBreakdown: {
                delta: 32,
                baseWin: 22,
                performanceBonus: 6,
                streakBonus: 4,
                stompBonus: 6,
                oldElo: 1528,
                newElo: 1560,
                oldLp: 28,
                newLp: 60,
                divisionLabel: 'Division II'
              },
              creditsEarned: 350
            },
            {
              id: 'match-prev-2',
              timestamp: Date.now() - 1000 * 60 * 120,
              opponentName: 'Kai Takahashi',
              opponentAvatar: '🎨',
              opponentRole: '3D/VFX Lead',
              opponentElo: 1420,
              userCardImage: '/assets/biomorphic_orchid_1788289722363.jpg',
              opponentCardImage: '/assets/quantum_cat_1788289698452.jpg',
              won: true,
              scoreUser: 89,
              scoreOpponent: 74,
              roundKey: 'semiFinals',
              resolutionType: 'buzzer',
              eloBreakdown: {
                delta: 24,
                baseWin: 18,
                performanceBonus: 3,
                streakBonus: 3,
                stompBonus: 0,
                oldElo: 1504,
                newElo: 1528,
                oldLp: 4,
                newLp: 28,
                divisionLabel: 'Division II'
              },
              creditsEarned: 150
            },
            {
              id: 'match-prev-3',
              timestamp: Date.now() - 1000 * 60 * 360,
              opponentName: 'Mira Sol',
              opponentAvatar: '🌿',
              opponentRole: 'Generative Artist',
              opponentElo: 1280,
              userCardImage: '/assets/biomorphic_orchid_1788289722363.jpg',
              opponentCardImage: '/assets/latent_mind_1788289733981.jpg',
              won: false,
              scoreUser: 85,
              scoreOpponent: 88,
              roundKey: 'quarterFinals',
              resolutionType: 'suddendeath',
              eloBreakdown: {
                delta: -12,
                baseWin: -12,
                performanceBonus: 0,
                streakBonus: 0,
                stompBonus: 0,
                oldElo: 1516,
                newElo: 1504,
                oldLp: 16,
                newLp: 4,
                divisionLabel: 'Division II'
              },
              creditsEarned: 0
            }
          ]
        }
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
        favorsBestowed: 6,
        career: {
          matchesPlayed: 15,
          matchesWon: 10,
          tournamentsEntered: 2,
          tournamentWins: 1,
          championshipStreak: 0,
          highestStreak: 3,
          totalEarningsCredits: 400,
          totalRepEarned: 640,
          winRate: 67,
          elo: 1420,
          peakElo: 1470,
          lp: 20,
          tierSubdivision: 'IV'
        }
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
        favorsBestowed: 4,
        career: {
          matchesPlayed: 11,
          matchesWon: 7,
          tournamentsEntered: 2,
          tournamentWins: 0,
          championshipStreak: 0,
          highestStreak: 2,
          totalEarningsCredits: 200,
          totalRepEarned: 480,
          winRate: 64,
          elo: 1280,
          peakElo: 1310,
          lp: 80,
          tierSubdivision: 'II'
        }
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
        favorsBestowed: 3,
        career: {
          matchesPlayed: 9,
          matchesWon: 5,
          tournamentsEntered: 1,
          tournamentWins: 0,
          championshipStreak: 0,
          highestStreak: 2,
          totalEarningsCredits: 100,
          totalRepEarned: 390,
          winRate: 56,
          elo: 1190,
          peakElo: 1220,
          lp: 90,
          tierSubdivision: 'III'
        }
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

  getTierProgress(rep: number): {
    currentTier: PrestigeTier;
    nextTier: PrestigeTier | null;
    progressPct: number;
    repInTier: number;
    repNeededForTier: number;
    repToNext: number;
  } {
    const currentTier = this.getUserTier(rep);
    const currentIndex = PRESTIGE_TIERS.findIndex(t => t.id === currentTier.id);
    const nextTier = currentIndex < PRESTIGE_TIERS.length - 1 ? PRESTIGE_TIERS[currentIndex + 1] : null;

    if (!nextTier) {
      return {
        currentTier,
        nextTier: null,
        progressPct: 100,
        repInTier: rep - currentTier.minRep,
        repNeededForTier: 0,
        repToNext: 0
      };
    }

    const tierRange = nextTier.minRep - currentTier.minRep;
    const progressWithinTier = Math.max(0, rep - currentTier.minRep);
    const progressPct = Math.min(100, Math.round((progressWithinTier / tierRange) * 100));
    const repToNext = Math.max(0, nextTier.minRep - rep);

    return {
      currentTier,
      nextTier,
      progressPct,
      repInTier: progressWithinTier,
      repNeededForTier: tierRange,
      repToNext
    };
  }

  /**
   * Calculate Expected Win Probability between two contenders based on ELO
   * Standard esports Elo probability curve: 1 / (1 + 10^((opp - player)/400))
   */
  getWinProbability(playerElo: number, opponentElo: number): number {
    return 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  }

  /**
   * Calculate dynamic ladder ELO & LP changes after a match
   * Features:
   * - Expected win probability scaling (underdog win bonus)
   * - Performance bonus for high aesthetic score (MVP)
   * - TKO Domination stomp bonus (+6 ELO)
   * - Win streak bonus (+3 to +10 ELO)
   * - Sudden death cushion (loss mitigation)
   */
  calculateMatchEloDelta(
    playerElo: number,
    opponentElo: number,
    won: boolean,
    opts: {
      aestheticScore?: number;
      isTko?: boolean;
      isSuddenDeath?: boolean;
      currentStreak?: number;
    } = {}
  ): EloBreakdown {
    const expected = this.getWinProbability(playerElo, opponentElo);
    const kFactor = 32;

    let baseWin = 0;
    let performanceBonus = 0;
    let stompBonus = 0;
    let streakBonus = 0;

    if (won) {
      // Underdog or favorite win base
      baseWin = Math.round(kFactor * (1 - expected));
      baseWin = Math.max(12, Math.min(36, baseWin)); // Clamped to healthy competitive bounds

      // Performance bonus (aesthetic score >= 90)
      if (opts.aestheticScore && opts.aestheticScore >= 90) {
        performanceBonus = Math.min(8, Math.round((opts.aestheticScore - 85) * 0.8));
      }

      // TKO Domination stomp bonus
      if (opts.isTko) {
        stompBonus = 6;
      }

      // Hot Streak multiplier (2+ wins)
      if (opts.currentStreak && opts.currentStreak >= 2) {
        streakBonus = Math.min(10, opts.currentStreak * 3);
      }
    } else {
      // Loss
      let baseLoss = Math.round(kFactor * expected);
      baseLoss = Math.max(10, Math.min(30, baseLoss));

      // Sudden death loss mitigation cushion
      if (opts.isSuddenDeath) {
        baseLoss = Math.round(baseLoss * 0.6); // 40% loss mitigation
      }
      baseWin = -baseLoss;
    }

    const totalDelta = baseWin + performanceBonus + stompBonus + streakBonus;
    const oldElo = playerElo;
    const newElo = Math.max(400, playerElo + totalDelta);

    // Calculate LP (Ladder Points within current 100-point subdivision)
    const oldLp = oldElo % 100;
    const newLp = newElo % 100;

    const subdivisions: Array<'IV' | 'III' | 'II' | 'I'> = ['IV', 'III', 'II', 'I'];
    const subIndex = Math.floor((newElo % 400) / 100);
    const divisionLabel = `Division ${subdivisions[Math.min(3, Math.max(0, subIndex))]}`;

    return {
      delta: totalDelta,
      baseWin,
      performanceBonus,
      stompBonus,
      streakBonus,
      oldElo,
      newElo,
      oldLp,
      newLp,
      divisionLabel
    };
  }

  recordMatchResult(
    userId: string,
    won: boolean,
    isTournamentFinal = false,
    creditEarnings = 0,
    matchMeta: {
      opponentName?: string;
      opponentAvatar?: string;
      opponentRole?: string;
      opponentElo?: number;
      userCardImage?: string;
      opponentCardImage?: string;
      scoreUser?: number;
      scoreOpponent?: number;
      roundKey?: string;
      aestheticScore?: number;
      isTko?: boolean;
      isSuddenDeath?: boolean;
      isGavel?: boolean;
      isConsensus?: boolean;
      resolutionType?: 'tko' | 'suddendeath' | 'buzzer' | 'gavel' | 'consensus' | 'unanimous' | 'split';
    } = {}
  ): EloBreakdown | null {
    const user = this.getUser(userId);
    if (!user) return null;
    if (!user.career) {
      user.career = {
        matchesPlayed: 0,
        matchesWon: 0,
        tournamentsEntered: 1,
        tournamentWins: 0,
        championshipStreak: 0,
        highestStreak: 0,
        totalEarningsCredits: 0,
        totalRepEarned: user.rep,
        winRate: 0,
        elo: 1560,
        peakElo: 1560,
        lp: 60,
        tierSubdivision: 'II',
        matchHistory: []
      };
    }

    const opponentElo = matchMeta.opponentElo || 1500;

    const eloBreakdown = this.calculateMatchEloDelta(
      user.career.elo,
      opponentElo,
      won,
      {
        aestheticScore: matchMeta.aestheticScore,
        isTko: matchMeta.isTko,
        isSuddenDeath: matchMeta.isSuddenDeath,
        currentStreak: user.career.championshipStreak
      }
    );

    user.career.lastEloDelta = eloBreakdown;
    user.career.elo = eloBreakdown.newElo;
    user.career.lp = eloBreakdown.newLp;
    if (user.career.elo > user.career.peakElo) {
      user.career.peakElo = user.career.elo;
    }

    // Determine Subdivision based on LP/Elo
    const subdivisions: Array<'IV' | 'III' | 'II' | 'I'> = ['IV', 'III', 'II', 'I'];
    const subIndex = Math.floor((user.career.elo % 400) / 100);
    user.career.tierSubdivision = subdivisions[Math.min(3, Math.max(0, subIndex))];

    user.career.matchesPlayed++;
    if (won) {
      user.career.matchesWon++;
      user.career.championshipStreak++;
      if (user.career.championshipStreak > user.career.highestStreak) {
        user.career.highestStreak = user.career.championshipStreak;
      }
      if (isTournamentFinal) {
        user.career.tournamentWins++;
      }
    } else {
      user.career.championshipStreak = 0;
    }

    if (creditEarnings > 0) {
      user.career.totalEarningsCredits += creditEarnings;
    }

    user.career.winRate = Math.round((user.career.matchesWon / user.career.matchesPlayed) * 100);

    // Append to Match History VOD Log
    if (!user.career.matchHistory) {
      user.career.matchHistory = [];
    }
    user.career.matchHistory.unshift({
      id: `match-${Date.now()}`,
      timestamp: Date.now(),
      opponentName: matchMeta.opponentName || 'Tournament Rival',
      opponentAvatar: matchMeta.opponentAvatar || '⚡',
      opponentRole: matchMeta.opponentRole || 'Challenger',
      opponentElo: opponentElo,
      userCardImage: matchMeta.userCardImage || '/assets/biomorphic_orchid_1788289722363.jpg',
      opponentCardImage: matchMeta.opponentCardImage || '/assets/cyber_press_1788289745123.jpg',
      won,
      scoreUser: matchMeta.scoreUser || (won ? 92 : 78),
      scoreOpponent: matchMeta.scoreOpponent || (won ? 78 : 92),
      roundKey: matchMeta.roundKey || (isTournamentFinal ? 'grandFinal' : 'tournament'),
      resolutionType: matchMeta.resolutionType || (matchMeta.isGavel ? 'gavel' : (matchMeta.isConsensus ? 'consensus' : (matchMeta.isTko ? 'tko' : (matchMeta.isSuddenDeath ? 'suddendeath' : 'buzzer')))),
      eloBreakdown,
      creditsEarned: creditEarnings
    });
    if (user.career.matchHistory.length > 20) {
      user.career.matchHistory.pop();
    }

    // Add reputation and check for promotion
    const oldTier = this.getUserTier(user.rep);
    let baseRep = won ? (isTournamentFinal ? 1500 : 50) : 10;
    const isSplitDefeat = !won && matchMeta.resolutionType === 'split';
    if (isSplitDefeat) {
      baseRep += 25; // Combat sports: Split Decision Grit Bonus
    }
    this.addReputation(userId, baseRep, isSplitDefeat ? 'Ranked Match Split Decision Grit Bonus' : 'Ranked Match Outcome');
    const newTier = this.getUserTier(user.rep);

    if (newTier.division > oldTier.division) {
      eloBreakdown.promotedTier = newTier;
    }

    this.eventBus.emit('career-stats-updated', { user, career: user.career, eloBreakdown });
    return eloBreakdown;
  }

  addReputation(userId: string, points: number, reason = 'Creative contribution'): void {
    const user = this.getUser(userId);
    if (!user) return;

    const oldTier = this.getUserTier(user.rep);
    user.rep += points;
    if (user.career) {
      user.career.totalRepEarned = (user.career.totalRepEarned || 0) + points;
    }
    const newTier = this.getUserTier(user.rep);

    // Check level up / rank promotion
    if (newTier.division > oldTier.division) {
      SoundFx.playChampionshipTrophy();
      this.eventBus.emit('rank-promoted', { user, oldTier, newTier });
      this.eventBus.emit('trigger-firework', { emoji: newTier.icon });
    }

    this.eventBus.emit('reputation-changed', { user, points, reason, newTier });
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
