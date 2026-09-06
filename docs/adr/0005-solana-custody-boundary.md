# ADR 0005: Finalized evidence and a withdrawal outbox

Date: 2026-09-05. Status: Outbox and claim controls deployed; signer/operational design proposed. Owner: security/operations lead.

## Context and decision

The implementation models off-chain internal balances backed by a treasury, not on-chain escrow or a non-custodial game program. Keep SOL and SOL_DEVNET separate and inactive for entries until operational gates pass. SIWS may be available without enabling custody.

The deposit adapter verifies the asset-bound genesis/network, finalized successful transaction, sender signer, treasury recipient, allowed instructions, exact safe integer amount and per-account balance deltas before a trusted recording RPC. [Migration 006](../../supabase/migrations/202609050006_bind_solana_custody.sql) adds private immutable custody bindings, independent deposit/withdrawal controls, and current provider-owned wallet checks held against concurrent unlinking. No configuration rows or enabled controls ship. The RPC itself trusts privileged callers; chain verification is not enforced inside PostgreSQL.

Withdrawal requests reserve internal funds and create a durable job in the same transaction. Persist signed transaction bytes/signature before broadcast; retries must use the same bytes. Confirm internal completion only after verified finality. Migration 008 adds expiring worker claims, fresh tokens on reclaim, a separate processing switch and removal of the old service-role bypasses. Unsigned jobs with no active claim can be refunded; signed jobs require reconciliation. The deposit command now requires two agreeing RPC witnesses. The outgoing validator now checks decoded native-transfer intent and the real Ed25519 signature. The persistence adapter validates both chain witnesses; recovery requires their transaction bytes to match the database-generated digest. These tools cannot refund/re-sign. See [signed-byte evidence](../evidence/g1-signed-bytes-2026-09-05.md).

## Alternatives

Reject sending funds inside a web request and then attempting a best-effort balance update. Reject constructing a fresh transaction after an ambiguous broadcast timeout. Defer a bespoke on-chain escrow program: it is a different architecture requiring its own security review, not an incremental flag on this scaffold.

## Consequences and verification

The outbox protects intent durability, not guaranteed delivery or general exactly-once chain execution. Admission/deposit/withdrawal controls and worker claims have local race evidence. Lease tokens fence database writes; they cannot constrain an external signer. Before activation, verify deployed control/incident semantics, independently operated RPC sources, isolated signing/verification credentials, independently recorded blockhash/expiry authorization, treasury/liability reconciliation, spend/fee limits and owned recovery execution. Devnet crash tests must cover failures before persistence, after persistence, after broadcast and after finality before DB confirmation.

Evidence: [verifier](../../src/lib/solana-deposit.ts), [confirmation script](../../scripts/confirm-solana-deposit.mjs), [outbox migration](../../supabase/migrations/202609050002_withdrawal_outbox.sql). The same persist-intent/idempotent-consumer principle appears in [AWS's outbox guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html); this is a design analogy, not an AWS deployment requirement.

Revisit before mainnet activation, changing treasury/network, accepting additional transfer instruction types or allowing withdrawal destinations beyond previously verified deposit senders. Do not interpret application build success as custody readiness.
