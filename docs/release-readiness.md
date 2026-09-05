# Release verification and operating gates

Reviewed: 2026-09-05. This is a checklist to satisfy, not a launch approval. [Roadmap](roadmap.md) owns sequence; [audit](audit-2026-09-05.md) owns findings.

## Evidence already available and its limits

The preceding implementation session reported successful typecheck/build, HTTP smoke tests, money/verifier tests, rollback SQL tests and local concurrent overspend/retry tests. Browser checks used temporary scripts with mocked wallet cancellation/API states. Those observations do not prove successful real-wallet SIWS, production mail delivery, CAPTCHA enforcement, authoritative gameplay or on-chain payouts.

That session also observed all three finance migrations recorded in the linked project, zero entries, zero account mismatches/unbalanced assets/pending withdrawals, Solana auth enabled and Web3 rate limited to 10 per five minutes per IP. SOL and SOL_DEVNET entry assets were disabled. No production-state checks were rerun during this documentation pass; operators must verify again before any release. Production SMTP, canonical Site URL and CAPTCHA remained incomplete/unverified.

## Available local checks

```sh
npm run typecheck
npm run build
node --test scripts/test-money.mjs
npm test
```

For HTTP smoke tests, start the built app in a separate terminal:

```sh
npm run start -- --port 3100
```

Then:

```sh
TEST_BASE_URL=http://localhost:3100 node --test scripts/test-supabase.mjs
```

`npm test` runs money/verifier and entry-request stream tests plus the [disposable ledger runner](../scripts/test-ledger.mjs). Prerequisites: Node.js 24+, PostgreSQL 14+ tools (`initdb`, `pg_ctl`, `psql`) on PATH, and a non-root Unix user. `TEST_PG_BIN` optionally selects the PostgreSQL binary directory. No application environment file or production credentials are needed. The runner creates a new cluster with TCP disabled, bootstraps minimal auth roles/functions, applies all migrations in filename order, runs rollback/authorization/invalid-intent/concurrency fixtures, then stops and removes the cluster. It ignores inherited PostgreSQL connection settings and accepts no external database URL.

Use the runner rather than invoking [concurrency fixtures](../scripts/test-ledger-concurrency.mjs) directly: those fixtures commit data. Never aim fixture SQL at the linked live project. [CI](../.github/workflows/ledger.yml) now runs this suite and typecheck; a hosted CI run remains unverified. See [dated local evidence](evidence/g1-ledger-2026-09-05.md). No browser harness is checked in yet; `npm run lint` remains stale. These checks do not close G1 or prove hosted authentication behavior.

## Credits beta gate — all required

- [ ] Product owner accepts the release contract and selects one format, credit terms, rules/ties/no-shows, cancellation policy and eligible audience.
- [ ] Real/demo/excluded route inventory enforced, including deep links, modal paths and metadata; no fabricated financial claims in the release loop.
- [ ] CI reproduces migrations and tests in a disposable database. Direct RPC cross-user/privilege denial, invalid/null/boundary inputs, duplicate/conflicting intents, capacity, overspend, settlement/cancellation races and rollback pass.
- [ ] Two real test accounts complete the selected authoritative loop; durable result evidence survives restart and repeated settlement; unresolved competition can be safely cancelled/refunded.
- [ ] Real email and supported installed-wallet sign-in, expiry, cancellation, sign-out, cookie refresh, no-store headers and auth-outage recovery pass. Linking remains explicitly unsupported.
- [ ] Production canonical Site URL/allowlist, mail delivery and client/server CAPTCHA configuration verified together. Abuse tests exercise auth and direct financial RPC paths; body limits apply before full allocation.
- [ ] Keyboard/mobile/reduced-motion and loading/empty/failed/retry states pass for the selected loop. External content sinks and effect/listener cleanup reviewed before enabling user-generated inputs.
- [ ] Privileged operators have assigned identities/procedures, secret handling and durable audit evidence. Logs correlate request, battle and operation IDs without storing JWTs, email-link codes, keys or unnecessary personal data.
- [ ] Monitoring detects failed/aged settlements, auth/provider outages and reconciliation mismatches. A named responder and user support path exist.
- [ ] Backup restored to an isolated environment; balances/history reconcile. Migration and app rollback compatibility tested; release evidence identifies artifact, environment, time and approver.

## Additional SOL gates — not required to ship the proposed beta

Do not expose funding instructions or enable assets merely to test the UI. First close A02–A04, then demonstrate devnet deposits and withdrawals with real signatures, wrong-network/recipient/signer rejection, duplicate processing, worker crashes, expiry and ambiguous broadcast recovery. Configure treasury and network binding, isolated signing, fee/spend limits and independently reconciled custody assets/liabilities. Separate stopping entries from stopping withdrawals and define both incident policies.

Before any real-value release, obtain explicit product/security/operations approval and qualified review of the proposed custody, contest and payment model for the intended audience and jurisdictions. This document does not determine legal classification. Fees, dispute/recovery policy and service responsibilities must be disclosed and operable. Mainnet activation is a separate release, not the default “next task.”

## Minimum operational response

For unexplained ledger mismatch, unauthorized result or duplicate debit: stop new admission through a reviewed control, preserve operation IDs/result evidence/logs, alert the named responder and reconcile before resuming. Do not delete transfers or overwrite balances. Cancel only eligible unsettled battles through the trusted cancellation routine; a settled result requires investigation and a reviewed compensating process, not `cancel_battle`.

For future custody ambiguity: inspect the persisted signature on the correct network before any resend/refund. Re-broadcast only the persisted transaction under the reviewed worker protocol. Do not cancel signed jobs or invent a replacement signature after a timeout. The current code does not supply a full expiry/recovery procedure, which is why custody remains gated.

Prefer forward-fix migrations and application rollback compatible with the current schema. Restore backups into isolation first; rolling a financial database backwards after external transfers can recreate already-spent balances. Establish and rehearse recovery-time/data-loss objectives before activation rather than claiming untested targets.

Release record template: artifact/commit, migration versions, environment, scope decision, gate evidence links, unresolved risks, approver, responder, rollback procedure and next review date. No checkbox closes without evidence.
