# Private receipts and treasury observations — 2026-09-05

Scope: the existing wallet surface and a read-only comparison between Solana treasury funds and recorded liabilities. Continues [battle allocation integrity](g1-battle-allocations-2026-09-05.md); A02/A04/A08/A10. Accountable roles: finance/backend and security/operations; named release owners remain pending. Next review: 2026-09-12 or before custody activation.

## Implemented boundaries

The previous wallet did not display entry receipts and could leave an earlier account's request alive until React reran its effect after an identity change. Its amount formatter also mishandled negative fractional SOL values. The [wallet observer](../../src/lib/wallet-observer.ts) invalidates requests immediately on account changes, sign-out, page hiding and unmount. Late responses cannot restore a previous wallet. Same-account auth events do not create repeated fetches; a known signed-out state cannot reload on page restoration. The account identifier is confined to the observer closure, never placed in URLs or financial DTOs.

The shared [wallet contract](../../src/lib/wallet-contract.ts) validates both the API response and browser input. It projects explicit fields, drops unknown properties, bounds lists, requires canonical decimal strings and unique receipt IDs, and verifies each receipt's state/rank/return/net relationships. Browser JSON is bounded to 128 KiB with a 15-second deadline. Invalid data produces a recoverable unavailable state without displaying partial balances. An actual SQL-to-DTO check also caught the old activity query returning null for outgoing transfers to accounts with no user owner; migration 011 makes that direction explicitly false without rewriting history. Server ownership still comes from verified Supabase authentication and `auth.uid()`; browser identity events grant no financial authority.

The [existing wallet](../../src/components/AccountWallet.tsx) now displays the latest 50 entry receipts as expandable rows. Entry cost, prize, bonus, refund and returned app funds are explicit. Prize eligibility and net gain/loss are separate; pending entries show no settled net amount. A one-lamport loss renders as `−0.000000001 SOL`. The interface explains that a non-winning entry has no second debit and a SOL app receipt is separate from an external withdrawal. Admission flags no longer make an unsupported claim about the independent deposit control. Native disclosure controls support keyboard operation, text labels carry the outcome, and long titles wrap at mobile widths.

Fixture screenshots: [desktop](wallet-receipts-desktop-2026-09-05.png), [mobile](wallet-receipts-mobile-2026-09-05.png). These show synthetic financial data, not production accounts. The incumbent interface was retained. Impeccable's scoped hardening workflow and mechanical detector were used; the detector reported no findings in the changed targets. This is not a full accessibility certification or a redesign of surrounding prototype navigation.

## Treasury observation contract

[Migration 011](../../supabase/migrations/202609050011_observe_treasury_liabilities.sql) adds `sol_treasury_snapshot(asset)`: a stable, read-only, service-role RPC with an empty search path. It exposes aggregate available funds, pool principal, sponsor bonuses, retained fees, withdrawal reservations and their total. Pending signed principal remains included until the ledger records confirmation. It also returns the immutable transfer count, queued/signed counts, latest credited deposit slot, configured network/treasury and internal reconciliation status. There are no customer IDs, individual accounts, signatures, worker tokens or signed bytes. There are still 13 finance tables; no signer or mutation RPC is added. The existing wallet RPC also receives the direction correction described above.

The [treasury observer](../../src/lib/solana-treasury.ts) brackets two finalized chain observations with database snapshots. It captures the input functions and copies validated primitive fields before asynchronous work. The complete normalized snapshot, including the monotonic immutable transfer count, must remain unchanged. Any global internal financial mismatch prevents a clean result. Both RPCs must identify the configured genesis; account reads must be at least as recent as the higher witnessed finalized slot and latest credited deposit. They must agree on the balance of a non-executable, empty System account. Only exact, safe JSON integers are accepted for RPC lamports/slots; larger numeric RPC values are refused rather than rounded.

The comparison includes every non-clearing account purpose, including platform fees and reserved withdrawals. Pool settlement rearranges that coverage requirement without reducing it. Confirmation of an external withdrawal reduces the matching reservation. Unexplained surplus is not automatically spendable or credited to a user; shortfalls are not covered by altering account balances.

This is an observation window, not a single atomic snapshot spanning PostgreSQL and Solana. Different RPC hosts alone do not establish independent operation; providers must be reviewed separately. A matching balance does not establish signer possession, spendability, deposit ownership, complete chain indexing or an approved fee reserve. In-flight signed withdrawals always require investigation even when the observed amounts match. The existing broad service credential remains in use for the operator adapter; isolated observer/verifier/signer credentials are still required before activation.

## Operator pathway

With a separately provisioned custody configuration and existing operator environment, run:

```sh
node --env-file=.env.local scripts/inspect-solana-treasury.mjs SOL_DEVNET
```

The command accepts only the asset. It uses the private configuration and the existing two RPC endpoints; it has no treasury override, signer, broadcast, posting or refund capability. Database and RPC requests have bounded deadlines. Output contains aggregate evidence, a snapshot digest and observed slots; errors do not expose credentials or upstream payloads.

| Result | Required interpretation |
| --- | --- |
| `matched_observation` / exit 0 | Both providers agreed with unchanged recorded funds during this observation window. This does not authorize activation or spending. |
| `custody_not_configured` / exit 2 | No configured treasury exists. This is not a zero-liability solvency assertion. |
| `ledger_mismatch` or `ledger_changed` / exit 2 | Investigate internal integrity or obtain a new observation after concurrent financial activity completes. Preserve earlier evidence. |
| `rpc_disagreement` / exit 2 | Investigate lag/provider disagreement; never fall back to one source. |
| `signed_withdrawals_pending` / exit 2 | Use the existing withdrawal IDs from worker records with `inspect-solana-withdrawal.mjs`; verify the persisted bytes and finality before any terminal posting. |
| `shortfall` or `unallocated_surplus` / exit 2 | Reconcile deposits, withdrawals, network fees and unallocated treasury funds. The difference is diagnostic, not authority to refund, credit or sweep. |
| Inspection failure / exit 1 | Check configuration and witness availability. No clean result or financial action is implied. |

No new automatic pause policy is introduced. Use the existing reviewed admission/processing controls during an incident; preserve signed reservations. A missing or expired signature and a treasury aggregate alone never justify cancelling or re-signing a withdrawal.

## Verification and deployment

Local checks pass: **78 JavaScript tests, 11 SQL suites, existing migration/refusal/concurrency tests, six browser scenarios, typecheck and production build (183 pages)**. The ledger runner also validates actual SQL wallet responses against the API/browser contract. The treasury SQL suite follows funds through deposit, sponsor funding, entry, reservation, settlement, signed state and confirmed withdrawal, and checks privilege denial, network separation and internal drift. RPC tests cover malformed/stale/unsafe/wrong-owner evidence, disagreement, deficits, surplus, changed liabilities and pending signed withdrawals.

Browser checks run against a loopback server with a reserved invalid Supabase hostname, mocked wallet responses and synthetic SDK account events. External browser requests are blocked. Local verification used installed Chrome with `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`; CI installs Playwright Chromium and runs `npm run test:browser`. These fixtures verify presentation and stale-response handling, not live SIWS, hosted Auth, production cookies or provider independence. The new CI job is checked in but its hosted execution remains unverified.

**Migration 011 is applied in production.** The [preflight](treasury-preflight-2026-09-05.json) observed 001–010 with no financial activity and inactive custody; the dry run listed only 011, with no seeds or role changes. The scoped database push applied that migration successfully. The [postflight](treasury-postflight-2026-09-05.json) at `2026-09-06T01:51:08.470Z` (September 5 in America/Denver) records 001–011 and unchanged reviewed local migration hashes. PostgreSQL enforced `transaction_read_only=on` for the operator probe; treasury RPC privileges, allocation guards, financial reconciliation and signed-byte checks passed. No balances, pools, deposits, withdrawals or custody rows were seeded. SOL and SOL_DEVNET entry remain disabled.

Application deployment and a live configured chain observation are separate from this database change. The local receipt UI is implemented and verified; it has not been deployed by this pass. Authoritative judging, signer preparation/expiry/fee authorization, credential isolation, live provider verification, fee reserves and recovery drills remain open. Custody stays inactive.

## Primary references

The observer uses Solana's [getAccountInfo](https://solana.com/docs/rpc/http/getaccountinfo) and [getSlot](https://solana.com/docs/rpc/http/getslot) commitment/context contracts. Account invalidation follows the [Supabase Auth event contract](https://supabase.com/docs/reference/javascript/auth-onauthstatechange); the server remains the authorization boundary. The browser fixtures use [Playwright API mocking](https://playwright.dev/docs/mock). These are specific implementation patterns, not evidence of equivalence to a custody provider or a claim of industry certification.
