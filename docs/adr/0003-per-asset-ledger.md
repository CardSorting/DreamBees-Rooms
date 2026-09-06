# ADR 0003: Integer, asset-isolated balanced transfers

Date: 2026-09-05. Status: Recorded implementation. Owner: finance/backend maintainer.

## Context and decision

Credits and SOL are not interchangeable amounts. Store CREDITS in whole units and SOL/SOL_DEVNET in lamports using PostgreSQL bigint. Transport amounts as decimal strings and format with BigInt; no floating-point arithmetic or automatic exchange rate conversion.

Every financial operation posts equal debit/credit effects within one asset, preserving immutable transfer history and updating cached balances atomically. Non-clearing accounts cannot be negative. Clearing accounts represent credit issuance or external-chain offsets, not evidence of real backing.

[Migration 007](../../supabase/migrations/202609050007_validate_financial_receipts.sql) additionally binds financial receipts to posting ownership and reconciles pool funding and withdrawal reservations. Admission uses wall-clock deadlines after lock waits; unreconciled pools block new funding, entry and terminal payout/refund commands. See [regression and upgrade evidence](../evidence/g1-receipt-integrity-2026-09-05.md).

Use stable business keys and database locking. One user has one entry per battle; same-asset retries return the existing entry, not another debit. Deposits bind a unique signature to the recorded transfer fields. Settlement accepts identical final rankings on retry and rejects conflicting results. Not every lifecycle command is retry-idempotent: opening/locking twice can return a state error, and a retry of an old entry does not prove the battle is still open.

[Migration 010](../../supabase/migrations/202609050010_reconcile_battle_allocations.sql) shares one allocation calculator across settlement, cancellation and receipt checks. It reconciles the exact ranking, required awards and every outgoing pool transfer, including fees and sponsor returns. Terminal pools reject further transfers; terminal retries revalidate integrity. Exact numeric integer quotients prevent division rounding before truncation at large amounts. The authenticated wallet response derives each entrant's prize/no-prize/refund and independent net gain/loss from existing immutable records. See [allocation evidence and recovery pathways](../evidence/g1-battle-allocations-2026-09-05.md).

## Alternatives

Reject floating-point balances, separate client-side balances, cross-asset pooling and manual balance edits. Defer a general event-sourcing/accounting platform: append-only financial postings are sufficient for this domain, not a mandate to event-source all product state.

## Consequences and verification

Atomic SQL protects local consistency but creates hot-row contention under heavy admission. Benchmark before raising limits. Immutable postings require compensating operations rather than deleting history. The service role remains powerful; no ledger design substitutes for protected operators.

Evidence: [migration 001](../../supabase/migrations/202609050001_wallet_battle_ledger.sql), [reconciliation in 002](../../supabase/migrations/202609050002_withdrawal_outbox.sql), [SQL tests](../../supabase/tests/ledger.sql), [concurrency test](../../scripts/test-ledger-concurrency.mjs). Require invariant, overflow/boundary, conflict, rollback and concurrency coverage in isolated CI. Reconciliation must separately compare internal balances to external custody before real SOL.

Stripe's idempotent API is a useful retry-safety analogue, not identical semantics: this implementation uses persistent domain identities rather than Stripe's status/body cache. [Stripe reference](https://docs.stripe.com/api/idempotent_requests).

Revisit for another asset only after precision, funding, network, ownership and reconciliation rules are approved; never add a ticker as a UI-only change.
