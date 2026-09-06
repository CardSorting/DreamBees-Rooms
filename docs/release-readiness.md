# Release verification and operating gates

Reviewed: 2026-09-05. This is a checklist to satisfy, not a launch approval. [Roadmap](roadmap.md) owns sequence; [audit](audit-2026-09-05.md) owns findings.

## Evidence already available and its limits

The preceding implementation session reported successful typecheck/build, HTTP smoke tests, money/verifier tests, rollback SQL tests and local concurrent overspend/retry tests. Browser checks used temporary scripts with mocked wallet cancellation/API states. Those observations do not prove successful real-wallet SIWS, production mail delivery, CAPTCHA enforcement, authoritative gameplay or on-chain payouts.

The latest [production rollout evidence](evidence/g1-signed-bytes-2026-09-05.md) records migration 009 applied after the preflight/dry run. Postflight verifies all nine versions, empty finance activity, zero account/asset/receipt/pool/byte mismatches, the generated transaction digest and validated constraints, contracted worker permissions, no custody rows and SOL/SOL_DEVNET entry disabled. Receipt/byte checks used an operator probe inside a PostgreSQL-enforced read-only transaction; the read-only API role cannot execute private validators. Earlier Auth observations reported Solana sign-in enabled and Web3 rate limited to 10 per five minutes per IP; Auth settings were not rechecked by the finance preflight. Production SMTP, canonical Site URL and CAPTCHA remain incomplete/unverified.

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

`npm test` runs money, Solana contract/verifier and entry-request stream tests plus the [disposable ledger runner](../scripts/test-ledger.mjs). Prerequisites: Node.js 24+, PostgreSQL 14+ tools (`initdb`, `pg_ctl`, `psql`) on PATH, and a non-root Unix user. `TEST_PG_BIN` optionally selects the PostgreSQL binary directory. No application environment file or production credentials are needed. The runner creates a new cluster with TCP disabled, bootstraps minimal auth roles/functions, applies all migrations in filename order, exercises the 007 upgrade against synthetic valid/invalid history, runs rollback/authorization/invalid-intent/receipt/deadline/concurrency fixtures, then stops and removes the cluster. It ignores inherited PostgreSQL connection settings and accepts no external database URL.

Use the runner rather than invoking [concurrency fixtures](../scripts/test-ledger-concurrency.mjs) directly: those fixtures commit data. Never aim fixture SQL at the linked live project. The latest [receipt/treasury evidence](evidence/g1-receipts-treasury-2026-09-05.md) records 78 JavaScript tests, 11 SQL suites, actual SQL-to-wallet contract validation, upgrade refusal tests, worker/financial races and a production build. Private receipts distinguish prizes from net gain/loss; terminal allocation checks validate recipients, amounts and refunds. Real ephemeral signatures test the cryptographic boundary; SQL fixtures test storage and ledger invariants.

`npm run test:browser` now runs six wallet scenarios across desktop/mobile against a loopback fixture server, synthetic SDK auth events and mocked wallet data. Install the browser with `npx playwright install chromium`, or use installed Chrome locally with `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`. The fixture server overrides Supabase configuration with a reserved invalid hostname and blocks external browser traffic; it never needs production credentials. [CI](../.github/workflows/ledger.yml) includes the browser job alongside ledger/type checks, but hosted execution remains unverified. These fixtures do not test live Auth, SIWS, production cookies or authoritative judging. `npm run lint` remains stale. G1 remains open.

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

Do not expose funding instructions or enable assets merely to test the UI. First close A02–A04, then demonstrate devnet deposits and withdrawals with real signatures, wrong-network/recipient/signer rejection, duplicate processing, worker crashes, expiry and ambiguous broadcast recovery. Configure treasury and network binding, isolated signing, fee/spend limits and independently reconciled custody assets/liabilities. Admission/deposit/reservation/processing controls and worker claims are deployed with custody inactive; rehearse ordered pause behavior and owned incident policies before activation. A reservation pause does not stop processing existing signed jobs.

Before any real-value release, obtain explicit product/security/operations approval and qualified review of the proposed custody, contest and payment model for the intended audience and jurisdictions. This document does not determine legal classification. Fees, dispute/recovery policy and service responsibilities must be disclosed and operable. Mainnet activation is a separate release, not the default “next task.”

## Minimum operational response

For unexplained ledger mismatch, unauthorized result or duplicate debit: stop new admission through a reviewed control, preserve operation IDs/result evidence/logs, alert the named responder and reconcile before resuming. Do not delete transfers or overwrite balances. Cancel only eligible unsettled battles through the trusted cancellation routine; a settled result requires investigation and a reviewed compensating process, not `cancel_battle`.

For custody ambiguity: use the read-only withdrawal inspector and two independently operated RPC sources. A missing status or expired validity window preserves the reservation and requires investigation. Re-broadcast only the persisted transaction under the reviewed worker protocol. Do not cancel signed jobs or invent a replacement signature after a timeout. The local adapter now verifies signed bytes against the intent and stored digest. It still does not supply isolated signer/verifier credentials, independently bound expiry/fee authorization or a full recovery executor; custody remains gated.

Prefer forward-fix migrations and application rollback compatible with the current schema. Restore backups into isolation first; rolling a financial database backwards after external transfers can recreate already-spent balances. Establish and rehearse recovery-time/data-loss objectives before activation rather than claiming untested targets.

Release record template: artifact/commit, migration versions, environment, scope decision, gate evidence links, unresolved risks, approver, responder, rollback procedure and next review date. No checkbox closes without evidence.
