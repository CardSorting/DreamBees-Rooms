import test from 'node:test';
import assert from 'node:assert/strict';
import { SignerPolicyEngine, PolicyBreachError } from '../../src/lib/signer/policy-engine.ts';

test('SignerPolicyEngine permits withdrawals within caps', () => {
  const engine = new SignerPolicyEngine();
  const intent = {
    withdrawalId: '10000000-0000-4000-8000-000000000001',
    treasury: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    destination: '7cVgVqE2m8M8fG3zY8Q1H2G3J4K5L6M7N8P9Q0R1S2T3',
    amountLamports: 1_000_000_000n, // 1 SOL (under 5 SOL cap)
    feeLamports: 5_000n,
  };

  assert.doesNotThrow(() => engine.validateIntent(intent));
  engine.recordExecution(intent);
});

test('SignerPolicyEngine rejects amounts exceeding per-transaction cap', () => {
  const engine = new SignerPolicyEngine({ maxPerTransactionLamports: 5_000_000_000n });
  const intent = {
    withdrawalId: '10000000-0000-4000-8000-000000000002',
    treasury: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    destination: '7cVgVqE2m8M8fG3zY8Q1H2G3J4K5L6M7N8P9Q0R1S2T3',
    amountLamports: 6_000_000_000n, // 6 SOL > 5 SOL
    feeLamports: 5_000n,
  };

  assert.throws(
    () => engine.validateIntent(intent),
    (err) => err instanceof PolicyBreachError && err.code === 'per_transaction_cap_exceeded'
  );
});

test('SignerPolicyEngine trips circuit breaker upon hourly velocity breach', () => {
  const engine = new SignerPolicyEngine({
    maxPerTransactionLamports: 10_000_000_000n,
    maxHourlyLamports: 15_000_000_000n,
  });

  const baseIntent = {
    withdrawalId: '10000000-0000-4000-8000-000000000003',
    treasury: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    destination: '7cVgVqE2m8M8fG3zY8Q1H2G3J4K5L6M7N8P9Q0R1S2T3',
    amountLamports: 8_000_000_000n,
    feeLamports: 5_000n,
  };

  const now = Date.now();
  // First spend: 8 SOL (ok)
  engine.validateIntent(baseIntent, now);
  engine.recordExecution(baseIntent, now);

  // Second spend: 8 SOL -> total 16 SOL > 15 SOL (fails)
  assert.throws(
    () => engine.validateIntent(baseIntent, now + 1000),
    (err) => err instanceof PolicyBreachError && err.code === 'hourly_velocity_exceeded'
  );

  // Subsequent intent is blocked because circuit breaker was tripped
  assert.equal(engine.isCircuitBreakerTripped(), true);
  assert.throws(
    () => engine.validateIntent({ ...baseIntent, amountLamports: 1_000n }, now + 2000),
    (err) => err instanceof PolicyBreachError && err.code === 'circuit_breaker_tripped'
  );
});

test('SignerPolicyEngine rejects self-transfers and system destinations', () => {
  const engine = new SignerPolicyEngine();
  const treasury = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

  assert.throws(
    () => engine.validateIntent({
      withdrawalId: '10000000-0000-4000-8000-000000000004',
      treasury,
      destination: treasury, // self transfer
      amountLamports: 1_000_000n,
      feeLamports: 5_000n,
    }),
    (err) => err instanceof PolicyBreachError && err.code === 'self_transfer'
  );

  assert.throws(
    () => engine.validateIntent({
      withdrawalId: '10000000-0000-4000-8000-000000000005',
      treasury,
      destination: '11111111111111111111111111111111', // system program
      amountLamports: 1_000_000n,
      feeLamports: 5_000n,
    }),
    (err) => err instanceof PolicyBreachError && err.code === 'forbidden_destination'
  );
});
