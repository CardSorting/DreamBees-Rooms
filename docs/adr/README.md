# Architecture decision records

All records dated 2026-09-05. **Recorded implementation** documents an observed technical choice without implying formal product approval or production readiness. **Proposed** requires explicit approval before becoming release policy. Future states: Accepted, Superseded (link successor), Rejected.

| ADR | Status | Decision |
| --- | --- | --- |
| [0001](0001-modular-monolith.md) | Proposed | Keep Next + Supabase; introduce domain boundaries incrementally |
| [0002](0002-identity-and-authority.md) | Recorded implementation | Supabase identity and database-authorized commands |
| [0003](0003-per-asset-ledger.md) | Recorded implementation | Integer per-asset balanced transfers and durable idempotency |
| [0004](0004-prize-classes.md) | Recorded implementation; activation policy unapproved | Same-asset prize classes and pre-funded bonuses |
| [0005](0005-solana-custody-boundary.md) | Recorded scaffold; operations proposed | Finalized deposits, withdrawal outbox and gated custody |
| [0006](0006-initial-release-scope.md) | Proposed | One credits-only authoritative loop; no feature expansion |
| [0007](0007-deprecate-and-purge-derivatives-engine.md) | Implemented and accepted | Decommission and purge client-side simulated derivatives trading engine |

For a new consequential decision, add a numbered record with date, status, owner role, context, decision, rejected alternatives, consequences, evidence and revisit trigger. Do not rewrite an old accepted decision to conceal a reversal. Link it to the audit and roadmap instead of duplicating their priority lists.
