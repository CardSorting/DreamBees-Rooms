# Solana Web3 Custody, API & Wallet Integration — 2026-09-06

Scope: End-to-end user-facing and backend completion of the Solana custody and Web3 wallet integration (Horizon S1, Audits A02, A03, A04). Accountable role: engineering and operations.

---

## 1. Overview & Architectural Boundaries
Prior hardening passes established PostgreSQL relational schema constraints, Ed25519 cryptographic intent verification, dual-witness RPC quorum checks, fenced outbox leases, persist-before-broadcast guarantees, and relational deposit/withdrawal views.

This pass completes the full user-facing and API surface:
1. **API Layer**:
   - `GET /api/wallet/custody`: Public endpoint exposing active treasury configuration (network, genesis hash, treasury public key, deposit/withdrawal enablement flags).
   - `POST /api/wallet/deposit`: Authenticated endpoint verifying on-chain dual-witness transaction finality and crediting user balances via `finance.record_sol_deposit`.
   - `POST /api/wallet/withdraw`: Authenticated endpoint reserving user funds in the PostgreSQL custodial ledger via `finance.request_sol_withdrawal`.
   - `GET /api/wallet/history`: Authenticated endpoint returning on-chain deposit and withdrawal records (`finance.my_deposits`, `finance.my_withdrawals`).
2. **Interactive Wallet UX**:
   - `src/components/AccountWallet.tsx`: Added Web3 Action Bar ("Deposit SOL", "Withdraw SOL", connected wallet badge).
   - Interactive Deposit Modal: Supports one-click wallet transfers and manual transfers to the treasury address, preset amounts (0.05 to 1.0 SOL), lamport conversion, progress tracking, and instant ledger credit.
   - Interactive Withdrawal Modal: Enforces verified destination address, balance checking, 5,000 lamport gas reserve disclosures, and instant reservation confirmation.
   - On-Chain Transaction Ledger: Lists verified deposits and withdrawals with real-time status badges (`Confirmed`, `Signed`, `Queued`) and explorer links.
   - Query Param Routing: Smooth navigation into modals via `?action=deposit` and `?action=withdraw`.
3. **Simulation Purge**:
   - Cleaned up legacy simulated balances (`$2,450.00`) and fake random hashes in `walletManager.ts` and sidebar navigation.

---

## 2. Security & Anti-Spoofing Invariants
- **Identity Invariant (A03/A04)**: Deposit and withdrawal endpoints strictly verify that the address belongs to the authenticated user's `auth.identities` Web3 provider identities (`verifiedSolanaAddresses`). Spoofed sender or destination attempts are rejected with HTTP 403.
- **Persist-Before-Broadcast (A02)**: The custody outbox worker strictly verifies cryptographic intent and persists signed wire bytes to the database before any network broadcast.
- **Fail-Closed Quorum**: Witness disagreements or slot lag > 5 slots immediately fail closed without financial side effects.
- **Prior Deposit Rule**: Withdrawals can only exit to addresses that have previously completed a verified deposit on-chain for that user and asset.

---

## 3. Verification Results
- **111 Unit & Integration Tests**: 100% passing across Node test runner (`npm test`).
- **11 SQL Suites**: All migration contracts, custody invariants, and concurrency suites pass.
- **3 Disaster Recovery Drills**:
  - Drill 1: Worker crash mid-flight (persist-before-broadcast recovery with zero fund loss).
  - Drill 2: Dual RPC network partition & split-brain resistance.
  - Drill 3: Full database backup, restore, and financial reconciliation rehearsal.
- **6 Playwright Browser Tests**: Desktop and mobile wallet fixtures pass.
- **Typecheck & Production Build**: 182 pages generated with zero errors.
