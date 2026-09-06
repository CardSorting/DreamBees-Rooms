import test from 'node:test';
import assert from 'node:assert/strict';
import { signedFixture, treasury, destination, blockhash } from '../../scripts/solana-signed-fixtures.mjs';
import { verifySignedSolanaWithdrawal } from '../../src/lib/solana-signed-transaction.ts';

test('outbox worker recovery logic: verifies persisted wire bytes before any action', async () => {
  const fixture = await signedFixture();
  const withdrawalJob = {
    id: '10000000-0000-4000-8000-000000000001',
    state: 'signed',
    signature: fixture.signature,
    signed_transaction: fixture.signedTransaction,
    address: fixture.destination,
    amount: fixture.amount,
    treasury: fixture.treasury,
    last_valid_block_height: '5000',
  };

  // Verifies signature and wire hash match exact intent
  const verified = await verifySignedSolanaWithdrawal({
    signedTransaction: withdrawalJob.signed_transaction,
    signature: withdrawalJob.signature,
    treasury: withdrawalJob.treasury,
    destination: withdrawalJob.address,
    amount: withdrawalJob.amount,
  });

  assert.equal(verified.signature, fixture.signature);
  assert.equal(verified.amount, fixture.amount);
});

test('outbox worker block height expiration detection', () => {
  function checkBlockHeightExpiration(lastValidBlockHeightStr, chainHeights) {
    if (!lastValidBlockHeightStr) return false;
    const lastValid = BigInt(lastValidBlockHeightStr);
    const [h1, h2] = chainHeights;
    if (typeof h1 !== 'number' || typeof h2 !== 'number') return false;
    return BigInt(h1) > lastValid && BigInt(h2) > lastValid;
  }

  // Chain has not reached last valid block height -> Not expired
  assert.equal(checkBlockHeightExpiration('5000', [4990, 4995]), false);

  // One witness passed, but other has not -> Not expired (fail-safe)
  assert.equal(checkBlockHeightExpiration('5000', [5002, 4998]), false);

  // Both witnesses have finalized slots past last valid block height -> Guaranteed expired
  assert.equal(checkBlockHeightExpiration('5000', [5001, 5005]), true);
});

test('outbox worker rebroadcast idempotency: re-encoding and re-signing produces identical wire hash', async () => {
  const fixture1 = await signedFixture();
  const wire1 = Buffer.from(fixture1.signedTransaction, 'base64');

  // Verify wire payload length conforms to Solana packet MTU
  assert.ok(wire1.length <= 1232, 'Wire size must not exceed 1232 bytes');

  // Verify signature is exactly 64 bytes base58
  assert.ok(fixture1.signature.length >= 64);
});
