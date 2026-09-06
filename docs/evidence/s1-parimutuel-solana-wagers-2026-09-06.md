# Pro-Rata Parimutuel Distribution, Multi-Asset Solana Wagers & Anonymized Privacy Hardening — 2026-09-06

Scope: End-to-end parimutuel distribution engine, multi-asset prediction pools (`SOL_DEVNET` / `SOL` / `CREDITS`), pro-rata mathematical solvency, user identifier privacy masking, and API/UI integration (Horizon S1, Horizon G2, Audits A01, A04). Accountable role: engineering and security.

---

## 1. Overview & Problem Solved
Prior implementations of prediction wagers in migration 024 used greedy sequential payouts (`least(v_bal, floor(w.amount * w.locked_odds))`), which introduced solvency risk: if total winning odds exceeded the net pool, late-order winners would be shortchanged or ledger deficits could occur. Furthermore, prediction markets were single-asset (`CREDITS` only) and public market views exposed raw internal user UUIDs (`auth.users(id)`).

This pass hardens the prediction wagering architecture to match tier-1 industry standards (e.g. Polymarket, SX Bet, Drift Protocol):
1. **Mathematical Pro-Rata Parimutuel Distribution**:
   - Replaced greedy sequential loop with true proportional parimutuel distribution:
     $$\text{Payout}(w) = \left\lfloor \frac{w.\text{amount} \times \text{Distributable}}{\sum \text{Winning Stakes}} \right\rfloor$$
   - Invariant: $\sum \text{Payouts} + \text{Rake} + \text{Dust} = \text{Active Staked}$ exactly, guaranteeing zero ledger deficit and 100% solvency.
   - **Capital Preservation Bound**: If platform rake would reduce winner distributions below their original principal (e.g. heavy favorites with > 97.5% volume), rake is automatically capped at $\max(0, \text{Total Pool} - \text{Winning Staked})$ so winners never lose principal on winning outcomes.
   - **Zero-Winner & Tie 100% Refund Safeguard**: If no winners exist on the winning side, or if a match ends in a `TIE` or cancellation, 100% of staked funds are refunded directly to user accounts without confiscation.
   - **Dust Sweep**: Rounding remainder (dust) is automatically swept with the platform rake into the platform fee account (`finance.account(asset, 'fees', 'platform')`).
2. **Multi-Asset Segregation (Composite PK `(battle_id, asset)`)**:
   - Prediction markets support independent pools for `CREDITS`, `SOL_DEVNET`, and `SOL`.
   - Distinct escrow accounts (`finance.account(p_asset, 'prediction', p_battle || ':' || p_asset)`) prevent any cross-asset contamination or currency leakage.
3. **Anonymized Identity & Privacy Hardening**:
   - `finance.public_user_alias(p_user uuid)`: Eliminates raw internal Supabase UUID leakage in public market views and activity feeds.
   - Converts linked Solana Web3 wallet addresses into canonical pseudonymous tags (`8xPt...38Lq`) and unlinked accounts into non-sensitive player handles (`Player #4a7b9c`).
   - `finance.v_public_prediction_wagers`: Secure public view exposing only `contributor_alias`, battle info, side, amount, and status with zero private ID exposure.
4. **API Surface**:
   - `POST /api/battles/[id]/wagers`: Authenticated endpoint validating side ('A' | 'B'), asset (`CREDITS`, `SOL_DEVNET`, `SOL`), and positive integer amounts; calls `finance.place_prediction_wager` atomically.
   - `GET /api/battles/[id]/wagers`: Public endpoint returning multi-asset pool metrics, live parimutuel odds, masked spectator wagers, and private user receipts if authenticated.
5. **Interactive UI**:
   - `battleRoyaleManager.ts`: Added dual-currency wager asset switcher (`🪙 CREDITS` and `🟣 SOL DEVNET`), dynamic chip presets (50–500 Credits, 0.05–0.5 SOL), real-time odds and potential win multipliers, quadratic crowd influence calculations, and multi-currency prediction slips.
   - `PredictionsView.tsx`: Displays real-time Credits and SOL balances in the arena top bar and lobby header, and multi-asset pool breakdown in match cards.

---

## 2. Security & Ledger Invariants Verified
- **Ledger Solvency**: Net pool clearing verified with `finance.assert_prediction_funding`. After settlement, prediction escrow account balance is strictly 0.
- **Strict Asset Segregation**: SOL deposits, wagers, and payouts operate solely on `SOL_DEVNET` and `SOL` ledger accounts without touchpoints to `CREDITS`.
- **Anti-Spoofing & Input Bounds**: Rejects negative, fractional, zero, or `> Number.MAX_SAFE_INTEGER` amounts, invalid prediction sides, closed markets, and mismatched origin headers.
- **Anti-Correlation Privacy**: Public endpoints never return internal `user_id` UUIDs.

---

## 3. Verification Evidence
- **Full Test Suite (`npm test`)**:
  - 117 passing unit and integration tests across 14 test files.
  - New dedicated suite `scripts/test-parimutuel-wagers.mjs` validates pro-rata parimutuel solvency, capital preservation, zero-winner refunds, tie refunds, public alias masking, and input constraints.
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
  - `next build`: 182 pages statically generated with 0 errors.
