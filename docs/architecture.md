# Architecture: current system and recommended boundaries

Reviewed 2026-09-05. Decision details: [ADRs](adr/README.md). Release boundary: [scope](release-scope.md).

## Current system

```text
Browser
  ├─ React account/wallet/pool views → Next route handlers → user-scoped RPCs
  ├─ Supabase Auth SDK → Supabase Auth → session cookies
  └─ imperative managers/event bus → local simulations (NOT ledger authority)

Next proxy → refreshed cookies (NOT authorization)
Supabase PostgreSQL
  ├─ public RPC contracts → private finance schema → atomic ledger transfers
  └─ trusted service RPCs ← operator scripts / future result authority

Solana RPC → deposit verifier script → trusted deposit-recording RPC
Withdrawal reservation → persisted signed-transaction outbox → MISSING worker
```

Authenticated clients can invoke granted Supabase RPCs directly. Next route handlers improve the application contract; they are not an exclusive gateway. Financial ownership, admission rules and invariants must survive direct RPC calls. No browser manager may become a privileged RPC caller.

| Area | Implementation anchor | Actual responsibility / limitation |
| --- | --- | --- |
| Routes and shell | [app](../src/app), [AppShell](../src/components/AppShell.tsx), [AppContext](../src/context/AppContext.tsx) | App Router around shared imperative managers; not a fully server-backed product |
| Identity | [AccountPanel](../src/components/auth/AccountPanel.tsx), [helpers](../src/utils/supabase), [auth/me](../src/app/api/auth/me/route.ts) | Email PKCE and Solana signature sign-in; validated user, not demo persona |
| Session transport | [proxy](../src/proxy.ts), [middleware helper](../src/utils/supabase/middleware.ts) | Cookie refresh and canonical redirects; no blanket authorization |
| Wallet read model | [AccountWallet](../src/components/AccountWallet.tsx), [wallet API](../src/app/api/wallet/route.ts), [money types](../src/lib/money.ts) | Internal asset balances/activity; not external wallet balance or fiat valuation |
| Competition admission | [BattlePools](../src/components/tournament/BattlePools.tsx), [entry API](../src/app/api/battles/[id]/entry/route.ts) | Real ledger reservation through entry debit; not authoritative match execution |
| Financial domain | [migrations](../supabase/migrations) | Integer amounts, per-asset accounts, transfer history, pooled entry, bonuses, refunds, settlement |
| Gameplay presentation | [battleRoyaleManager](../src/components/battleRoyaleManager.ts), [walletManager](../src/components/walletManager.ts) | Random/local progression and simulated funds; separate from real ledger |
| Chain adapter | [verifier](../src/lib/solana-deposit.ts), [confirmation script](../scripts/confirm-solana-deposit.mjs) | Finalized transfer validation before trusted recording; no deployed continuous processor |
| Decommissioned | [ADR 0007](adr/0007-deprecate-and-purge-derivatives-engine.md) | Client-side simulated derivatives exchange, token catalog, and bonding curves permanently purged |

There are 13 finance tables: assets, accounts, transfers, battles, battle_pools, entries, results, settlements, awards, bonus_funding, solana_deposits, withdrawals and solana_custody. The last table binds each SOL asset to its genesis/treasury and independent deposit/reservation/processing controls; it ships without configuration rows. Worker claims live on the existing withdrawal outbox, carry expiring tokens and omit customer authentication IDs. Tables are private, RLS-enabled and revoked from application roles; narrow security-definer RPCs supply access with an empty search path. This is a balanced transfer ledger with cached balances, not a general-purpose accounting or event-sourcing platform. [Current custody evidence](evidence/g1-signed-bytes-2026-09-05.md) separates implemented controls from signer/recovery release gates.

The database can validate a complete ranking of entrants but cannot prove that ranking is deserved. An authorized service caller remains capable of submitting a false result or falsely recording a deposit. Internal reconciliation detects balance/transfer, receipt-ownership, pool-funding, terminal distribution and withdrawal-reservation inconsistencies; it does not prove treasury solvency, fair play or correct external evidence. The [allocation contract](evidence/g1-battle-allocations-2026-09-05.md) shares exact payout/refund arithmetic across execution and verification and derives private prize/no-prize/refund and net gain/loss receipts from existing immutable records. The [receipt/treasury pass](evidence/g1-receipts-treasury-2026-09-05.md) integrates those receipts into the wallet, validates the API/browser DTO, invalidates stale account requests and supplies read-only comparisons of all recorded SOL funds against two finalized chain observations. A matching observation does not authorize spending or prove custody readiness.

## Recommended target: a modular monolith

Keep one Next application and one Supabase database. Extract boundaries incrementally when touching the selected release loop, not as a directory-wide rewrite:

| Module | Owns | Must not own |
| --- | --- | --- |
| Identity | Session resolution, identity/provider mapping | Balance mutations or automatic identity merging |
| Competition | Entry lifecycle, submissions, versioned rules, authoritative result evidence | Browser-provided winner truth or payment arithmetic |
| Finance | Amounts, accounts, immutable postings, settlement and refund invariants | Rendering, gameplay scoring or RPC network calls inside SQL |
| Chain adapter (later) | Network binding, finalized evidence, signing/rebroadcast/reconciliation | Creating unfunded internal balances on client instruction |
| Presentation | Intent, pending/error/retry states, authoritative read models | Independent balances, clocks or winning results treated as truth |

For new work, use small feature modules (for example `src/features/competition`) with server-only orchestration, explicit schemas and UI adapters. Existing SQL remains the transactional finance authority. Generate database types from the migration schema; share typed contracts, not service credentials. Use the current RPC read models until measured query requirements justify changing them. Do not introduce a second writable balance store, generic repository framework, GraphQL layer, Kafka, Redis or microservices by default.

The first authoritative competition slice needs durable submissions/actions, authenticated eligibility, a rules version, server-controlled deadlines, deterministic tie/no-show handling and reproducible result evidence. Store the finalized result and its evidence reference before settlement. Reconcile an interrupted result-to-settlement handoff with the same battle/result identity. The existing settlement RPC is retry-safe for identical rankings; there is no implemented durable gameplay handoff yet.

## Reliability and ergonomics

Treat command acknowledgement as “recorded,” not “game completed” or “SOL sent.” A timed-out client reads the current operation and retries the same intent. Database locks serialize admission/settlement; benchmark hot battles before increasing capacity. Isolate long-running custody execution from web requests only when custody is actually in scope.

Adopt familiar reliability patterns without copying another product's feature set: Stripe documents request idempotency and parameter matching; our durable business keys are similar in purpose but do not implement Stripe's exact response-cache semantics. AWS documents the transactional outbox and idempotent consumers; our withdrawal records are a foundation, not a completed delivery service. [Stripe](https://docs.stripe.com/api/idempotent_requests), [AWS](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html).

Use ordinary database transactions for local consistency and an explicit durable handoff only across external boundaries. Split a service only after a measured scaling, security-isolation or independent deployment need, with an owner and recovery model. A future treasury signer is a security-isolation candidate; the whole app does not need to become distributed to support it.
