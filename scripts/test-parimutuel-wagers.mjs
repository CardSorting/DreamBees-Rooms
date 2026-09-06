import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { verifiedSolanaAddresses, maskSolanaAddress } from '../src/lib/solana-contract.ts';

/**
 * Parimutuel Mathematical Distribution Model
 * Mirrors the exact logic in finance.settle_prediction_market (migrations 025 & 026).
 */
function calculateParimutuelSettlement({
  activeWagers,
  winningSide,
  feeBps = 250,
  battleId = '10000000-0000-4000-8000-000000000001',
  asset = 'SOL_DEVNET'
}) {
  if (winningSide === 'TIE') {
    const totalStaked = activeWagers.reduce((sum, w) => sum + w.amount, 0n);
    const digest = createHash('sha256')
      .update(`${battleId}:${asset}:TIE:${totalStaked}:0:0:0`)
      .digest('hex');

    return {
      status: 'refunded',
      payouts: activeWagers.map(w => ({ wagerId: w.id, amount: w.amount, status: 'refunded' })),
      totalPayout: totalStaked,
      rake: 0n,
      dust: 0n,
      settlementDigest: digest,
    };
  }

  const activeStaked = activeWagers.reduce((sum, w) => sum + w.amount, 0n);
  const winWagers = activeWagers.filter(w => w.side === winningSide);
  const winStaked = winWagers.reduce((sum, w) => sum + w.amount, 0n);

  // Edge case: zero winners -> 100% refund safeguard
  if (winStaked === 0n || activeStaked === 0n) {
    const digest = createHash('sha256')
      .update(`${battleId}:${asset}:ZERO_WINNERS:${activeStaked}:0:0:0`)
      .digest('hex');

    return {
      status: 'refunded',
      payouts: activeWagers.map(w => ({ wagerId: w.id, amount: w.amount, status: 'refunded' })),
      totalPayout: activeStaked,
      rake: 0n,
      dust: 0n,
      settlementDigest: digest,
    };
  }

  // Capital preservation bound on fee
  let fee = (activeStaked * BigInt(feeBps)) / 10000n;
  if (activeStaked - fee < winStaked) {
    fee = activeStaked > winStaked ? activeStaked - winStaked : 0n;
  }
  const distributable = activeStaked - fee;

  let totalPaid = 0n;
  const payouts = [];

  for (const w of activeWagers) {
    if (w.side === winningSide) {
      const payout = (w.amount * distributable) / winStaked;
      totalPaid += payout;
      payouts.push({ wagerId: w.id, amount: payout, status: 'won' });
    } else {
      payouts.push({ wagerId: w.id, amount: 0n, status: 'lost' });
    }
  }

  const dust = distributable - totalPaid;
  const totalRakeAndDust = fee + dust;

  const digest = createHash('sha256')
    .update(`${battleId}:${asset}:${winningSide}:${activeStaked}:${totalPaid}:${fee}:${dust}`)
    .digest('hex');

  return {
    status: 'settled',
    payouts,
    totalPayout: totalPaid,
    rake: totalRakeAndDust,
    fee,
    dust,
    activeStaked,
    stakedWinner: winStaked,
    stakedLoser: activeStaked - winStaked,
    settlementDigest: digest,
  };
}

/**
 * Public User Alias Generator
 * Mirrors finance.public_user_alias (migrations 025, 026 & 027)
 */
function publicUserAlias(userUuid, rawProviderId) {
  if (!userUuid) return 'Anonymous';
  if (rawProviderId) {
    const wallet = rawProviderId.replace('web3:solana:', '').replace('solana:', '');
    if (wallet.length >= 8) {
      return `${wallet.slice(0, 4)}...${wallet.slice(-4)}`;
    }
  }
  const hash = createHash('sha256').update(`${userUuid}dreambees_privacy_salt_v1`).digest('hex');
  return `Player #${hash.slice(0, 6)}`;
}

test('parimutuel math preserves 100% solvency without deficit or unbacked payouts', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 100_000_000n }, // 0.1 SOL
    { id: 'w2', side: 'A', amount: 300_000_000n }, // 0.3 SOL
    { id: 'w3', side: 'B', amount: 600_000_000n }, // 0.6 SOL
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250, // 2.5% platform fee
  });

  assert.equal(result.status, 'settled');

  // Total pool = 1.0 SOL (1,000,000,000 lamports)
  // Fee = 25,000,000 lamports (2.5%)
  // Distributable = 975,000,000 lamports
  // Winning staked = 400,000,000 lamports
  // w1 (25% of winners) = 243,750,000 lamports
  // w2 (75% of winners) = 731,250,000 lamports
  const w1Payout = result.payouts.find(p => p.wagerId === 'w1');
  const w2Payout = result.payouts.find(p => p.wagerId === 'w2');
  const w3Payout = result.payouts.find(p => p.wagerId === 'w3');

  assert.equal(w1Payout.status, 'won');
  assert.equal(w1Payout.amount, 243_750_000n);
  assert.equal(w2Payout.status, 'won');
  assert.equal(w2Payout.amount, 731_250_000n);
  assert.equal(w3Payout.status, 'lost');
  assert.equal(w3Payout.amount, 0n);

  // Invariant: Total paid + Total rake and dust = Active staked exactly
  assert.equal(result.totalPayout + result.rake, result.activeStaked);
  assert.equal(result.totalPayout + result.rake, 1_000_000_000n);
  assert.equal(result.settlementDigest.length, 64);
});

test('capital preservation prevents winners from losing principal due to platform fee', () => {
  // Heavy favorite wins: 99% on Side A, 1% on Side B
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 990_000_000n },
    { id: 'w2', side: 'B', amount: 10_000_000n },
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250,
  });

  const w1Payout = result.payouts.find(p => p.wagerId === 'w1');
  assert.ok(w1Payout.amount >= 990_000_000n, 'Winner must not receive less than principal');
  assert.equal(result.totalPayout + result.rake, result.activeStaked);
});

test('zero winners safeguard triggers 100% refund of all stakes and produces settlement digest', () => {
  const activeWagers = [
    { id: 'w1', side: 'B', amount: 500_000_000n },
    { id: 'w2', side: 'B', amount: 500_000_000n },
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
  });

  assert.equal(result.status, 'refunded');
  assert.equal(result.totalPayout, 1_000_000_000n);
  assert.equal(result.rake, 0n);
  assert.equal(result.settlementDigest.length, 64);
  result.payouts.forEach(p => {
    assert.equal(p.status, 'refunded');
    assert.equal(p.amount, 500_000_000n);
  });
});

test('tie outcome triggers 100% refund of all active wagers and produces valid digest', () => {
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 250_000_000n },
    { id: 'w2', side: 'B', amount: 750_000_000n },
  ];

  const result = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'TIE',
  });

  assert.equal(result.status, 'refunded');
  assert.equal(result.totalPayout, 1_000_000_000n);
  assert.equal(result.payouts[0].amount, 250_000_000n);
  assert.equal(result.payouts[1].amount, 750_000_000n);
  assert.equal(result.settlementDigest.length, 64);
});

test('privacy hardening: public user identifier cleanly strips web3:solana: prefix', () => {
  const internalUuid = '4a7b9c1d-1111-4000-8000-999999999999';

  // 1. Supabase web3:solana: provider ID produces clean address tag
  const rawProviderId = 'web3:solana:8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq';
  const walletAlias = publicUserAlias(internalUuid, rawProviderId);
  assert.equal(walletAlias, '8xPt...38Lq');
  assert.equal(walletAlias.includes('web3'), false, 'web3 prefix must be stripped');
  assert.equal(walletAlias.includes(internalUuid), false, 'Internal UUID must not be leaked');

  // 2. Direct address
  const directAddress = '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq';
  assert.equal(publicUserAlias(internalUuid, directAddress), '8xPt...38Lq');

  // 3. Unlinked user produces canonical salted non-sensitive player tag
  const fallbackAlias = publicUserAlias(internalUuid, null);
  const expectedHash = createHash('sha256').update(`${internalUuid}dreambees_privacy_salt_v1`).digest('hex').slice(0, 6);
  assert.equal(fallbackAlias, `Player #${expectedHash}`);
  assert.equal(fallbackAlias.includes('4a7b9c'), false, 'Raw UUID substring must not be leaked');
  assert.equal(fallbackAlias.includes(internalUuid), false, 'Internal full UUID must not be leaked');

  // 4. Null or empty
  assert.equal(publicUserAlias(null, null), 'Anonymous');
});

test('idempotency key prevents duplicate deductions on network retries', () => {
  const store = new Map();
  function executeWagerWithIdempotency(userId, battleId, idempotencyKey, amount) {
    const compoundKey = `${userId}:${battleId}:${idempotencyKey}`;
    if (store.has(compoundKey)) {
      return { id: store.get(compoundKey), duplicated: true };
    }
    const wagerId = `wager-${Math.random().toString(36).slice(2, 10)}`;
    store.set(compoundKey, wagerId);
    return { id: wagerId, duplicated: false };
  }

  const userId = '10000000-0000-4000-8000-000000000001';
  const battleId = '20000000-0000-4000-8000-000000000002';
  const idempotencyKey = 'client_retry_uuid_12345';

  // 1. Initial attempt
  const first = executeWagerWithIdempotency(userId, battleId, idempotencyKey, 100_000_000n);
  assert.equal(first.duplicated, false);

  // 2. Network retry with identical idempotencyKey
  const second = executeWagerWithIdempotency(userId, battleId, idempotencyKey, 100_000_000n);
  assert.equal(second.duplicated, true);
  assert.equal(second.id, first.id, 'Must return same wager ID without new debit');

  // 3. Different idempotencyKey creates new wager
  const third = executeWagerWithIdempotency(userId, battleId, 'new_order_key_67890', 100_000_000n);
  assert.equal(third.duplicated, false);
  assert.notEqual(third.id, first.id);
});

test('tick bounds reject dust attacks, overflows, and out-of-range wagers', () => {
  function validateWagerBounds(asset, amount) {
    if (typeof amount !== 'bigint' || amount <= 0n) return false;
    if (asset === 'CREDITS') {
      return amount >= 10n && amount <= 1_000_000n;
    }
    if (asset === 'SOL_DEVNET' || asset === 'SOL') {
      // 0.01 SOL (10,000,000 lamports) to 100 SOL (100,000,000,000 lamports)
      return amount >= 10_000_000n && amount <= 100_000_000_000n;
    }
    return false;
  }

  // CREDITS
  assert.equal(validateWagerBounds('CREDITS', 100n), true);
  assert.equal(validateWagerBounds('CREDITS', 5n), false); // Below 10 credits
  assert.equal(validateWagerBounds('CREDITS', 2_000_000n), false); // Above 1,000,000 credits

  // SOL
  assert.equal(validateWagerBounds('SOL_DEVNET', 100_000_000n), true); // 0.1 SOL
  assert.equal(validateWagerBounds('SOL_DEVNET', 5_000_000n), false); // 0.005 SOL (dust attack)
  assert.equal(validateWagerBounds('SOL_DEVNET', 200_000_000_000n), false); // 200 SOL (above 100 SOL limit)
});

test('winner and loser fund lifecycle: losers forfeited to pool, winners transition to claiming/claimed', () => {
  // Model prediction wager transitions
  const wagers = [
    { id: 'w_win', userId: 'u1', side: 'A', amount: 100_000_000n, status: 'active', claimStatus: 'unclaimed' },
    { id: 'w_lose', userId: 'u2', side: 'B', amount: 200_000_000n, status: 'active', claimStatus: 'unclaimed' },
  ];

  // Settlement: Side A wins
  const settlement = calculateParimutuelSettlement({
    activeWagers: wagers,
    winningSide: 'A',
    feeBps: 250,
  });

  assert.equal(settlement.status, 'settled');
  assert.equal(settlement.stakedWinner, 100_000_000n);
  assert.equal(settlement.stakedLoser, 200_000_000n);

  // Apply settlement status
  for (const w of wagers) {
    if (w.side === 'A') {
      w.status = 'won';
      w.claimStatus = 'unclaimed';
      w.payout = settlement.payouts.find(p => p.wagerId === w.id)?.amount;
    } else {
      w.status = 'lost';
      w.claimStatus = 'forfeited';
      w.payout = 0n;
    }
  }

  // Loser is strictly forfeited with zero payout
  const loser = wagers.find(w => w.id === 'w_lose');
  assert.equal(loser.status, 'lost');
  assert.equal(loser.claimStatus, 'forfeited');
  assert.equal(loser.payout, 0n);

  // Winner has positive payout and is unclaimed
  const winner = wagers.find(w => w.id === 'w_win');
  assert.equal(winner.status, 'won');
  assert.equal(winner.claimStatus, 'unclaimed');
  assert.equal(winner.payout > winner.amount, true, 'Winner must receive principal plus loser share');

  // Claim initiation
  function claimWager(w, destination) {
    if (w.status !== 'won') throw new Error('wager_not_won');
    if (w.claimStatus !== 'unclaimed') throw new Error('wager_already_claimed');
    const withdrawalId = 'lease_uuid_777';
    w.claimStatus = 'claiming';
    w.claimWithdrawalId = withdrawalId;
    w.claimDestination = destination;
    return { withdrawalId, amount: w.payout - 5000n, fee: 5000n };
  }

  const claimReceipt = claimWager(winner, '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq');
  assert.equal(winner.claimStatus, 'claiming');
  assert.equal(winner.claimWithdrawalId, 'lease_uuid_777');

  // Re-claim attempt fails closed
  assert.throws(() => claimWager(winner, '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq'), /wager_already_claimed/);

  // Loser claim attempt fails closed
  assert.throws(() => claimWager(loser, '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq'), /wager_not_won/);

  // On-chain confirmation
  function onChainConfirmed(w, signature) {
    if (w.claimStatus === 'claiming') {
      w.claimStatus = 'claimed';
      w.claimSignature = signature;
    }
  }

  onChainConfirmed(winner, '5K4V9Z2TxSignatureHash...');
  assert.equal(winner.claimStatus, 'claimed');
  assert.equal(winner.claimSignature, '5K4V9Z2TxSignatureHash...');
});

test('self-healing recovery: cancelled withdrawal lease reverts wager to unclaimed', () => {
  const wager = {
    id: 'w_win_2',
    status: 'won',
    claimStatus: 'claiming',
    claimWithdrawalId: 'lease_failed_111',
    payout: 500_000_000n
  };

  // Trigger sync_prediction_wager_claim_state on cancellation
  function syncClaimStateOnWithdrawalUpdate(w, withdrawalState) {
    if (withdrawalState === 'cancelled') {
      w.claimStatus = 'unclaimed';
      w.claimWithdrawalId = null;
    } else if (withdrawalState === 'confirmed') {
      w.claimStatus = 'claimed';
    }
  }

  syncClaimStateOnWithdrawalUpdate(wager, 'cancelled');
  assert.equal(wager.claimStatus, 'unclaimed', 'Must revert to unclaimed on cancellation');
  assert.equal(wager.claimWithdrawalId, null, 'Lease reference must be cleared');
});

test('verified Solana identity requirement: SOL wagers bind to authenticated web3 identity', () => {
  const identitiesDb = new Map([
    ['user-verified-1', '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq'],
    ['user-verified-2', '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb']
  ]);

  function placePredictionWager(user, asset, side, amount) {
    if (asset === 'SOL' || asset === 'SOL_DEVNET') {
      const solAddress = identitiesDb.get(user.id);
      if (!solAddress) {
        throw new Error('unverified_wallet');
      }
      return {
        id: `wager-${Math.random().toString(36).slice(2, 10)}`,
        userId: user.id,
        asset,
        side,
        amount,
        solanaAddress: solAddress,
        userAlias: `${solAddress.slice(0, 4)}...${solAddress.slice(-4)}`,
        status: 'active',
        claimStatus: 'unclaimed'
      };
    }
    return {
      id: `wager-${Math.random().toString(36).slice(2, 10)}`,
      userId: user.id,
      asset,
      side,
      amount,
      solanaAddress: null,
      userAlias: `Player #${createHash('sha256').update(`${user.id}dreambees_privacy_salt_v1`).digest('hex').slice(0, 6)}`,
      status: 'active',
      claimStatus: 'unclaimed'
    };
  }

  // 1. Verified user placing SOL wager succeeds with identity and alias attached
  const validSlip = placePredictionWager(
    { id: 'user-verified-1' },
    'SOL_DEVNET',
    'A',
    100_000_000n
  );
  assert.equal(validSlip.solanaAddress, '8xPt7NaeW4YqM9K2qVxR1zT5dLe8uN3mB7kP989938Lq');
  assert.equal(validSlip.userAlias, '8xPt...38Lq');
  assert.equal(validSlip.status, 'active');

  // 2. Unverified user placing SOL wager fails closed
  assert.throws(
    () => placePredictionWager({ id: 'user-unverified-anonymous' }, 'SOL_DEVNET', 'A', 100_000_000n),
    /unverified_wallet/
  );

  // 3. Placing CREDITS wager succeeds without required Solana identity
  const creditSlip = placePredictionWager(
    { id: 'user-unverified-anonymous' },
    'CREDITS',
    'B',
    500n
  );
  assert.equal(creditSlip.solanaAddress, null);
  assert.ok(creditSlip.userAlias.startsWith('Player #'));
});

test('immediate settlement waterfall: platform rake divides into 4 Phantom sub-pools with zero stranded balance', () => {
  // Model parimutuel settlement followed immediately by distribute_platform_fees
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 4_000_000_000n }, // 4 SOL
    { id: 'w2', side: 'B', amount: 6_000_000_000n }, // 6 SOL (losers)
  ];

  const settlement = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250, // 2.5% fee
    asset: 'SOL_DEVNET'
  });

  assert.equal(settlement.status, 'settled');
  assert.equal(settlement.activeStaked, 10_000_000_000n);

  // Total rake collected by market
  const rake = settlement.rake;
  assert.equal(rake, 250_000_000n); // 0.25 SOL

  // Market balance before and after rake sweep
  let marketAccountBalance = settlement.activeStaked;
  marketAccountBalance -= settlement.totalPayout; // Winners paid
  assert.equal(marketAccountBalance, rake);

  marketAccountBalance -= rake; // Rake swept to fees:platform
  // Strict zero-deficit assertion
  assert.equal(marketAccountBalance, 0n, 'Market escrow balance must be drained to exactly 0');

  // Distribute platform fees across 4 Phantom Hot Wallets
  const waterfallPolicy = {
    operatorBps: 5000, // 50%
    creatorBps: 2500,  // 25%
    computeBps: 1500,  // 15%
    solvencyBps: 1000  // 10%
  };

  const operatorShare = (rake * BigInt(waterfallPolicy.operatorBps)) / 10000n;
  const creatorShare = (rake * BigInt(waterfallPolicy.creatorBps)) / 10000n;
  const computeShare = (rake * BigInt(waterfallPolicy.computeBps)) / 10000n;
  const solvencyShare = rake - operatorShare - creatorShare - computeShare; // absorbs rounding dust

  assert.equal(operatorShare, 125_000_000n); // 0.125 SOL -> Phantom 1 (2Nbb...osCb)
  assert.equal(creatorShare, 62_500_000n);   // 0.0625 SOL -> Phantom 2 (5SZj...ukhZ9)
  assert.equal(computeShare, 37_500_000n);   // 0.0375 SOL -> Phantom 3 (Hnkj...3pVS)
  assert.equal(solvencyShare, 25_000_000n);  // 0.025 SOL -> Phantom 4 (FiDU...iGPb)

  // Zero-sum invariant: 100% of collected rake is distributed, 0 stranded in fees:platform
  assert.equal(operatorShare + creatorShare + computeShare + solvencyShare, rake);
});

test('zero-deficit pool verification: parimutuel market balance must be exactly 0 after winner/loser clearance', () => {
  // Test irregular distribution that creates rounding remainder
  const activeWagers = [
    { id: 'w1', side: 'A', amount: 33_333_333n },
    { id: 'w2', side: 'A', amount: 33_333_333n },
    { id: 'w3', side: 'A', amount: 33_333_334n },
    { id: 'w4', side: 'B', amount: 100_000_000n }, // loser
  ];

  const settlement = calculateParimutuelSettlement({
    activeWagers,
    winningSide: 'A',
    feeBps: 250,
  });

  assert.equal(settlement.status, 'settled');
  // Total payout + total rake (fee + dust) must exactly equal total staked
  assert.equal(settlement.totalPayout + settlement.rake, settlement.activeStaked);

  // Remaining in market after paying winners and sweeping rake
  const remaining = settlement.activeStaked - settlement.totalPayout - settlement.rake;
  assert.equal(remaining, 0n, 'Parimutuel pool must have zero deficit and zero stranded remainder');
});

test('on-chain provenance: wagers bind to latest verified deposit signature with masked public display', () => {
  const depositHistory = [
    { signature: '4uQeVj5tqViQh7yGeGceZrVpH8ykVUhpW3ndT9wPwb57g25xQJ3v67g8v7g8v7g8v7g8v7g8v7g8v7g8v7g8v7g8', asset: 'SOL_DEVNET', slot: 100n },
    { signature: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d11111111111111111111111111111111111111111111', asset: 'SOL_DEVNET', slot: 200n }, // latest
  ];

  const latestSig = depositHistory.sort((a, b) => Number(b.slot - a.slot))[0].signature;
  assert.equal(latestSig, '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d11111111111111111111111111111111111111111111');

  // Wager record stores full signature privately
  const wagerSlip = {
    id: 'wager_prov_123',
    userId: 'user_uuid_456',
    depositSignature: latestSig,
    solanaAddress: '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb'
  };

  assert.equal(wagerSlip.depositSignature, latestSig);

  // Masked helper format for public displays
  function maskDepositSignature(sig) {
    if (!sig || sig.length < 12) return null;
    return `${sig.slice(0, 6)}...${sig.slice(-6)}`;
  }

  const publicDisplaySig = maskDepositSignature(wagerSlip.depositSignature);
  assert.equal(publicDisplaySig, '5eykt4...111111');
  assert.equal(maskSolanaAddress(wagerSlip.solanaAddress), '2Nbb...osCb');
});

test('verifiedSolanaAddresses parses both web3 and solana provider identities robustly', () => {
  const user = {
    id: 'user-777',
    identities: [
      {
        provider: 'web3',
        user_id: 'user-777',
        identity_data: { sub: 'web3:solana:2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb' }
      },
      {
        provider: 'solana',
        user_id: 'user-777',
        provider_id: 'solana:5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9'
      },
      {
        provider: 'email',
        user_id: 'user-777',
        identity_data: { sub: 'test@example.com' }
      },
      {
        provider: 'web3',
        user_id: 'different-user',
        identity_data: { sub: 'web3:solana:FiDUzjq8fUBfx3QKebgYXiDdYaovsPxeVawEpSK5iGPb' }
      }
    ]
  };

  const verified = verifiedSolanaAddresses(user);
  assert.equal(verified.length, 2);
  assert.ok(verified.includes('2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb'));
  assert.ok(verified.includes('5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9'));
  assert.ok(!verified.includes('FiDUzjq8fUBfx3QKebgYXiDdYaovsPxeVawEpSK5iGPb'), 'Wrong user ID must be rejected');
});

test('idempotent claiming lifecycle returns in_flight and confirmed details without 409 conflict', () => {
  // Simulating the idempotent stored procedure behavior
  function simulateClaimProcedure(wager, requestedDestination) {
    if (wager.status !== 'won') throw new Error('wager_not_won');

    // Idempotent branch 1: already claiming (in-flight)
    if (wager.claimStatus === 'claiming') {
      return {
        success: true,
        wagerId: wager.id,
        withdrawalId: wager.claimWithdrawalId,
        amountLamports: wager.payoutAmount - 5000n,
        feeLamports: 5000n,
        destination: wager.claimDestination,
        status: 'in_flight'
      };
    }

    // Idempotent branch 2: already claimed (confirmed)
    if (wager.claimStatus === 'claimed') {
      return {
        success: true,
        wagerId: wager.id,
        withdrawalId: wager.claimWithdrawalId,
        signature: wager.claimSignature,
        destination: wager.claimDestination,
        status: 'confirmed'
      };
    }

    if (wager.claimStatus !== 'unclaimed') throw new Error('wager_already_claimed');

    // Fresh claim
    const withdrawalId = 'withdrawal-job-999';
    wager.claimStatus = 'claiming';
    wager.claimWithdrawalId = withdrawalId;
    wager.claimDestination = requestedDestination;

    return {
      success: true,
      wagerId: wager.id,
      withdrawalId,
      amountLamports: wager.payoutAmount - 5000n,
      feeLamports: 5000n,
      destination: requestedDestination,
      status: 'queued'
    };
  }

  const winningWager = {
    id: 'wager-win-101',
    status: 'won',
    claimStatus: 'unclaimed',
    payoutAmount: 200_000_000n, // 0.2 SOL
    claimWithdrawalId: null,
    claimDestination: null,
    claimSignature: null
  };

  const walletAddress = '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb';

  // 1. Initial claim -> queued
  const firstClaim = simulateClaimProcedure(winningWager, walletAddress);
  assert.equal(firstClaim.status, 'queued');
  assert.equal(firstClaim.withdrawalId, 'withdrawal-job-999');
  assert.equal(winningWager.claimStatus, 'claiming');

  // 2. Client retry while in-flight -> in_flight (idempotent, no error)
  const retryClaim = simulateClaimProcedure(winningWager, walletAddress);
  assert.equal(retryClaim.status, 'in_flight');
  assert.equal(retryClaim.withdrawalId, 'withdrawal-job-999');

  // 3. Worker confirms on Solana -> claimed
  winningWager.claimStatus = 'claimed';
  winningWager.claimSignature = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d11111111111111111111111111111111111111111111';

  // 4. Client polls/submits claim after finality -> confirmed (idempotent)
  const confirmedClaim = simulateClaimProcedure(winningWager, walletAddress);
  assert.equal(confirmedClaim.status, 'confirmed');
  assert.equal(confirmedClaim.signature, winningWager.claimSignature);
});

test('verify_battle_pool_solvency verifies zero remainder across battle entry pools and prediction escrows', () => {
  function verifyBattleSolvency({
    battleState,
    entryPoolBalance,
    predictionMarketBalance,
    entriesCount,
    wagersCount
  }) {
    const poolCleared = battleState === 'settled' ? entryPoolBalance === 0n : true;
    const marketCleared = battleState === 'settled' ? predictionMarketBalance === 0n : true;

    return {
      battle_id: '10000000-0000-4000-8000-000000000001',
      state: battleState,
      entries_count: entriesCount,
      wagers_count: wagersCount,
      pool_accounts_cleared: poolCleared,
      market_accounts_cleared: marketCleared,
      solvency_verified: poolCleared && marketCleared
    };
  }

  // 1. Settled battle with zero balances -> 100% solvent
  const solventAudit = verifyBattleSolvency({
    battleState: 'settled',
    entryPoolBalance: 0n,
    predictionMarketBalance: 0n,
    entriesCount: 8,
    wagersCount: 24
  });
  assert.equal(solventAudit.solvency_verified, true);
  assert.equal(solventAudit.pool_accounts_cleared, true);
  assert.equal(solventAudit.market_accounts_cleared, true);

  // 2. Settled battle with uncleared dust leakage -> insolvent
  const leakyAudit = verifyBattleSolvency({
    battleState: 'settled',
    entryPoolBalance: 5n,
    predictionMarketBalance: 0n,
    entriesCount: 8,
    wagersCount: 24
  });
  assert.equal(leakyAudit.solvency_verified, false);
  assert.equal(leakyAudit.pool_accounts_cleared, false);
});

test('multi-wallet user can specify explicit verified wallet for wager placement', () => {
  const user = {
    id: 'user-multi-123',
    identities: [
      { provider: 'web3', user_id: 'user-multi-123', identity_data: { sub: 'web3:solana:2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb' } },
      { provider: 'web3', user_id: 'user-multi-123', identity_data: { sub: 'web3:solana:5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9' } }
    ]
  };

  const allowedWallets = verifiedSolanaAddresses(user);

  function resolveWagerWallet(user, requestedWallet) {
    const verified = verifiedSolanaAddresses(user);
    if (requestedWallet) {
      if (!verified.includes(requestedWallet)) {
        throw new Error('unverified_wallet');
      }
      return requestedWallet;
    }
    if (verified.length === 0) throw new Error('unverified_wallet');
    return verified[0];
  }

  // 1. Explicit secondary wallet selection
  const walletChoice = resolveWagerWallet(user, '5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9');
  assert.equal(walletChoice, '5SZjvCVDvLASGJCgc7EiK7KinEsJ9vsPwPU3j9bukhZ9');

  // 2. Default to primary when omitted
  const defaultWallet = resolveWagerWallet(user, null);
  assert.equal(defaultWallet, '2NbbF4Ybhub1gDa1zHcGr3jbq4mhE4vg9gh6bhroosCb');

  // 3. Reject unauthenticated/unowned address
  assert.throws(() => {
    resolveWagerWallet(user, 'FiDUzjq8fUBfx3QKebgYXiDdYaovsPxeVawEpSK5iGPb');
  }, /unverified_wallet/);
});


