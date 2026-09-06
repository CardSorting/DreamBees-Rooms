# Rolling hardening roadmap

Baseline: 2026-09-05. Next review: 2026-09-12, or immediately after a security finding, economic-policy change or gate completion. Horizons are dependency-driven, not delivery-date promises. All work below is proposed/pending unless a linked evidence record establishes completion.

## Operating rhythm

Review weekly. Assign named people to the owner roles, pick the next smallest outcome, attach verification evidence, and remove obsolete work. Use the [scope admission rule](release-scope.md); a deferred feature is not an automatic future commitment. Keep one product slice and one hardening task active at most, fewer for a solo maintainer. Security incidents interrupt this limit.

| Horizon / gate | Ordered outcome | Accountable role | Done when |
| --- | --- | --- | --- |
| NOW / G0: honest boundary | Approve credits-only beta or practice-only fallback; select one format; inventory and isolate excluded routes and fake balances. | Product + engineering | Signed scope decision; every exposed route has real/demo/excluded classification; no real-entry/simulated-result path. Closes A07 and scopes A01. |
| NOW / G1: repeatable safety | Finish lint and reproduce the isolated authorization, ledger, wallet browser and concurrency checks in hosted CI; rehearse database restore. | Engineering | Fresh clone CI runs without production credentials; failure tests are repeatable and dev startup does not terminate unrelated services. Closes A08/A13, relevant A12. Can proceed alongside G0. |
| NEXT / G2: one real loop | Implement authoritative rules/submissions/result evidence for selected format, then connect existing entry and settlement. Add cancellation/no-show policy and restart recovery. | Engineering; product owns judging rules | Two distinct real accounts complete one battle; restart/retry cannot change result or double debit; cancellation refunds reconcile. Closes A01. Depends on G0/G1. |
| NEXT / G3: controlled beta | Complete auth/CAPTCHA/origin configuration, application abuse limits, operator audit, failure telemetry and restore drill; test accessibility/recovery of the chosen loop. | Release owner + operations | All beta checks in [readiness](release-readiness.md) have dated artifacts and an owner; unresolved P1 issues block release. Closes A05/A06/A09/A10; A11 findings triaged. Depends on G1/G2. |
| LATER / G4: learn, do not expand by default | Observe completion, support burden, repeated participation and reconciliation; remove unused surfaces; improve the largest measured friction. (Completed: ADR 0007 client-side simulated derivatives engine permanently purged). | Product + engineering | Beta review records evidence and one bounded next outcome. No new mode/asset justified solely by existing prototype code. |
| CONDITIONAL / S1: devnet custody | Only after explicit approval: independent financial controls, restricted signer/worker, finalized deposit and withdrawal processing, expiry recovery, treasury reconciliation. | Security/operations + engineering | A02–A04 closed in devnet, crash/rebroadcast/reconciliation drills pass; no mainnet keys in beta stack. Not on the critical path to G3. |
| CONDITIONAL / S2: real-value release | Review economic terms, custody responsibilities, eligible audience/jurisdictions, fee disclosures and operational limits with qualified reviewers; limited activation only after separate approval. | Product + release/security owners | Separate release decision, external review and real-value gates pass. A functioning devnet demo does not satisfy S2. |

## Next three concrete work items

1. **G0 route manifest and scope approval:** list each route, linked navigation/metadata, actual data source and release classification. Include ranked nested routes and legacy modal entry points. Deliver a removal/gating change, not a redesign.
2. **G1 reproducible verification:** the latest [receipt/treasury pass](evidence/g1-receipts-treasury-2026-09-05.md) integrates private entry receipts, bounds and validates the wallet DTO, removes stale account data on identity changes, and adds a read-only two-provider treasury comparison against all recorded funds. Local checks pass: 78 JavaScript tests, 11 SQL suites, actual SQL-to-wallet contract validation, six desktop/mobile browser scenarios, upgrade/concurrency checks, typecheck and build. Migrations 001–011 are applied in production; postflight shows zero mismatches and inactive custody. The browser CI job is defined; hosted execution and application deployment remain unverified. Next: finish lint/hosted CI and rehearse backup restore. Custody still requires signer preparation binding expiry/fee authorization, isolated credentials and live provider/recovery drills. G1 remains open.
3. **G2 rules contract:** product selects the single existing battle concept; document accepted actions, deadline source, tie/no-show handling, evidence and cancellation before implementing a minimal server authority. Do not import browser random outcomes as settlement evidence.

G3 auth and deployment prerequisites can be prepared while G2 is built, but no launch before both pass. Custody work must not displace the credits-only core loop without an explicit scope change.

## Evidence and stop rules

At review, record: owner, audit IDs, artifact/PR, test command + environment, result, remaining risk and next review date. An unchecked item is not “mostly launched.” No named owner means not committed.

Stop new admission on any unexplained account, receipt, pool or asset mismatch, duplicate debit, unauthorized result or demonstrated abuse path; investigate before resuming. Custody separates admission, deposit-crediting, withdrawal-reservation and new-processing controls. A processing pause preserves reconciliation of signed jobs; active unsigned claims block cancellation. See [control semantics](evidence/g1-worker-witnesses-2026-09-05.md) and [readiness](release-readiness.md). The migrations are applied and verified; rehearsing an owned incident policy remains pending.

Proposed beta objectives: zero cross-user access or duplicate financial effects in adversarial tests; zero unexplained reconciliation mismatches; every terminal battle traceable to result or refund evidence. Measure admission latency, auth failures and loop completion before setting expansion thresholds. Do not invent availability or growth claims from a successful build.
