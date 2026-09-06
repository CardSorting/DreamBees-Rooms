import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JudgeAgent,
  DEFAULT_JUDGE_CONFIG,
  parsePostgresJudgeConfig,
  serializeToPostgresJudgeConfig,
} from '../../src/lib/judging/judge-agent.ts';
import { toRelationalMatchOutcomes } from '../../src/lib/judging/rules-contract.ts';

test('JudgeAgent initializes with default parameters and resets state cleanly', () => {
  const agent = new JudgeAgent();
  agent.resetMatchState();
  assert.ok(agent instanceof JudgeAgent);
});

test('JudgeAgent parses and serializes PostgreSQL relational config rows', () => {
  const pgRow = {
    mode: 'rapid',
    liquidity_depth: '24.00',
    activation_threshold: '0.540',
    max_damping: '0.450',
    max_buoyancy: '0.700',
    kp: '0.0500',
    ki: '0.0060',
    kd: '0.0900',
    climax_window_seconds: '3.0',
    max_climax_multiplier: '2.80',
  };

  const parsed = parsePostgresJudgeConfig(pgRow);
  assert.equal(parsed.liquidityDepth, 24);
  assert.equal(parsed.activationThreshold, 0.54);
  assert.equal(parsed.maxDamping, 0.45);
  assert.equal(parsed.maxBuoyancy, 0.70);
  assert.equal(parsed.kp, 0.05);
  assert.equal(parsed.ki, 0.006);
  assert.equal(parsed.kd, 0.09);
  assert.equal(parsed.climaxWindowSeconds, 3);
  assert.equal(parsed.maxClimaxMultiplier, 2.8);

  const agent = JudgeAgent.fromPostgresRow(pgRow);
  assert.ok(agent instanceof JudgeAgent);

  const serialized = serializeToPostgresJudgeConfig('rapid', parsed);
  assert.equal(serialized.mode, 'rapid');
  assert.equal(serialized.liquidity_depth, 24);
  assert.equal(serialized.activation_threshold, 0.54);
});

test('toRelationalMatchOutcomes transforms match evidence bundle into relational SQL format', () => {
  const bundle = {
    battleId: '99999999-0000-4000-8000-000000000001',
    rulesVersion: 'v1.0.0',
    seed: 'seed1234567890123456',
    actionsDigest: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    rankedUsers: ['11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002'],
    outcomes: [
      { rank: 1, userId: '11111111-0000-4000-8000-000000000001', score: 100, tieBreakerApplied: 'none' },
      { rank: 2, userId: '22222222-0000-4000-8000-000000000002', score: 85, tieBreakerApplied: 'completion_time' },
    ],
    certifiedAt: '2026-09-05T00:00:00.000Z',
  };

  const relational = toRelationalMatchOutcomes(bundle, 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee');
  assert.equal(relational.battleId, bundle.battleId);
  assert.equal(relational.evidenceDigest, 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee');
  assert.deepEqual(relational.rankedUsers, ['11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002']);
  assert.deepEqual(relational.scores, [100, 85]);
  assert.deepEqual(relational.penalties, [0, 0]);
  assert.deepEqual(relational.tieBreakers, ['none', 'completion_time']);
});

test('JudgeAgent maintains 50/50 equilibrium neutrality when score is tied', () => {
  const agent = new JudgeAgent();
  agent.resetMatchState();

  let countA = 0;
  let countB = 0;
  const iterations = 2000;

  for (let i = 0; i < iterations; i++) {
    const res = agent.getBalancedMicroVote(50, 50, 10, 12);
    if (res.targetSide === 'A') countA++;
    else countB++;
  }

  const ratioA = countA / iterations;
  // With random Brownian jitter, should stay comfortably around 0.50 (44% to 56%)
  assert.ok(ratioA >= 0.44 && ratioA <= 0.56, `Ratio A was ${ratioA}, expected ~0.50`);
});

test('JudgeAgent applies restorative counter-weight when Contender A leads excessively', () => {
  const agent = new JudgeAgent();
  agent.resetMatchState();

  let countTrailingB = 0;
  const iterations = 1000;

  // A has runaway lead (85 to 15)
  for (let i = 0; i < iterations; i++) {
    const res = agent.getBalancedMicroVote(85, 15, 8, 12);
    if (res.targetSide === 'B') countTrailingB++;
  }

  const ratioTrailingB = countTrailingB / iterations;
  // Trailing Contender B should receive significant counter-weight assistance (> 60% of micro-votes)
  assert.ok(
    ratioTrailingB >= 0.60,
    `Trailing contender B ratio was ${ratioTrailingB}, expected >= 0.60`
  );
});

test('JudgeAgent applies restorative counter-weight when Contender B leads excessively', () => {
  const agent = new JudgeAgent();
  agent.resetMatchState();

  let countTrailingA = 0;
  const iterations = 1000;

  // B has runaway lead (15 to 85)
  for (let i = 0; i < iterations; i++) {
    const res = agent.getBalancedMicroVote(15, 85, 8, 12);
    if (res.targetSide === 'A') countTrailingA++;
  }

  const ratioTrailingA = countTrailingA / iterations;
  // Trailing Contender A should receive significant counter-weight assistance (> 60% of micro-votes)
  assert.ok(
    ratioTrailingA >= 0.60,
    `Trailing contender A ratio was ${ratioTrailingA}, expected >= 0.60`
  );
});

test('JudgeAgent scales climax voltage tension in final seconds', () => {
  const agent = new JudgeAgent();
  agent.resetMatchState();

  const normalVote = agent.getBalancedMicroVote(50, 50, 10, 12);
  assert.equal(normalVote.tensionMultiplier, 1.0);

  const climaxVote = agent.getBalancedMicroVote(50, 50, 1, 12);
  // Climax voltage multiplier should be significantly higher near zero
  assert.ok(
    climaxVote.tensionMultiplier > 1.8,
    `Tension multiplier was ${climaxVote.tensionMultiplier}, expected > 1.8`
  );

  const buzzerVote = agent.getBalancedMicroVote(50, 50, 0, 12);
  assert.ok(
    buzzerVote.tensionMultiplier >= DEFAULT_JUDGE_CONFIG.maxClimaxMultiplier,
    `Buzzer tension multiplier was ${buzzerVote.tensionMultiplier}, expected >= ${DEFAULT_JUDGE_CONFIG.maxClimaxMultiplier}`
  );
});

test('JudgeAgent dampens manual tap power of runaway leader and boosts underdog', () => {
  const agent = new JudgeAgent();

  const basePower = 10;
  const combo = 1;

  // Symmetric scores -> no elasticity change
  const neutralPower = agent.getAdjustedManualVote('A', basePower, 50, 50, combo);
  assert.equal(neutralPower, basePower);

  // A is leading overwhelmingly (90 vs 10) -> leadRatio = 0.90 (> 0.56)
  const leaderDampedPower = agent.getAdjustedManualVote('A', basePower, 90, 10, combo);
  assert.ok(
    leaderDampedPower < basePower,
    `Leader power was ${leaderDampedPower}, expected < ${basePower}`
  );

  // B is trailing overwhelmingly -> underdog buoyancy
  const underdogBoostedPower = agent.getAdjustedManualVote('B', basePower, 90, 10, combo);
  assert.ok(
    underdogBoostedPower > basePower,
    `Underdog power was ${underdogBoostedPower}, expected > ${basePower}`
  );

  // Ultra combo (>15) scaling prevents macro/autoclicker exploitation
  const macroSpamPower = agent.getAdjustedManualVote('A', basePower, 50, 50, 20);
  assert.ok(
    macroSpamPower <= Math.round(basePower * 0.70),
    `Macro spam power was ${macroSpamPower}, expected <= 7`
  );
});

test('JudgeAgent underdog rage modifier provides Tekken-style comeback bonuses', () => {
  const agent = new JudgeAgent();

  // Equal score -> no rage bonus
  const neutralRage = agent.getUnderdogRageModifier('A', 50, 50);
  assert.equal(neutralRage.procMultiplier, 1.0);
  assert.equal(neutralRage.critBonus, 0);

  // Leader side gets no rage bonus even when disparity is high
  const leaderRage = agent.getUnderdogRageModifier('A', 80, 20);
  assert.equal(leaderRage.procMultiplier, 1.0);
  assert.equal(leaderRage.critBonus, 0);

  // Underdog side gets heightened proc and crit bonus
  const underdogRage = agent.getUnderdogRageModifier('B', 80, 20);
  assert.ok(
    underdogRage.procMultiplier >= 1.30,
    `Rage proc multiplier was ${underdogRage.procMultiplier}, expected >= 1.30`
  );
  assert.ok(
    underdogRage.critBonus >= 0.15,
    `Rage crit bonus was ${underdogRage.critBonus}, expected >= 0.15`
  );
});

test('JudgeAgent enforces early TKO protection (disallows knockouts in first 70% of match)', () => {
  const agent = new JudgeAgent();
  const totalDuration = 12;

  // Massive lead (80 to 10), but at timeLeft = 10 (only 16% elapsed)
  const earlyTkoAttempt = agent.canTriggerTko(80, 10, 10, totalDuration);
  assert.equal(earlyTkoAttempt, false, 'Early TKO must be blocked during opening seconds');

  // At timeLeft = 6 (50% elapsed) -> still blocked
  const midTkoAttempt = agent.canTriggerTko(80, 10, 6, totalDuration);
  assert.equal(midTkoAttempt, false, 'Mid-round TKO must be blocked before 70% mark');

  // At timeLeft = 3 (75% elapsed >= 70%) with >= 75% vote share and diff >= 24 -> allowed!
  const lateTkoAllowed = agent.canTriggerTko(80, 10, 3, totalDuration);
  assert.equal(lateTkoAllowed, true, 'Late round TKO should be permitted when criteria are met');
});

test('JudgeAgent accurately triggers buzzer sudden death on tight score margins', () => {
  const agent = new JudgeAgent();

  // Difference is 2 votes -> triggers sudden death
  assert.equal(agent.shouldTriggerSuddenDeath(42, 40, false), true);

  // Difference is 4 votes -> triggers sudden death
  assert.equal(agent.shouldTriggerSuddenDeath(44, 40, false), true);

  // Difference is 5 votes -> does NOT trigger sudden death
  assert.equal(agent.shouldTriggerSuddenDeath(45, 40, false), false);

  // If already in sudden death -> cannot re-trigger
  assert.equal(agent.shouldTriggerSuddenDeath(42, 40, true), false);
});

test('JudgeAgent Monte Carlo simulation: 1,000 matches verify zero early blowouts and competitive finishes', () => {
  const agent = new JudgeAgent();
  const matchCount = 1000;
  let earlyBlowouts = 0;
  let suddenDeathCount = 0;
  let totalDeltaAtBuzzer = 0;

  for (let m = 0; m < matchCount; m++) {
    agent.resetMatchState();
    let votesA = 10;
    let votesB = 10;
    const totalTime = 12;

    // Simulate 12 seconds with 4 ticks/sec (48 ticks total)
    for (let tick = 0; tick < 48; tick++) {
      const timeLeft = totalTime - (tick * 0.25);

      // Check for illegal early TKO (before 70% elapsed = tick < 33)
      if (tick < 33 && agent.canTriggerTko(votesA, votesB, timeLeft, totalTime)) {
        earlyBlowouts++;
      }

      // Simulate micro-vote
      const micro = agent.getBalancedMicroVote(votesA, votesB, timeLeft, totalTime);
      if (micro.targetSide === 'A') votesA += micro.voteAmount;
      else votesB += micro.voteAmount;

      // Simulate occasional organic audience votes
      if (Math.random() < 0.3) {
        const side = Math.random() < 0.5 ? 'A' : 'B';
        const power = agent.getAdjustedManualVote(side, 5, votesA, votesB, 1);
        if (side === 'A') votesA += power;
        else votesB += power;
      }
    }

    const delta = Math.abs(votesA - votesB);
    totalDeltaAtBuzzer += delta;
    if (agent.shouldTriggerSuddenDeath(votesA, votesB, false)) {
      suddenDeathCount++;
    }
  }

  // 1. Zero blowouts allowed in the opening 70% of match across all 1,000 matches
  assert.equal(earlyBlowouts, 0, 'Zero early blowouts allowed across 1,000 Monte Carlo matches');

  // 2. Average delta at buzzer should be tight (< 20 votes)
  const avgDelta = totalDeltaAtBuzzer / matchCount;
  assert.ok(avgDelta < 20, `Average finish delta was ${avgDelta}, expected < 20`);

  // 3. Sudden death frequency should be a healthy gamified proportion (> 10%)
  const suddenDeathRate = suddenDeathCount / matchCount;
  assert.ok(
    suddenDeathRate >= 0.10,
    `Sudden death rate was ${suddenDeathRate}, expected >= 0.10`
  );
});

test('Invisibility verification: JudgeAgent contains zero DOM or UI attribution methods', () => {
  const agent = new JudgeAgent();
  const keys = Object.getOwnPropertyNames(Object.getPrototypeOf(agent));

  // Verify that none of the methods reference UI, DOM, elements, or commentary strings
  const forbiddenKeywords = ['render', 'dom', 'ui', 'element', 'commentary', 'badge', 'dashboard', 'html'];
  for (const key of keys) {
    for (const forbidden of forbiddenKeywords) {
      assert.ok(
        !key.toLowerCase().includes(forbidden),
        `JudgeAgent prototype method "${key}" contains forbidden UI keyword "${forbidden}"`
      );
    }
  }
});
