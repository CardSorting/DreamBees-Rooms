# Transaction, pool and identity hardening — 2026-09-05

Accountable role: engineering with security/operations review; named release owner remains unassigned. Audit IDs: A03/A04 and G1 schema/identity coverage. Next review: 2026-09-12 or on a failed invariant. This is repository implementation and isolated verification, not a deployed migration, custody activation, independent security assessment or release approval.

## Findings and implemented corrections

| Finding | Consequence before this pass | Correction / evidence |
| --- | --- | --- |
| Asset, genesis and treasury supplied independently | A correctly verified devnet transfer could be labelled SOL by a misconfigured operator; recording RPC accepted any treasury. | [Migration 006](../../supabase/migrations/202609050006_bind_solana_custody.sql) binds each asset to its full genesis hash and one immutable treasury in private configuration. No rows ship. [Verifier](../../src/lib/solana-deposit.ts) independently checks asset/genesis agreement; [script](../../scripts/confirm-solana-deposit.mjs) reads the binding from the database and rejects conflicting legacy environment values. |
| Identity enforced only in the script; withdrawal destination relied on deposit history | A privileged caller could assign a deposit to an unrelated user; an unlinked wallet remained eligible for new withdrawals. | New deposit and withdrawal commands require the current `auth.identities` Web3 provider key and hold a share lock until commit. Withdrawals also retain the prior same-user/same-asset deposit requirement. Cross-user, spoofed subject, unlink and direct-RPC tests pass. |
| Entries and withdrawals shared a switch | Stopping new battle entries also prevented new withdrawals. | Independent `deposits_enabled` and `withdrawals_enabled`, both default false. `entry_enabled` only controls entries. Accepted retries return the original receipt while a control is paused; new effects are rejected. |
| Regex/type assertions stood in for transaction validation | Invalid decoded identifier lengths, malformed RPC data or inconsistent balance metadata were not rejected explicitly. | Shared exact-width base58 validation; guarded runtime structure, signer/account uniqueness, supported transaction version, safe integer amounts/balances, and exact per-account lamport deltas including fees. Finalized successful native transfers only. |
| Pool/account relationships depended on helper discipline | Privileged maintenance could repoint draft pools or mislabel transfer/award assets; funded draft economics could change. | [Migration 005](../../supabase/migrations/202609050005_enforce_pool_account_contracts.sql) adds composite foreign keys for account assets and receipt amounts, canonical user account references, immutable account/pool identity, one-dimensional positive prize shares totalling 10,000, and funded-pool rule locking. |
| Bonus retry checked lifecycle before existing success | A lost response followed by opening/cancellation returned an error for already successful funding. | Identical funding intent returns successfully across lifecycle changes; conflicting payload or new post-draft funding is rejected. No changed payout arithmetic. |
| Withdrawal integrity relied on RPC sequencing | Direct maintenance could rewrite a reservation or regress its state. | Immutable withdrawal intent and signed evidence, legal transition guard, and complete evidence constraints for signed/confirmed rows. Transaction-byte decoding and chain confirmation still belong to the future restricted worker. |

The database still trusts privileged deposit callers to provide truthful finalized chain evidence. Configuration and ownership checks reduce mistakes and assignment abuse; they cannot prove that a service caller actually consulted Solana. A compromised service key can still falsely credit a verified wallet or submit false competition results. A04 remains open.

## Verification

Environment: macOS, Node.js 26.8.1, PostgreSQL 14.15, new disposable clusters with TCP disabled. No application credentials are read by the test runner. PostgreSQL required execution outside the filesystem sandbox for shared-memory initialization. The initial migration syntax error was corrected before the passing run.

- `node --test scripts/test-money.mjs scripts/test-entry-request.mjs scripts/test-solana.mjs`: 38 passing tests. Includes base58 boundary/property checks, cross-user identity mapping, wrong network, malformed/null transaction evidence, CPI/extra-program rejection, integer precision, fee payer and treasury deltas.
- `npm run test:ledger`: five SQL suites pass, including [custody contracts](../../supabase/tests/custody-contracts.sql) and [pool contracts](../../supabase/tests/pool-contracts.sql). All migrations apply to a fresh cluster. Existing conservation, settlement, refund, authorization and null-input checks continue to pass.
- [Concurrency suite](../../scripts/test-ledger-concurrency.mjs): existing overspend, duplicate entry, capacity and both settle/cancel orderings pass. New duplicate-deposit and withdrawal-overspend/retry cases pass. Withdrawal/pause and withdrawal/identity-unlink tests observe real lock waiters in both orderings. Only requests preceding the pause/unlink can reserve; balances and transfer history reconcile afterward.
- `npm run typecheck` and `npm run build`: pass. The build reads local application configuration; this does not verify deployed Auth, PostgREST or chain behavior.

Internal reconciliation reports zero account mismatches and zero unbalanced assets after the races. No funds were sent; signatures and identity rows are fixtures. The minimal Auth bootstrap models the provider-key contract, not SIWS verification or hosted identity linking. Hosted CI, a restore/upgrade rehearsal against an isolated production-shaped snapshot, browser authentication and real devnet evidence remain outstanding.

## Apply and operate

Apply pending migrations in order, including 004 if missing, with the updated verifier script. These migrations intentionally abort on inconsistent historical data; investigate and reconcile instead of disabling constraints or rewriting financial history. No existing custody row is inferred from environment variables or enabled automatically. Do not enable a control merely to make a smoke test pass.

For a separately approved custody environment, provision `finance.solana_custody` through reviewed database administration with the asset, full genesis hash and treasury. Table writes are unavailable to browser and service roles. No generic configuration-write RPC or new admin surface is introduced. The service-only `solana_custody_config(asset)` exposes the binding to the operator script. Network reset/treasury rotation requires a separately reviewed migration and reconciliation.

To pause new entries use `finance.assets.entry_enabled`; to pause new deposit credits or withdrawal reservations use their respective custody controls. Configuration updates wait for commands already holding share locks. After a pause commits, later commands cannot produce new effects. Identical receipt retries remain readable, and a withdrawal pause does not cancel reservations or stop a future worker from processing existing jobs. Worker broadcast/signing controls and operational incident ownership are separate unfinished work.

The prior script's treasury/genesis environment variables are no longer authoritative. If still supplied, they must match the database. RPC transport requires HTTPS and rejects redirects. The verifier remains deliberately restrictive: additional programs, missing evidence, unsafe JSON balance integers or a treasury acting as signer/fee payer require investigation, not a silent fallback.

## Design basis and remaining gate work

This applies established patterns within the current monolith:

- Durable request keys with original-parameter matching, analogous to [Stripe's idempotent requests](https://docs.stripe.com/api/idempotent_requests). These ledger receipts are permanent business records, not Stripe's timed response cache.
- Provider-owned identity after signature validation, consistent with [Supabase Web3 authentication](https://supabase.com/docs/guides/auth/auth-web3) and its [Web3 subject construction](https://github.com/supabase/auth/blob/master/internal/api/web3.go). Addresses are case-sensitive; no automatic account merge or ownership inferred from editable metadata.
- Requested finality and verified balance metadata follow [Solana getTransaction](https://solana.com/docs/rpc/http/gettransaction) and [RPC JSON structures](https://solana.com/docs/rpc/json-structures). Full genesis bindings are documented in [Solana's genesis source](https://github.com/solana-labs/solana/blob/master/sdk/src/genesis_config.rs); a cluster reset must fail closed until reviewed.

G1 remains open for hosted CI, browser fixtures and working lint. A03 has local independent-control and race evidence, but deployed configuration/incident procedures remain unverified. A02/A04 remain open for isolated signing, leases, persisted-byte validation, finality/expiry recovery, treasury reconciliation and least-privilege operator attribution. G0/G2 still require an approved single format and authoritative result evidence. This pass adds no modes, assets, conversion, custody worker or product surfaces.
