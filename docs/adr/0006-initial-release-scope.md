# ADR 0006: Ship one authoritative loop, not the prototype's full surface

Date: 2026-09-05. Status: Proposed. Owner: product/release owner.

## Context and decision

The prototype exposes more categories than the backend can faithfully operate. The limiting dependency is authoritative competition, not additional wallet methods or navigation.

Recommend one credits-only closed-beta loop: sign in → understand one battle's terms → enter → participate → receive an evidenced result/refund → inspect matching credit history. Use operator-issued non-purchasable/non-redeemable test credits, no platform fees and no monetary prizes, subject to explicit terms approval. If this cannot be made authoritative, ship a labeled practice preview with real entry disabled.

Keep native Solana sign-in separate from SOL payment activation. Exclude the adjacent betting, market, staking, social/audio expansion and extra battle-mode surfaces listed in [release scope](../release-scope.md). Enforce exclusions on deep links and metadata as well as navigation. Existing implementation breadth does not expand the release promise.

## Alternatives

Shipping every route would multiply unsupported expectations and safety obligations. Leading with SOL would put custody/operational dependencies ahead of testing whether the core loop is useful. A complete frontend rewrite would postpone the same product question. All are rejected for the recommended first release.

## Consequences and verification

Some existing code becomes preview-only or unreachable. This is intentional scope control, not permission for an indiscriminate deletion. Favor progressive disclosure, clear operation states and consistent error recovery over additional feature surfaces. Do not silently turn real-value requirements into promises about credits.

Approval requires a selected format, rules/evidence owner, supported audience, credit terms and the [release gates](../release-readiness.md). Every addition must pass the scope filter and displace another planned feature unless it fixes safety/correctness. Revisit only after observed beta completion/support/retention evidence or an explicit product strategy change; record the successor decision.
