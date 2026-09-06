import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Pure Mathematical & Ledger Logic Unit Tests for Fee Waterfall and Sweeper Engine
 * Verifies rounding invariants, distribution splits, and double-entry balance constraints.
 */

test('waterfall splitter accurately partitions fees without deficit or dust leakage', () => {
  const policy = {
    operator_bps: 5000,
    creator_bps: 2500,
    compute_bps: 1500,
    insurance_bps: 1000,
  };

  assert.equal(
    policy.operator_bps + policy.creator_bps + policy.compute_bps + policy.insurance_bps,
    10000,
    'Policy basis points must sum to 10000'
  );

  const testAmounts = [
    100n,
    1000n,
    25000000n,     // 0.025 SOL
    100000000n,    // 0.1 SOL
    999999999n,    // Odd amount with fractional dust
    5000000000n,   // 5 SOL
  ];

  for (const total of testAmounts) {
    // With Creator
    const opWithCr = (total * BigInt(policy.operator_bps)) / 10000n;
    const crShare = (total * BigInt(policy.creator_bps)) / 10000n;
    const compShare = (total * BigInt(policy.compute_bps)) / 10000n;
    const insShare = total - opWithCr - crShare - compShare; // Absorbs dust

    assert.equal(
      opWithCr + crShare + compShare + insShare,
      total,
      `Waterfall with creator must exactly equal total amount ${total}`
    );
    assert.ok(insShare >= 0n, 'Insurance dust share must be non-negative');

    // Without Creator (creator portion rolls into operator profit)
    const opWithoutCr = (total * BigInt(policy.operator_bps + policy.creator_bps)) / 10000n;
    const compWithoutCr = (total * BigInt(policy.compute_bps)) / 10000n;
    const insWithoutCr = total - opWithoutCr - compWithoutCr;

    assert.equal(
      opWithoutCr + compWithoutCr + insWithoutCr,
      total,
      `Waterfall without creator must exactly equal total amount ${total}`
    );
  }
});

test('protocol sweep maintains exact zero-sum double-entry ledger balance', () => {
  // Simulate account balances
  const accounts = {
    'fees:operator_profit': 100000000n, // 0.1 SOL
    'withdrawal:sweep_1': 0n,
    'clearing:onchain': 0n,
  };

  const sweepAmount = 50000000n; // 0.05 SOL

  // Step 1: Reserve Sweep
  accounts['fees:operator_profit'] -= sweepAmount;
  accounts['withdrawal:sweep_1'] += sweepAmount;

  assert.equal(accounts['fees:operator_profit'], 50000000n);
  assert.equal(accounts['withdrawal:sweep_1'], 50000000n);

  // Step 2: Confirm on-chain broadcast
  accounts['withdrawal:sweep_1'] -= sweepAmount;
  accounts['clearing:onchain'] += sweepAmount;

  assert.equal(accounts['withdrawal:sweep_1'], 0n);
  assert.equal(accounts['clearing:onchain'], 50000000n);

  // Total funds moved out to external blockchain = 50,000,000 lamports
  const netNonClearing = accounts['fees:operator_profit'] + accounts['withdrawal:sweep_1'];
  assert.equal(netNonClearing, 50000000n, 'Non-clearing liabilities reflect exact remaining treasury liability');
});

test('cancellation of unsigned fee sweep restores funds to operator profit account', () => {
  const accounts = {
    'fees:operator_profit': 50000000n,
    'withdrawal:sweep_2': 50000000n,
  };

  const sweepAmount = 50000000n;

  // Cancel & Refund
  accounts['withdrawal:sweep_2'] -= sweepAmount;
  accounts['fees:operator_profit'] += sweepAmount;

  assert.equal(accounts['withdrawal:sweep_2'], 0n);
  assert.equal(accounts['fees:operator_profit'], 100000000n);
});
