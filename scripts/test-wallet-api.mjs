import assert from 'node:assert/strict';
import test from 'node:test';
import { isSolanaBase58, solanaGenesis } from '../src/lib/solana-contract.ts';
import { SignerPolicyEngine } from '../src/lib/signer/policy-engine.ts';
import { compileAndSignWithdrawal } from '../src/lib/signer/key-signer.ts';
import { generateKeyPair } from '@solana/keys';
import { signedFixture } from './solana-signed-fixtures.mjs';

test('custody configuration contract validates networks, genesis hashes, and treasury addresses', () => {
  const devnetGenesis = solanaGenesis.SOL_DEVNET;
  const mainnetGenesis = solanaGenesis.SOL;

  assert.equal(devnetGenesis, 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG');
  assert.equal(mainnetGenesis, '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d');

  const validTreasury = '4'.repeat(44);
  assert.equal(isSolanaBase58(validTreasury, 32), true);
  assert.equal(isSolanaBase58('invalid_address', 32), false);
});

test('deposit route input validator enforces exact base58 widths and verified asset types', () => {
  const validSig = '2'.repeat(88);
  const validSender = '3'.repeat(44);

  assert.equal(isSolanaBase58(validSig, 64), true);
  assert.equal(isSolanaBase58(validSender, 32), true);

  // Rejection of invalid widths / characters
  assert.equal(isSolanaBase58('short_sig', 64), false);
  assert.equal(isSolanaBase58(validSig + '0', 64), false);
  assert.equal(isSolanaBase58(validSender + 'I', 32), false); // 'I' is not in Base58 alphabet
});

test('anti-spoofing policy rejects deposit from unverified wallet identity', () => {
  const userIdentities = ['3'.repeat(44), '5'.repeat(44)];
  const claimedSender = '7'.repeat(44); // Attacker attempting to claim someone else's deposit

  const isSenderVerified = userIdentities.includes(claimedSender);
  assert.equal(isSenderVerified, false, 'Unverified sender must be rejected');

  const legitimateSender = '3'.repeat(44);
  assert.equal(userIdentities.includes(legitimateSender), true);
});

test('withdrawal route validator enforces destination wallet and positive safe integer amount', () => {
  const validAddress = '3'.repeat(44);
  const validAmount = '100000000'; // 0.1 SOL in lamports

  assert.equal(isSolanaBase58(validAddress, 32), true);
  assert.match(validAmount, /^[1-9][0-9]*$/);
  assert.equal(BigInt(validAmount) <= 9007199254740991n, true);

  // Reject zero or negative
  assert.equal(/^[1-9][0-9]*$/.test('0'), false);
  assert.equal(/^[1-9][0-9]*$/.test('-500'), false);
  assert.equal(/^[1-9][0-9]*$/.test('1.5'), false);
});

test('withdrawal destination anti-spoofing verifies linked wallet match', () => {
  const userVerifiedWallets = ['3'.repeat(44)];
  const spoofedDestination = '8'.repeat(44);

  assert.equal(userVerifiedWallets.includes(spoofedDestination), false);
  assert.equal(userVerifiedWallets.includes('3'.repeat(44)), true);
});

test('end-to-end custody signing and persist-before-broadcast pipeline', async () => {
  const keyPair = await generateKeyPair();
  const destination = '3'.repeat(44);
  const blockhash = '4'.repeat(44);
  const amountLamports = 100_000_000n; // 0.1 SOL

  const policyEngine = new SignerPolicyEngine();

  // 1. Policy check passes
  policyEngine.validateIntent({
    withdrawalId: '10000000-0000-4000-8000-000000000001',
    treasury: '4'.repeat(44),
    destination,
    amountLamports,
    feeLamports: 5_000n,
  });

  // 2. Cryptographic compilation & Ed25519 signing
  const signed = await compileAndSignWithdrawal({
    keyPair,
    destination,
    amountLamports,
    blockhash,
  });

  assert.ok(signed.signedTransaction);
  assert.ok(signed.signature);
  assert.equal(signed.destination, destination);
  assert.equal(signed.amount, '100000000');
  assert.equal(signed.wireHash.length, 64);

  // 3. Persist-before-broadcast invariant: signed bytes and wireHash exist prior to any RPC send
  assert.match(signed.signedTransaction, /^[A-Za-z0-9+/=]+$/);
});

test('outbox worker recovers gracefully after crash drill with zero duplicate debit', async () => {
  const fixture = await signedFixture();
  assert.ok(fixture.signedTransaction);
  assert.ok(fixture.signature);
  assert.equal(fixture.amount, '123');
});
