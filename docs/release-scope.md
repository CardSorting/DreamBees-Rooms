# Initial release contract and anti-bloat policy

Status: **Proposed**, pending product-owner approval. This document does not enable features or change economics. See [ADR 0006](adr/0006-initial-release-scope.md).

## One release promise

An invited creator can sign in, find one supported creative battle format, understand its rules and credit cost, enter once, complete it, and see a trustworthy result and matching credit history. An operator can investigate or cancel an unresolved battle without editing balances manually.

Recommend a **credits-only closed beta** using operator-issued, non-purchasable, non-redeemable test credits, zero platform fees and no monetary prizes. These are proposed launch constraints, not assertions of legal exemption or currently enforced credit terms. Confirm the product terms and enforce the restrictions before using this label. The existing schema supports other configurations; configuration must match the chosen release contract.

If authoritative gameplay cannot meet the gates, release only an explicitly labeled practice preview with ledger-backed entry disabled. Do not present a real entry debit next to a simulated match as a completed competition product.

## Scope budget

| Keep for the first release | Condition |
| --- | --- |
| Account sign-in/sign-out | Existing email and installed-wallet sign-in; no automatic account merge |
| One room discovery path and one battle format | Reuse the current room/competition concept; product owner selects the format before engine work |
| Credits balance and activity | Exact amounts, no fabricated USD equivalents; no purchase/transfer/redemption controls |
| Entry, result, cancellation/refund | Durable and authoritative; understandable rules before commitment |
| Minimal operator operations | Reviewed scripts are sufficient; no new admin dashboard required |
| Essential safety/support | Abuse controls, recovery path, release telemetry, explicit practice labels |

Defer SOL deposits/withdrawals and mixed-asset battles; sportsbook, betting and predictions; staking/yield, trading, token issuance and fiat purchases; live audio and expanded chat/presence; new social graphs, achievements, prestige economies and referral rewards; multiple ranked/freestyle/theme modes; generation-provider expansion and a general marketplace. Existing routes are not commitments to support those features. Do not expand the generation engine unless the single selected battle format cannot work without it.

Remove or gate excluded surfaces from navigation, deep links, APIs and search metadata together. This work is not implemented by these docs. Keep demos in an explicitly marked preview environment; do not merely hide a sidebar item while retaining a misleading public route. Preserve code until dependencies are understood, then delete unreachable prototype paths in focused changes. As recorded in [ADR 0007](adr/0007-deprecate-and-purge-derivatives-engine.md), the client-side simulated derivatives trading engine (`derivativesManager.ts`, token catalog, bonding curves, mock coins) has been formally purged and decommissioned.

## Feature admission rule

Every proposed addition must answer:

1. Which step in the release promise is blocked, and what observed user evidence shows it?
2. Can copy, removal, an existing primitive or an operator procedure solve it?
3. What is the smallest change, its owner, operating cost and failure/recovery behavior?
4. What acceptance test proves it worked, and what signal would make us remove it?
5. Which planned item leaves scope to keep capacity fixed?

If it does not close a release gate or repair a measured failure in the core loop, park it outside the committed roadmap. “Famous apps have it” and “the schema supports it” are not admission criteria. Security/correctness fixes do not need a feature trade, but still need a bounded change and verification.

Keep at most one active product slice and one active hardening task per available delivery team; for a solo maintainer, finish one primary task before starting another. No new top-level navigation category, asset, battle format or paid behavior without a revised scope decision. No added package/service without a named use, maintenance owner and rejected simpler alternative.

## Unresolved decisions, with recommended defaults

Product owner must approve the beta contract, one battle format, judging/tie/no-show rules, supported audience and credit terms. Engineering must identify who is authorized to finalize results. Recommended default is one CREDITS pool, no bonus campaign and no fee. If changing that default, decide minimum eligible entrants, cancellation deadlines and prize disclosure before opening a battle; do not choose them after entries arrive.

Judge success by users completing the selected loop without assistance, accurate settlement/refunds, and repeat participation—not route count, animation count or number of payment methods. Establish cohort size and target completion rate at beta approval rather than inventing traction from demo activity.
