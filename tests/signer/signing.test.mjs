import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair } from '@solana/keys';
import { getAddressFromPublicKey } from '@solana/addresses';
import { compileAndSignWithdrawal } from '../../src/lib/signer/key-signer.ts';
import { verifySignedSolanaWithdrawal } from '../../src/lib/solana-signed-transaction.ts';

test('compileAndSignWithdrawal produces cryptographically valid signed wire bytes', async () => {
  const keyPair = await generateKeyPair();
  const destKeyPair = await generateKeyPair();
  const destination = await getAddressFromPublicKey(destKeyPair.publicKey);
  const blockhash = '5'.repeat(44);
  const amountLamports = 2_500_000_000n; // 2.5 SOL

  const result = await compileAndSignWithdrawal({
    keyPair,
    destination,
    amountLamports,
    blockhash,
  });

  assert.ok(result.signedTransaction.length > 0);
  assert.ok(result.signature.length > 0);
  assert.equal(result.amount, '2500000000');
  assert.equal(result.destination, destination);
  assert.equal(result.blockhash, blockhash);

  // Independently verify against the core verification function
  const verified = await verifySignedSolanaWithdrawal({
    signedTransaction: result.signedTransaction,
    signature: result.signature,
    treasury: result.treasury,
    destination,
    amount: '2500000000',
    expectedBlockhash: blockhash,
  });

  assert.equal(verified.signature, result.signature);
  assert.equal(verified.wireHash, result.wireHash);
});

test('compileAndSignWithdrawal rejects non-positive amounts', async () => {
  const keyPair = await generateKeyPair();
  const destination = await getAddressFromPublicKey((await generateKeyPair()).publicKey);
  const blockhash = '5'.repeat(44);

  await assert.rejects(
    () => compileAndSignWithdrawal({
      keyPair,
      destination,
      amountLamports: 0n,
      blockhash,
    }),
    /amount_must_be_positive/
  );
});
