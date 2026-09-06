# Withdrawal ownership, chain witnesses and migration preflight — 2026-09-05

Continues [receipt integrity](g1-receipt-integrity-2026-09-05.md). Scope: existing native SOL/SOL_DEVNET custody boundaries, A02/A04/A08/A10. Accountable role: security/operations with engineering; a named custody owner remains unassigned. Next review: 2026-09-12 or before any activation.

## Corrections

| Gap | Implemented control | Limit |
| --- | --- | --- |
| One RPC could supply all deposit evidence | The deposit command requires `SOLANA_RPC_URL` and `SOLANA_WITNESS_RPC_URL`. Both must independently pass genesis, finalized transfer, account, principal and balance checks and agree on slot/amount. Different HTTPS hosts required; no fallback to one witness. | Operators must verify provider/backend independence. Different DNS names do not establish independence. Two RPCs are corroboration, not a light client or treasury solvency proof. |
| Workers could select the same queued job and race signing/cancellation | Migration 008 adds atomic bounded claims using row locks and `SKIP LOCKED`, random claim tokens, wall-clock lease deadlines and an attempt counter. Old unfenced save/confirm RPCs and the batch read endpoint lose service-role access. | Leases fence database changes, not a malicious signer or an external network send. Persist before broadcast remains mandatory. |
| Expiry could occur while a confirmation waited for money accounts | The wrapper checks the token/deadline before and after posting; an expired lease rolls the entire confirmation back. Reclaiming produces a fresh token and retains the original signed bytes. | A live lease alone does not verify signed bytes or chain execution. The service role remains trusted for financial evidence. |
| Reservation pause did not independently stop new processing | Private custody configuration gains `processing_enabled=false`. New queued claims and first persistence require it. Signed jobs remain claimable/reconcilable while paused. Active unsigned claims cannot be cancelled. | Pausing cannot undo already persisted or broadcast transactions. An expired unsigned lease can be cancelled only because the worker protocol forbids broadcasting unpersisted bytes. |
| Worker batch payload exposed customer authentication IDs | Claim payloads omit `user_id`. The single-intent inspection RPC also omits claim tokens and signed bytes. Worker UUIDs label service processes, not customer identities. | Destination addresses remain necessary for processing; service credentials and claim tokens must stay outside clients/logs. Worker UUIDs are not authenticated human operator attribution. |
| No bounded inspection path for ambiguous signed jobs | The read-only withdrawal inspector checks two genesis hashes, historical signature statuses and finalized block heights. Only matching finalized native-transfer evidence for the reserved principal returns `confirmed`. Missing, failed or expired evidence cannot authorize refund/re-sign. | This is an evidence observer, not a complete recovery executor. It does not decode stored transaction bytes, bind their recent blockhash to the stored expiry, manage keys, broadcast or post confirmation. |

The implementation reuses the existing transfer verifier and bounded JSON transport, adds no service/dependency, and keeps one database outbox. The transport now permits four read-only Solana methods; its 64 KiB response cap and per-request 15-second deadline remain enforced.

## Verification

Local environment: Node.js 26.8.1, PostgreSQL 14.15, disposable Unix-socket clusters with TCP disabled. All chain evidence and signed bytes in tests are synthetic.

- 53 JavaScript tests pass, including two-host enforcement, witness lag/error/disagreement, reserved principal/status-slot matching, invalid status evidence, expiry boundary and fail-closed recovery classification.
- Eight SQL suites pass, including service privilege denial, disabled processing, claim bounds, active cancellation denial, expired/stale tokens, signed recovery while paused, immutable bytes, repeated confirmation and minimal inspection payloads.
- Concurrency tests pass for distinct simultaneous claims, persistence/pause in both lock orders, expiry while waiting on a withdrawal account, rollback of the terminal posting, and recovery under a new token with the same bytes. Prior pool/admission/identity races remain green.
- Synthetic migration-upgrade acceptance/refusal, typecheck and production build pass. Hosted CI, real devnet transactions and signer crash drills are not established by these checks.

## Production rollout and verification

**Migrations 005–008 were applied successfully to production through the reviewed CLI push.** The postflight at `2026-09-06T00:08:13.444Z` (September 5 in America/Denver) recorded all eight versions, empty finance activity, zero account/asset/receipt/pool mismatches, no pending withdrawals, no custody rows and both SOL entry flags disabled. Legacy worker service access and browser worker access were both zero. Captured aggregates and reviewed local file hashes: [before](finance-preflight-2026-09-05.json), [after, including operator probe](finance-postflight-2026-09-05.json).

The first read-only API receipt query returned `permission denied for function entry_receipt_valid`. That role can read tables but cannot execute the private validators. Permissions were preserved. A separate [operator postflight](../../supabase/verification/finance-postflight.sql), executed through `supabase db query --linked --project-ref axzraakrkwyhylkswylw --file supabase/verification/finance-postflight.sql`, asserts reconciliation, inactive custody and worker ACLs inside a PostgreSQL-enforced **READ ONLY** transaction. It returned `transaction_read_only=on` and all five counters zero. The preflight reports this required operator probe explicitly; it does not widen grants or automatically fall back to a privileged query endpoint.

The read-only Management API preflight on 2026-09-05 observed project `axzraakrkwyhylkswylw` at migrations 001–004, correcting the older documentation's 001–003 observation. Accounts, transfers, entries, deposits and withdrawals were all empty; account/asset mismatch counts were zero. CREDITS entry was enabled; SOL and SOL_DEVNET entry were disabled. Custody configuration did not yet exist. No customer records, addresses, signatures or secrets are included in the report.

`supabase db push --dry-run --skip-vault --linked --project-ref axzraakrkwyhylkswylw` succeeded and listed exactly 005–008, with no seed or role files. A dry run inventories pending migrations; it does not execute their SQL. The isolated suite applies the complete migration chain, including an empty finance baseline matching the observed production finance activity and synthetic historical upgrade cases. A backup restore rehearsal remains unverified.

The rollout applied these reviewed files in order:

1. 005: ownership, pool economics and asset/receipt constraints.
2. 006: treasury/network binding, custody switches and current wallet ownership.
3. 007: receipt/pool reconciliation and admission deadline/control locking.
4. 008: fenced withdrawal claims and service privilege contraction.

Each migration has a transaction, five-second lock timeout and 60-second statement timeout. Stop on any historical mismatch or timeout; do not bypass guards, repair migration history by assertion, or edit financial history. Earlier files may have committed if a later file fails: inspect actual history and forward-fix before retrying. Application/worker rollback must remain compatible with 008's revoked endpoints; restoring their grants is not a safe rollback.

Deployment command: `supabase db push --skip-vault --linked --project-ref axzraakrkwyhylkswylw --yes`, following the rollout approval request. It seeded no treasury, enabled no SOL, updated no Vault secrets, deployed no application and signed/sent no funds. Repeat verification with `node scripts/preflight-finance-migrations.mjs` and the operator postflight above. These probes assert this inactive deployment baseline; review their expectations before reusing them after separately approved activation. Separate reads are not one atomic snapshot, and recorded versions do not prove remote migration SQL matches local file hashes.

## Worker and recovery contract

Use `claim_sol_withdrawals(asset, worker_uuid, limit, lease_seconds)` with 1–20 jobs and a 15–300 second lease. Obtain a new claim after expiry; stale tokens cannot save, confirm or release. A live unsigned claim can be released, then cancelled through the dedicated RPC. Signed intents can never take the unsigned cancellation path. Confirmation retries remain idempotent while the original claim is live; after expiry or release, inspect `sol_withdrawal_status` to resolve an ambiguous successful response. Terminal intents are not claimed again.

`node --env-file=.env.local scripts/inspect-solana-withdrawal.mjs WITHDRAWAL_ID` obtains the immutable intent/configuration and reports evidence without changing its lease or financial state. `awaiting_finality` means wait and inspect again; `requires_reconciliation` means preserve the reservation and investigate. A finalized success observation still requires a live worker claim for the database confirmation. A slot is not a block height. A null historical status or a passed validity height is never proof of safe refund/replacement.

Remaining custody gates: isolated signer/key ownership and rotation, decoding/cryptographic verification of signed bytes against intent, blockhash/expiry binding, spend/fee limits, independent treasury/liability reconciliation, authenticated operator audit, deployment of two independently operated RPC sources, and devnet persistence/broadcast/crash/recovery drills. Processing stays disabled until these are reviewed. This pass does not close A02/A04 or authorize custody activation.

## Primary references

The existing durable-intent pattern follows [AWS transactional outbox guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html); worker claims use [PostgreSQL queue-oriented SKIP LOCKED semantics](https://www.postgresql.org/docs/14/sql-select.html). Evidence requests follow Solana's [historical signature status](https://solana.com/docs/rpc/http/getsignaturestatuses), [finalized block height](https://solana.com/docs/rpc/http/getblockheight), and [confirmation/expiry guidance](https://solana.com/developers/cookbook/transactions/confirmation). Production inspection uses [Supabase's read-only Management API](https://supabase.com/docs/reference/api/v1-read-only-query). These are implementation references, not certification or claims of product parity.
