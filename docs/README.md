# Project documentation

Reviewed: 2026-09-05. These documents describe the current working tree, including uncommitted backend work. They are not a production certification. Configuration observations from the preceding implementation session are dated evidence, not continuous monitoring; this documentation pass did not change or re-query production.

## Read in this order

| Document | Owns |
| --- | --- |
| [Architecture](architecture.md) | Current boundaries, source map, recommended structure |
| [Release scope](release-scope.md) | Initial-release contract, exclusions, change admission |
| [Audit](audit-2026-09-05.md) | Evidence-backed gaps and closure conditions |
| [Rolling roadmap](roadmap.md) | Ordering, accountable roles, next review and exit gates |
| [ADRs](adr/README.md) | Decision context, alternatives, consequences and status |
| [Release readiness](release-readiness.md) | Test limitations, launch gates and operational response |
| [Supabase setup](supabase-setup.md) | Environment and authentication integration |
| [Wallet and battle backend](wallet-and-battle-backend.md) | Detailed implemented ledger/payout/custody mechanics |

## Status vocabulary and maintenance

**Implemented** means supported by repository code, not automatically deployed or tested end to end. **Observed** means a dated check. **Proposed** requires an explicit owner decision. **Gated** means unavailable until stated conditions pass. **Demo** means browser-local or fabricated behavior and must never authorize money movement.

The roadmap owns priorities; the audit owns evidence; ADRs own decisions. Avoid duplicating those lists elsewhere. Every scope-changing PR should update the relevant decision and roadmap row, or explicitly state why neither changes. Every weekly review should update evidence, owners and the next smallest deliverable, not accumulate another wish list. Keep old ADRs and mark them superseded when policy changes.

Owner roles below are responsibilities to assign, not claims that a staffed team exists. One person may hold multiple roles, but product/release approval and operational accountability must be explicit before launch.
