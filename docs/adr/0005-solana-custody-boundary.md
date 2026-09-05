# ADR 0005: Finalized evidence and a withdrawal outbox

Date: 2026-09-05. Status: Recorded scaffold; worker/operational design proposed. Owner: security/operations lead.

## Context and decision

The implementation models off-chain internal balances backed by a treasury, not on-chain escrow or a non-custodial game program. Keep SOL and SOL_DEVNET separate and inactive for entries until operational gates pass. SIWS may be available without enabling custody.

The deposit adapter verifies the expected genesis/network, finalized successful transaction, sender signer, treasury recipient, allowed instructions and exact safe integer amount before a trusted recording RPC. The RPC itself trusts privileged callers; chain verification is not enforced inside PostgreSQL.

Withdrawal requests reserve internal funds and create a durable job in the same transaction. Persist signed transaction bytes/signature before broadcast; retries must use the same bytes. Confirm internal completion only after verified finality. Unsigned jobs can be refunded; signed jobs require reconciliation, not a blind cancel/re-sign. A worker, leasing, transaction decoding checks and expiry recovery are not implemented.

## Alternatives

Reject sending funds inside a web request and then attempting a best-effort balance update. Reject constructing a fresh transaction after an ambiguous broadcast timeout. Defer a bespoke on-chain escrow program: it is a different architecture requiring its own security review, not an incremental flag on this scaffold.

## Consequences and verification

The outbox protects intent durability, not guaranteed delivery or general exactly-once chain execution. Before activation, implement independent admission/withdrawal controls, isolated signing credentials, lease/recovery ownership, treasury/liability reconciliation, spend/fee limits and signed-but-expired recovery. Devnet crash tests must cover failures before persistence, after persistence, after broadcast and after finality before DB confirmation.

Evidence: [verifier](../../src/lib/solana-deposit.ts), [confirmation script](../../scripts/confirm-solana-deposit.mjs), [outbox migration](../../supabase/migrations/202609050002_withdrawal_outbox.sql). The same persist-intent/idempotent-consumer principle appears in [AWS's outbox guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html); this is a design analogy, not an AWS deployment requirement.

Revisit before mainnet activation, changing treasury/network, accepting additional transfer instruction types or allowing withdrawal destinations beyond previously verified deposit senders. Do not interpret application build success as custody readiness.
