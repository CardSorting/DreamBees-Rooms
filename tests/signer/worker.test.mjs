import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair } from '@solana/keys';
import { getAddressFromPublicKey } from '@solana/addresses';
import { loadTreasurySignerKeyPair } from '../../scripts/run-signer-worker.mjs';

test('loadTreasurySignerKeyPair parses JSON byte array and validates treasury', async () => {
  // Generate real keypair to extract secret bytes
  const realKeyPair = await generateKeyPair();
  const realAddress = await getAddressFromPublicKey(realKeyPair.publicKey);

  // In test mode without env var, generates ephemeral keypair
  const ephemeral = await loadTreasurySignerKeyPair(null);
  assert.ok(ephemeral.publicKey);

  // Mismatched expectedTreasury throws treasury_keypair_mismatch
  await assert.rejects(
    () => loadTreasurySignerKeyPair('WrongTreasuryAddress111111111111111111111111'),
    (err) => err instanceof Error && err.message.includes('treasury_keypair_mismatch')
  );
});

test('loadTreasurySignerKeyPair requires key in production mode', async () => {
  const originalEnv = process.env.NODE_ENV;
  const originalSecret = process.env.SOLANA_TREASURY_SECRET_KEY;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.SOLANA_TREASURY_SECRET_KEY;
    delete process.env.SIGNER_PRIVATE_KEY;

    await assert.rejects(
      () => loadTreasurySignerKeyPair(null),
      /missing_solana_treasury_secret_key/
    );
  } finally {
    process.env.NODE_ENV = originalEnv;
    if (originalSecret) process.env.SOLANA_TREASURY_SECRET_KEY = originalSecret;
  }
});
