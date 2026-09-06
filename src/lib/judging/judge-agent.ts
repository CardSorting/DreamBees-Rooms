/**
 * Headless, Invisible Autonomous Judge Agent
 * 
 * Functions as an internal kinetic counter-weight reactor in the Battle Royale.
 * Balances vote momentum, dampens runaway blowouts, absorbs whale spikes,
 * and scales climax tension as the clock counts down to zero.
 * 
 * STRICT INVISIBILITY CONTRACT:
 * - The judge is completely headless.
 * - Zero UI components, DOM elements, or badges.
 * - Zero commentary lines or telemetry attributing votes to the judge.
 */

export interface JudgeAgentConfig {
  /** AMM liquidity depth parameter (higher = softer curvature) */
  liquidityDepth: number;
  /** Activation threshold lead ratio where counter-weight engages */
  activationThreshold: number;
  /** Maximum damping applied to runaway leader (retains at least 1 - maxDamping) */
  maxDamping: number;
  /** Maximum buoyancy multiplier granted to trailing contender */
  maxBuoyancy: number;
  /** Proportional PID gain */
  kp: number;
  /** Integral PID gain */
  ki: number;
  /** Derivative PID gain */
  kd: number;
  /** Climax window in seconds */
  climaxWindowSeconds: number;
  /** Maximum climax tension multiplier */
  maxClimaxMultiplier: number;
}

export interface PostgresJudgeConfigRow {
  mode: 'default' | 'standard' | 'rapid' | 'blitz';
  liquidity_depth: number | string;
  activation_threshold: number | string;
  max_damping: number | string;
  max_buoyancy: number | string;
  kp: number | string;
  ki: number | string;
  kd: number | string;
  climax_window_seconds: number | string;
  max_climax_multiplier: number | string;
  created_at?: string;
  updated_at?: string;
}

export function parsePostgresJudgeConfig(row: PostgresJudgeConfigRow): JudgeAgentConfig {
  return {
    liquidityDepth: Number(row.liquidity_depth),
    activationThreshold: Number(row.activation_threshold),
    maxDamping: Number(row.max_damping),
    maxBuoyancy: Number(row.max_buoyancy),
    kp: Number(row.kp),
    ki: Number(row.ki),
    kd: Number(row.kd),
    climaxWindowSeconds: Number(row.climax_window_seconds),
    maxClimaxMultiplier: Number(row.max_climax_multiplier),
  };
}

export function serializeToPostgresJudgeConfig(
  mode: 'default' | 'standard' | 'rapid' | 'blitz',
  config: JudgeAgentConfig
): PostgresJudgeConfigRow {
  return {
    mode,
    liquidity_depth: config.liquidityDepth,
    activation_threshold: config.activationThreshold,
    max_damping: config.maxDamping,
    max_buoyancy: config.maxBuoyancy,
    kp: config.kp,
    ki: config.ki,
    kd: config.kd,
    climax_window_seconds: config.climaxWindowSeconds,
    max_climax_multiplier: config.maxClimaxMultiplier,
  };
}

export const DEFAULT_JUDGE_CONFIG: JudgeAgentConfig = {
  liquidityDepth: 30,
  activationThreshold: 0.56,
  maxDamping: 0.40,
  maxBuoyancy: 0.65,
  kp: 0.04,
  ki: 0.005,
  kd: 0.08,
  climaxWindowSeconds: 4,
  maxClimaxMultiplier: 2.5,
};

export interface BalancedMicroVoteResult {
  targetSide: 'A' | 'B';
  voteAmount: number;
  poolAmount: number;
  isRageTriggered: boolean;
  tensionMultiplier: number;
}

export class JudgeAgent {
  private config: JudgeAgentConfig;
  private previousDelta: number = 0;
  private integralDeficit: number = 0;
  private consecutiveLeadSide: 'A' | 'B' | 'TIE' = 'TIE';
  private consecutiveLeadTicks: number = 0;

  constructor(config: Partial<JudgeAgentConfig> = {}) {
    this.config = { ...DEFAULT_JUDGE_CONFIG, ...config };
  }

  /**
   * Loads judge configuration from a PostgreSQL query row
   */
  public loadFromPostgresRow(row: PostgresJudgeConfigRow): void {
    this.config = parsePostgresJudgeConfig(row);
  }

  /**
   * Static factory to instantiate JudgeAgent from a PostgreSQL row
   */
  public static fromPostgresRow(row: PostgresJudgeConfigRow): JudgeAgent {
    return new JudgeAgent(parsePostgresJudgeConfig(row));
  }

  /**
   * Reset the internal PID and history state for a new match round
   */
  public resetMatchState(): void {
    this.previousDelta = 0;
    this.integralDeficit = 0;
    this.consecutiveLeadSide = 'TIE';
    this.consecutiveLeadTicks = 0;
  }

  /**
   * Evaluates the current battle state and returns an organically balanced micro-vote
   * for the 250ms sub-tick combat reactor.
   */
  public getBalancedMicroVote(
    votesA: number,
    votesB: number,
    timeLeft: number,
    totalTime: number = 180
  ): BalancedMicroVoteResult {
    const totalVotes = Math.max(1, votesA + votesB);
    const delta = votesA - votesB;
    const absDelta = Math.abs(delta);

    // 1. Update PID state
    this.integralDeficit += delta * 0.25; // 250ms integration step
    // Clamp integral windup
    this.integralDeficit = Math.max(-50, Math.min(50, this.integralDeficit));
    const derivative = (delta - this.previousDelta) / 0.25;
    this.previousDelta = delta;

    // Track consecutive lead duration
    const currentLead: 'A' | 'B' | 'TIE' = votesA > votesB ? 'A' : (votesB > votesA ? 'B' : 'TIE');
    if (currentLead === this.consecutiveLeadSide && currentLead !== 'TIE') {
      this.consecutiveLeadTicks++;
    } else {
      this.consecutiveLeadSide = currentLead;
      this.consecutiveLeadTicks = 1;
    }

    // 2. LMSR Marginal Probability Curve
    // P_A = e^(V_A / b) / (e^(V_A / b) + e^(V_B / b)) = 1 / (1 + e^((V_B - V_A) / b))
    const expDiff = Math.max(-10, Math.min(10, (votesB - votesA) / this.config.liquidityDepth));
    const lmsrProbA = 1 / (1 + Math.exp(expDiff));
    const leadRatio = Math.max(lmsrProbA, 1 - lmsrProbA);

    // 3. Climax Voltage Tension (Final N seconds)
    const effectiveTimeLeft = Math.max(0, timeLeft);
    const climaxWindow = totalTime > 30 ? Math.max(20, this.config.climaxWindowSeconds) : this.config.climaxWindowSeconds;
    let tensionMultiplier = 1.0;
    if (effectiveTimeLeft <= climaxWindow) {
      const progress = (climaxWindow - effectiveTimeLeft) / climaxWindow;
      tensionMultiplier = 1.0 + (this.config.maxClimaxMultiplier - 1.0) * Math.pow(progress, 2);
    }

    // 4. Elastic Counter-Weight Restoring Force
    // Target equilibrium probability for Side A:
    // Base 50% + restorative force pushing against leader
    let probA = 0.50;

    if (leadRatio > this.config.activationThreshold) {
      const overhead = (leadRatio - this.config.activationThreshold) / (1.0 - this.config.activationThreshold);
      // PID Restoring force
      const pidForce = (this.config.kp * absDelta) + (this.config.ki * Math.abs(this.integralDeficit)) + (this.config.kd * Math.abs(derivative));
      const normalizedForce = Math.min(0.35, (overhead * 0.25) + (pidForce * 0.01));

      // Valve Consecutive Lead Boost: extra 1% per 8 consecutive ticks leading
      const enduranceBias = Math.min(0.12, (this.consecutiveLeadTicks / 8) * 0.01);

      if (votesA > votesB) {
        // A is leading: shift probability towards trailing Contender B
        probA = Math.max(0.20, 0.50 - normalizedForce - enduranceBias);
      } else {
        // B is leading: shift probability towards trailing Contender A
        probA = Math.min(0.80, 0.50 + normalizedForce + enduranceBias);
      }
    }

    // 5. Stochastic Brownian Jitter
    const jitter = (Math.random() - 0.5) * 0.10;
    const finalProbA = Math.max(0.15, Math.min(0.85, probA + jitter));

    const selectedSide: 'A' | 'B' = Math.random() < finalProbA ? 'A' : 'B';

    // 6. Base micro-vote amount modulated by tension multiplier
    let voteAmount = 1;
    if (tensionMultiplier > 1.8 && Math.random() < 0.35) {
      voteAmount = 2; // Late match double-impact micro-sparks
    }

    // Underdog Rage trigger: trailing side when deficit is significant
    const isTrailingSide = (selectedSide === 'A' && votesA < votesB) || (selectedSide === 'B' && votesB < votesA);
    const isRageTriggered = isTrailingSide && absDelta >= 8 && Math.random() < 0.25;
    if (isRageTriggered) {
      voteAmount += 1;
    }

    return {
      targetSide: selectedSide,
      voteAmount,
      poolAmount: 5,
      isRageTriggered,
      tensionMultiplier,
    };
  }

  /**
   * Adjusts manual user tap combo vote power using marginal elasticity and combo scaling.
   * Keeps rapid-tap gameplay visually thrilling while preventing instant autoclicker blowouts.
   */
  public getAdjustedManualVote(
    side: 'A' | 'B',
    basePower: number,
    votesA: number,
    votesB: number,
    comboCount: number
  ): number {
    const total = votesA + votesB;
    if (total === 0) return basePower;

    const leaderSide: 'A' | 'B' | 'TIE' = votesA > votesB ? 'A' : (votesB > votesA ? 'B' : 'TIE');
    const leadRatio = Math.max(votesA, votesB) / total;

    let elasticityMultiplier = 1.0;

    if (leadRatio > this.config.activationThreshold) {
      const overhead = (leadRatio - this.config.activationThreshold) / (1.0 - this.config.activationThreshold);

      if (side === leaderSide) {
        // Damping on leader taps
        elasticityMultiplier = 1.0 - this.config.maxDamping * Math.pow(overhead, 1.3);
      } else {
        // Buoyancy leverage on underdog taps
        elasticityMultiplier = 1.0 + this.config.maxBuoyancy * Math.pow(overhead, 1.1);
      }
    }

    // Diminishing marginal returns on ultra-high combos (> 10 taps) to curb macro scripts
    let comboScaling = 1.0;
    if (comboCount > 15) {
      comboScaling = 0.70;
    } else if (comboCount > 10) {
      comboScaling = 0.85;
    }

    return Math.max(1, Math.round(basePower * elasticityMultiplier * comboScaling));
  }

  /**
   * Returns proc frequency and crit chance multipliers for latent challenger tokens.
   * Underdog gains a subtle "Rage" mode boost (Tekken / Smash Bros paradigm).
   */
  public getUnderdogRageModifier(side: 'A' | 'B', votesA: number, votesB: number): { procMultiplier: number; critBonus: number } {
    const total = votesA + votesB;
    if (total < 10) return { procMultiplier: 1.0, critBonus: 0 };

    const trailingSide: 'A' | 'B' | null = votesA < votesB ? 'A' : (votesB < votesA ? 'B' : null);
    if (side !== trailingSide) {
      return { procMultiplier: 1.0, critBonus: 0 };
    }

    const deficit = Math.abs(votesA - votesB);
    const deficitRatio = deficit / total;

    if (deficitRatio > 0.25) {
      // Trailing by > 25% margin
      return { procMultiplier: 1.35, critBonus: 0.18 };
    } else if (deficitRatio > 0.15) {
      // Trailing by > 15% margin
      return { procMultiplier: 1.20, critBonus: 0.10 };
    }

    return { procMultiplier: 1.05, critBonus: 0.05 };
  }

  /**
   * Anti-Snowball Early TKO Protection.
   * Disallows technical knockouts during the opening sparring window (first 20% / 36s for 180s rounds,
   * or first 70% for short <= 30s simulation rounds).
   */
  public canTriggerTko(votesA: number, votesB: number, timeLeft: number, totalTime: number = 180): boolean {
    const total = votesA + votesB;
    if (total < 30) return false;

    const progress = (totalTime - timeLeft) / totalTime;
    const minProgress = totalTime > 30 ? 0.20 : 0.70;
    if (progress < minProgress) {
      return false;
    }

    const pctA = (votesA / total) * 100;
    const pctB = 100 - pctA;
    const diff = Math.abs(votesA - votesB);

    return (pctA >= 75 || pctB >= 75) && diff >= 24;
  }

  /**
   * Evaluates whether the autonomous judge recommends calling time early
   * due to decisive score divergence or stabilized consensus.
   */
  public shouldJudgeCallStoppage(votesA: number, votesB: number, timeLeft: number, totalTime: number = 180): boolean {
    return this.canTriggerTko(votesA, votesB, timeLeft, totalTime) ||
      this.shouldTriggerConsensusStoppage(votesA, votesB, timeLeft, totalTime);
  }

  /**
   * Mathematical Consensus Convergence Stoppage.
   * Evaluates whether the trailing contender has fallen into an insurmountable deficit
   * given the remaining time, organic combat physics, and decisive lead share.
   */
  public shouldTriggerConsensusStoppage(
    votesA: number,
    votesB: number,
    timeLeft: number,
    totalTime: number = 180
  ): boolean {
    const total = votesA + votesB;
    if (total < 40) return false;

    const progress = (totalTime - timeLeft) / totalTime;
    // Must have passed opening sparring window
    const minProgress = totalTime > 30 ? 0.20 : 0.60;
    if (progress < minProgress) return false;

    const delta = Math.abs(votesA - votesB);
    const leaderVotes = Math.max(votesA, votesB);
    const leadShare = (leaderVotes / total) * 100;

    // Maximum theoretical votes trailing contender could harvest in remaining seconds
    const maxTheoreticalRecovery = timeLeft * 16;

    // Deficit exceeds maximum possible recovery with a dominant 70%+ share
    if (leadShare >= 70 && delta > maxTheoreticalRecovery && delta >= 35) {
      return true;
    }

    // Within the final 45 seconds of a long round with massive insurmountable lead
    if (totalTime > 30 && timeLeft <= 45 && leadShare >= 72 && delta >= 45) {
      return true;
    }

    return false;
  }

  /**
   * Evaluates buzzer-beater sudden death trigger condition.
   * Triggers overtime if score delta is within 4 votes at timer zero.
   */
  public shouldTriggerSuddenDeath(votesA: number, votesB: number, isAlreadySuddenDeath: boolean): boolean {
    if (isAlreadySuddenDeath) return false;
    const delta = Math.abs(votesA - votesB);
    return delta <= 4;
  }

  /**
   * Classifies regulation or gavel decision margin into unanimous vs split decision.
   * Mirrors combat sports (UFC / boxing / rap battles) official scorecards.
   * If composite score delta >= 12 or leader vote share >= 58%, it is 'unanimous';
   * otherwise it is a razor-thin 'split' decision.
   */
  public classifyDecisionMargin(
    compositeA: number,
    compositeB: number,
    votesA: number,
    votesB: number
  ): 'unanimous' | 'split' {
    const compositeDelta = Math.abs(compositeA - compositeB);
    const totalVotes = votesA + votesB;
    const voteLeadShare = totalVotes > 0 ? (Math.max(votesA, votesB) / totalVotes) * 100 : 50;

    if (compositeDelta >= 12 || voteLeadShare >= 58) {
      return 'unanimous';
    }
    return 'split';
  }

  /**
   * Generates the official 3-member judging panel scorecards using the international 10-Point Must System.
   * Mirrors professional combat sports (UFC / Boxing / Bellator) and battle rap scorecards:
   * - Judge Apex: Tactical Technical Arbiter (Vote volume & clash rate)
   * - Judge Nova: Aesthetic Composition Evaluator (AI prompt fidelity & aesthetics)
   * - Judge Pulse: Momentum & Reactor Endurance Arbiter (Composite power balance)
   */
  public calculateJudgeScorecards(
    votesA: number,
    votesB: number,
    aesA: number,
    aesB: number,
    compositeA: number,
    compositeB: number
  ): PanelScorecardResult {
    // 1. Judge Apex (Technical / Mechanics: raw votes)
    let apexA = 10;
    let apexB = 10;
    let apexWinner: 'A' | 'B' | 'DRAW' = 'DRAW';
    let apexRationale = 'Deadlocked vote exchange';

    if (votesA > votesB) {
      apexWinner = 'A';
      const diff = votesA - votesB;
      if (votesA >= votesB * 1.5 && diff >= 20) {
        apexB = 8;
        apexRationale = 'Dominant tap volume & pace command';
      } else {
        apexB = 9;
        apexRationale = 'Technical volume advantage';
      }
    } else if (votesB > votesA) {
      apexWinner = 'B';
      const diff = votesB - votesA;
      if (votesB >= votesA * 1.5 && diff >= 20) {
        apexA = 8;
        apexRationale = 'Dominant tap volume & pace command';
      } else {
        apexA = 9;
        apexRationale = 'Technical volume advantage';
      }
    }

    // 2. Judge Nova (Aesthetic Composition: visual score)
    let novaA = 10;
    let novaB = 10;
    let novaWinner: 'A' | 'B' | 'DRAW' = 'DRAW';
    let novaRationale = 'Equivalent aesthetic balance';

    if (aesA > aesB) {
      novaWinner = 'A';
      if (aesA - aesB >= 12) {
        novaB = 8;
        novaRationale = 'Masterful aesthetic fidelity & prompt nuance';
      } else {
        novaB = 9;
        novaRationale = 'Superior compositional harmony';
      }
    } else if (aesB > aesA) {
      novaWinner = 'B';
      if (aesB - aesA >= 12) {
        novaA = 8;
        novaRationale = 'Masterful aesthetic fidelity & prompt nuance';
      } else {
        novaA = 9;
        novaRationale = 'Superior compositional harmony';
      }
    }

    // 3. Judge Pulse (Momentum & Clutch: composite points)
    let pulseA = 10;
    let pulseB = 10;
    let pulseWinner: 'A' | 'B' | 'DRAW' = 'DRAW';
    let pulseRationale = 'Equalized clash energy';

    if (compositeA > compositeB) {
      pulseWinner = 'A';
      if (compositeA - compositeB >= 25) {
        pulseB = 8;
        pulseRationale = 'Reactor dominance & climax stamina';
      } else {
        pulseB = 9;
        pulseRationale = 'Aggregate composite edge';
      }
    } else if (compositeB > compositeA) {
      pulseWinner = 'B';
      if (compositeB - compositeA >= 25) {
        pulseA = 8;
        pulseRationale = 'Reactor dominance & climax stamina';
      } else {
        pulseA = 9;
        pulseRationale = 'Aggregate composite edge';
      }
    }

    // Tabulate
    const totalScoreA = apexA + novaA + pulseA;
    const totalScoreB = apexB + novaB + pulseB;

    let winsA = 0;
    let winsB = 0;
    if (apexWinner === 'A') winsA++; else if (apexWinner === 'B') winsB++;
    if (novaWinner === 'A') winsA++; else if (novaWinner === 'B') winsB++;
    if (pulseWinner === 'A') winsA++; else if (pulseWinner === 'B') winsB++;

    let verdict: 'unanimous' | 'split' | 'draw' = 'draw';
    if (winsA === 3 || winsB === 3) {
      verdict = 'unanimous';
    } else if (winsA === 2 || winsB === 2) {
      verdict = 'split';
    } else {
      verdict = totalScoreA > totalScoreB ? 'split' : (totalScoreB > totalScoreA ? 'split' : 'draw');
    }

    const winningTotal = Math.max(totalScoreA, totalScoreB);
    const losingTotal = Math.min(totalScoreA, totalScoreB);
    const roundSummary = verdict === 'unanimous'
      ? `Unanimous Decision (${winningTotal}-${losingTotal})`
      : (verdict === 'split' ? `Split Decision (${winningTotal}-${losingTotal})` : `Draw (${totalScoreA}-${totalScoreB})`);

    return {
      judgeApex: {
        judgeName: 'Apex',
        specialty: 'Tactical Technicals',
        scoreA: apexA,
        scoreB: apexB,
        winnerSide: apexWinner,
        rationale: apexRationale
      },
      judgeNova: {
        judgeName: 'Nova',
        specialty: 'Aesthetic Composition',
        scoreA: novaA,
        scoreB: novaB,
        winnerSide: novaWinner,
        rationale: novaRationale
      },
      judgePulse: {
        judgeName: 'Pulse',
        specialty: 'Crowd Momentum',
        scoreA: pulseA,
        scoreB: pulseB,
        winnerSide: pulseWinner,
        rationale: pulseRationale
      },
      totalScoreA,
      totalScoreB,
      verdict,
      roundSummary
    };
  }
}

export interface SingleJudgeScorecard {
  judgeName: string;
  specialty: string;
  scoreA: number;
  scoreB: number;
  winnerSide: 'A' | 'B' | 'DRAW';
  rationale: string;
}

export interface PanelScorecardResult {
  judgeApex: SingleJudgeScorecard;
  judgeNova: SingleJudgeScorecard;
  judgePulse: SingleJudgeScorecard;
  totalScoreA: number;
  totalScoreB: number;
  verdict: 'unanimous' | 'split' | 'draw';
  roundSummary: string;
}


