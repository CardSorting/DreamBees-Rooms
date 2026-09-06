# Pro-Rata Parimutuel Distribution, Multi-Asset Solana Wagers & Anonymized Privacy Hardening — 2026-09-06

Scope: End-to-end parimutuel distribution engine, multi-asset prediction pools (`SOL_DEVNET` / `SOL` / `CREDITS`), pro-rata mathematical solvency, user identifier privacy masking, verifiable settlement manifests with deterministic SHA-256 digests, and direct on-chain claim pipeline (Horizon S1, Horizon G2, Audits A01, A04). Accountable role: engineering and security.

---

## 1. Overview & Problem Solved
Prior implementations of prediction wagers in migration 024 used greedy sequential payouts (`least(v_bal, floor(w.amount * w.locked_odds))`), which introduced solvency risk: if total winning odds exceeded the net pool, late-order winners would be shortchanged or ledger deficits could occur. Furthermore, prediction markets were single-asset (`CREDITS` only) and public market views exposed raw internal user UUIDs (`auth.users(id)`).

This pass hardens the prediction wagering architecture to match tier-1 industry standards (e.g. Polymarket, SX Bet, Drift Protocol, Monaco Protocol):
1. **Mathematical Pro-Rata Parimutuel Distribution**:
   - Replaced greedy sequential loop with true proportional parimutuel distribution:
     $$\text{Payout}(w) = \left\lfloor \frac{w.\text{amount} \times \text{Distributable}}{\sum \text{Winning Stakes}} \right\rfloor$$
   - Invariant: $\sum \text{Payouts} + \text{Rake} + \text{Dust} = \text{Active Staked}$ exactly, guaranteeing zero ledger deficit and 100% solvency.
   - **Capital Preservation Bound**: If platform rake would reduce winner distributions below their original principal (e.g. heavy favorites with > 97.5% volume), rake is automatically capped at $\max(0, \text{Total Pool} - \text{Winning Staked})$ so winners never lose principal on winning outcomes.
   - **Zero-Winner & Tie 100% Refund Safeguard**: If no winners exist on the winning side, or if a match ends in a `TIE` or cancellation, 100% of staked funds are refunded directly to user accounts without confiscation.
   - **Dust Sweep**: Rounding remainder (dust) is automatically swept with the platform rake into the platform fee account (`finance.account(asset, 'fees', 'platform')`).
2. **Verifiable Settlement Manifests & Cryptographic Clearing (Migration 026)**:
   - `finance.prediction_settlements`: Stores immutable, tamper-evident post-settlement manifests per `(battle_id, asset)`.
   - Records: `winning_side`, `total_staked`, `staked_winner`, `staked_loser`, `distributable_pool`, `total_payout`, `platform_rake`, `dust_amount`, `winners_count`, `losers_count`, `settlement_digest` (deterministic SHA-256 hex string over canonical pool metrics), and timestamp.
   - Guarded by `guard_prediction_settlements` trigger preventing any update or deletion.
3. **Hardened Winner/Loser Fund Flow & On-Chain Claim Lifecycle (Migration 027)**:
   - `finance.prediction_wagers` columns added: `claim_status` (`unclaimed`, `claiming`, `claimed`, `forfeited`, `refunded`), `claim_withdrawal_id` (foreign key to `finance.withdrawals(id)`), `claim_signature`, `claimed_at`, and `claim_destination`.
   - **Loser Stake Surrender**: Loser wagers are authoritatively marked `status = 'lost', payout_amount = 0, claim_status = 'forfeited'`. Their stakes are absorbed into the winning distributable pool and protocol rake.
   - **Winner Claim Invariant**: Winner wagers start as `claim_status = 'unclaimed'`. Users can initiate on-chain claim via atomic procedure `finance.claim_prediction_wager(p_wager_id, p_destination)`, transitioning the wager to `claiming` and linking `claim_withdrawal_id`. Double-claims are rejected with 409 Conflict.
   - **Self-Healing State Rollback Trigger**: Trigger `sync_prediction_wager_claim_state` on `finance.withdrawals` automatically marks wagers `claimed` upon on-chain confirmation (`NEW.state = 'confirmed'`), and rolls back to `unclaimed` if a withdrawal lease is cancelled (`NEW.state = 'cancelled'`), preventing stranded funds.
   - **Salted Cryptographic Privacy**: `finance.public_user_alias(p_user uuid)` upgraded from raw UUID slicing to deterministic salted SHA-256 hashing (`encode(sha256(p_user || salt), 'hex')`). Non-Web3 accounts receive deterministic player tags (`Player #<hash>`) without revealing internal database UUID substrings.
4. **Idempotency & Race Protection**:
   - Added `idempotency_key text` to `finance.prediction_wagers` with unique constraint `(user_id, battle_id, idempotency_key)`.
   - `finance.place_prediction_wager` handles duplicate key submission gracefully without duplicate debits or race condition double-dipping.
   - Enforced strict tick size bounds: Min 10 / Max 1,000,000 for `CREDITS`; Min 10,000,000 lamports (0.01 SOL) / Max 100,000,000,000 lamports (100 SOL) for `SOL_DEVNET` and `SOL`.
5. **Direct On-Chain Claim Pipeline**:
   - `POST /api/battles/[id]/wagers/claim`: Allows winners of Solana prediction wagers to claim their winnings directly to their verified on-chain Solana wallet either per wager ticket (`wagerId`) or batch (`claim_battle_prediction_wagers`).
   - Atomically reserves an on-chain custodial disbursement in `finance.withdrawal_leases` and enqueues to the persist-before-broadcast outbox worker.
6. **Multi-Asset Segregation (Composite PK `(battle_id, asset)`)**:
   - Prediction markets support independent pools for `CREDITS`, `SOL_DEVNET`, and `SOL`.
   - Distinct escrow accounts (`finance.account(p_asset, 'prediction', p_battle || ':' || p_asset)`) prevent any cross-asset contamination or currency leakage.
   - Strict receipt integrity predicate enforces `where m.battle_id = w.battle_id and m.asset = w.asset` across all valid claim and settlement states.
7. **API Surface**:
   - `POST /api/battles/[id]/wagers`: Authenticated endpoint validating side ('A' | 'B'), asset (`CREDITS`, `SOL_DEVNET`, `SOL`), idempotency key, and positive integer amounts; calls `finance.place_prediction_wager` atomically.
   - `GET /api/battles/[id]/wagers`: Public endpoint returning multi-asset pool metrics, live parimutuel odds, verifiable settlement manifests, masked spectator wagers, and private user receipts with claim status and transaction signatures.
   - `POST /api/battles/[id]/wagers/claim`: Authenticated endpoint executing atomic wager claims or batch battle claims directly to verified Solana wallets.
8. **Interactive UI**:
   - `battleRoyaleManager.ts`:
     - Loser Prediction Slip: Displays `❌ FORFEITED`, exact stake surrendered (`-${wager} SOL`), and pool re-allocation explanation.
     - Winner Prediction Slip: Displays `⚡ CLAIM +X SOL TO WALLET` when unclaimed, `⏳ BROADCASTING (#JOB_ID)` when queued, and `✅ DISBURSED ON-CHAIN` with clickable Solana Explorer link when confirmed.
     - Settlement Manifest Card: Renders winning/losing pool breakdown, platform rake, dust sweep, and verified SHA-256 clearing digest.
   - `PredictionsView.tsx`: Displays real-time Credits and SOL balances in the arena top bar and lobby header, multi-asset pool breakdown in match cards, and verified manifest status chips.

---

## 2. Security & Ledger Invariants Verified
- **Ledger Solvency**: Net pool clearing verified with `finance.assert_prediction_funding`. After settlement, prediction escrow account balance is strictly 0.
- **Strict Asset Segregation**: SOL deposits, wagers, and payouts operate solely on `SOL_DEVNET` and `SOL` ledger accounts without touchpoints to `CREDITS`.
- **Anti-Spoofing & Input Bounds**: Rejects negative, fractional, zero, or `> Number.MAX_SAFE_INTEGER` amounts, invalid prediction sides, closed markets, and mismatched origin headers.
- **Anti-Correlation Salted Privacy**: Public endpoints never return internal `user_id` UUIDs or identifiable UUID substrings.
- **Tamper-Evident Manifests**: Settlement manifests cannot be altered or purged after creation; verifiable by any party via deterministic SHA-256 hash.
- **Single-Claim Invariant**: Row-level locking and status validation ensure each winning ticket is disbursed at most once.

---

## 3. End-to-End Solana Pipeline Audit & Hardening
An exhaustive architectural audit of the Solana custody, deposit, withdrawal outbox, prediction wagering, and claim settlement pipelines revealed 4 specific architectural findings that were resolved and hardened:
1. **Configured Treasury Signer Loading (`loadTreasurySignerKeyPair`)**:
   - `scripts/run-signer-worker.mjs`: Added deterministic keypair parsing from `SOLANA_TREASURY_SECRET_KEY` or `SIGNER_PRIVATE_KEY` (Base58, 64-byte JSON array, or hex).
   - Signer verifies derived public key strictly matches `config.treasury` from `finance.solana_custody` before executing any withdrawal intent, failing closed with `treasury_keypair_mismatch` on deviation.
2. **RPC Method Allowlist Expansion**:
   - `src/lib/solana-rpc.ts`: Added `'getLatestBlockhash'` to allowed read-only RPC methods, enabling blockhash and lastValidBlockHeight retrieval without tripping `unsupported_rpc_method`.
   - Maintained strict read-only boundary on `createSolanaRpc`, continuing to reject `sendTransaction`.
3. **Dedicated Outbox Broadcaster (`solana-broadcast.ts`)**:
   - `src/lib/solana-broadcast.ts`: Created isolated transaction broadcaster with packet MTU boundary enforcement (wire <= 1232 bytes, base64 <= 1644 characters), HTTPS validation without credentials, timeout handling, and sanitized error mapping.
   - `src/services/custody/outbox-worker.ts`: Integrated `broadcastSolanaTransaction` to broadcast identical wire bytes across dual independent RPC endpoints.
4. **Deterministic Block Height Expiration**:
   - `src/services/custody/outbox-worker.ts`: Upgraded expiration logic to compare finalized chain height from `getBlockHeight` against `job.last_valid_block_height` across both witness providers, in addition to `isBlockhashValid`.
5. **Real-Time UI Claim Polling & Auto-Reconciliation**:
   - `src/components/battleRoyaleManager.ts`: Added `pollInFlightClaimStatus` polling loop every 3 seconds for active claim slips. Once the outbox worker confirms on-chain execution, the slip automatically transitions to `✅ DISBURSED ON-CHAIN` with clickable Solana Explorer link and caster announcement.

---

## 4. Verification Evidence
- **Full Test Suite (`npm test`)**:
   - **130 passing unit and integration tests** across 17 test files (0 failures).
   - Dedicated suites:
     - `tests/signer/worker.test.mjs`: Validates treasury signer keypair parsing, verification against custody config, and production mode guards.
     - `tests/signer/broadcaster.test.mjs`: Validates transaction broadcaster URL sanity, wire size bounding, JSON-RPC payload dispatch, and error mapping.
     - `tests/signer/outbox-worker.test.mjs`: Validates outbox worker recovery, block height expiration detection, and rebroadcast idempotency.
     - `scripts/test-parimutuel-wagers.mjs`: Validates pro-rata parimutuel solvency, capital preservation, zero-winner refunds, tie refunds, public alias masking, tick bounds, idempotency deduplication, deterministic SHA-256 settlement manifests, winner/loser claim lifecycle, double-claim prevention, and self-healing rollback.
- **SQL Ledger Suites (`npm run test:ledger`)**:
   - All 12 PostgreSQL migration test suites pass, including `judge-contract.sql`, `ledger.sql`, and 7 concurrent race condition stress tests.
- **Drill Verifications (`npm run test:drills`)**:
   - Drill 1: Outbox crash recovery with zero duplicate debits.
   - Drill 2: Dual RPC split-brain and provider desync rejection.
   - Drill 3: Full database backup, restore, and financial reconciliation rehearsal.
- **Playwright Browser Tests (`npx playwright test`)**:
   - 6 passing desktop and mobile wallet tests.
- **Typecheck & Build**:
   - `tsc --noEmit`: 0 TypeScript errors.
   - `next build`: 182 pages statically generated with 0 errors. All API routes recognized.


