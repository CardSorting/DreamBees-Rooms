# DreamBees live game backend

The backend is implemented and migration043, the app, and the hosted runner were deployed on 2026-09-07. Paid entry is still closed pending pricing and provider verification. Activation status is documented in [play-operations.md](play-operations.md).

## Implemented boundaries

| Area | Implementation |
|---|---|
| Schema and transactions | `supabase/migrations/202609070043_play_games.sql`: private `play` schema, default-deny RLS, commands, receipts, sessions, jobs, votes, standings, reward records and worker functions. |
| HTTP reads and commands | `src/lib/play/server.ts`, `src/lib/play/request.ts`, six `/api/play/hive` and `/api/play/tournaments` routes. Same-origin mutations, account authentication, bounded JSON, exact command allowlists, private/no-store responses. |
| Frontend contract | `src/components/play/contracts.ts` and `docs/contracts/play-api.openapi.json`; actual SQL snapshots are parsed by the frontend validator during database tests. |
| Image generation | `src/services/play-worker.ts`: GALX image gateway, separate Chaos direction job, eight durable image slots, existing R2 storage, fenced completion/reconciliation. |
| Worker transport | `POST /api/internal/play/tick` with server-only bearer credential; `scripts/play-worker.mjs` is a supervised scheduler plus two generation loops. No browser drives the clock or settlement. |
| Image delivery | `/api/play/images/{id}` authorizes the Hive owner. `/api/play/artworks/{id}` serves artwork bound to a public tournament entry. Both stream from existing R2 with no-store responses. |
| Operations | `play_configure`, `play_create_event`, heartbeat, retry evidence, worker errors; `scripts/configure-play.mjs`. |

Existing Rooms, creator profiles, membership, Studio, Saved, generation, publication, messages/audio and Account keep their existing APIs. Legacy battle pools retain their existing finance data. No historical Hive sessions or artwork bindings are fabricated.

## API contract

| Method | Path | Operation |
|---|---|---|
| GET | `/api/play/hive` | Viewer, Credits/Honey, current quote, styles, current/latest session, completed HoneyCombs. |
| POST | `/api/play/hive/commands` | `enter`, `dream`, `begin_choices`, `choose`, `recover`. |
| GET | `/api/play/hive/commands/{id}` | Account-scoped command reconciliation. |
| GET | `/api/play/tournaments` | Current/previous events, entry image, live match, standings/history, personal ELO and credit receipts. |
| POST | `/api/play/tournaments/commands` | `enter`, `vote`, `recover`. |
| GET | `/api/play/tournaments/commands/{id}` | Account-scoped command reconciliation. |

All monetary values are integer decimal strings. The browser never submits amounts, user IDs, selected battle images, score totals, winners or rating changes. SQL validates the same command allowlist, so direct authenticated Supabase RPC calls cannot bypass the HTTP boundary.

Reads use a monotonic projection sequence and `serverNow`. The frontend polls every two seconds and disables voting at the server deadline. Database mutations and snapshots serialize through a transaction advisory lock in v1. Snapshot reads can issue/reuse an expiring entry quote; they never charge or dispatch generation. Reads return the complete collection/event set, not a silently truncated page.

This implementation is a bounded initial release: event capacity is 2–16 and scheduling is round robin. The global transaction lock deliberately prioritizes correctness. Before large-scale launch, partition locks/projections and add cursor pagination and a streaming score transport; this implementation does not claim unbounded scale or sub-second broadcasting.

## Entry and command safety

The frontend retains a UUID receipt before sending and never automatically re-POSTs after a timeout. Backend receipt identity is `(account, kind, UUID)` with the complete canonical JSON payload. Reusing a key with a changed payload is rejected. Known domain failures roll back the command subtransaction, including any money movement, before storing a rejected receipt. Unexpected failures abort the transaction and remain uncertain to the client.

An absent receipt is reconciled under the same command lock. The lookup writes a rejected tombstone: an earlier in-flight transaction has finished before the lookup acquires the lock, and any later-arriving POST is fenced by the tombstone. Thus a missing request becomes a definitive no-op without allowing a delayed double charge. The GET never repeats a payment or generation call.

One unfinished Hive visit per account and one event entry per account are database constraints. Commands are rate-limited to 60 new receipts per account per minute. Exact-key replays remain available. Quotes expire after ten minutes and are rechecked after financial locks. A fresh worker heartbeat is required for paid admission; Hive additionally requires generation configuration.

## Dream Hive

1. Operator-configured Credits fee and Honey reward are versioned. The migration does not install mock prices or enable entry.
2. Entry posts one `finance.post` transfer from the existing user Credits account to the Hive fee account and creates the session atomically. Insufficient funds and failed eligibility create no paid session.
3. Style selection uses a curated visual territory. Chaos asks the configured text model to invent an unexpected coherent direction; it is persisted once and never shown as model reasoning.
4. Eight slots are durable generation jobs. Subject/composition instructions vary across slots within the shared direction. Only received, validated PNGs become visible images. A direction request and an image request use separate worker invocations.
5. Claims have tokens and deadlines. The worker durably marks dispatch before contacting a provider. A pre-dispatch expired claim can be requeued; a dispatched expired claim becomes unknown. No automatic paid-provider replay follows uncertainty.
6. Successful images are immutable by normal game commands and remain available when a sibling fails. R2 objects use stable owner/image paths and conditional creation. After a crash between object upload and database completion, the worker checks the stored object and reconciles it.
7. Unknown jobs without an object require provider evidence through the service-only `play_resolve_generation` operation before retry becomes available. Evidence is retained in an immutable audit row. This is an operational reconciliation queue, not a claim that GALX supports automatic receipt lookup.
8. Exactly eight images form four disjoint fixed pairs. Choice transactions validate the current pair and image membership; completed pairs cannot be replaced. There are no rematches or preference profiling.
9. The fourth choice completes the HoneyComb. A separate worker transaction posts one immutable Honey ledger record and balance receipt. Honey is separate from Credits and has no exchange/cash interpretation.
10. Collection objects retain four selections, source territory, visit identity/date and reward status. Replay requires another quote and explicit payment; recovery never creates another entry charge.

## Battle Royale rules v1

New playable events reference the existing finance battle, entry, pool, award and settlement records. The server-only event creator configures entry fee, 2–16 capacity, start time and a 15–300 second vote period. New events use the existing allocation engine with zero platform fee and a 60/30/10 top-three allocation, renormalized by that engine when fewer prize places are occupied. No speculative reward is displayed before funding exists.

- Admission considers only the player's artwork from public, non-archived rooms. It checks eligibility before debit, picks an image with server-side cryptographic entropy, stores the candidate set and selected image, and calls `finance.enter_battle` in the same transaction. The confirmation explains the public-use boundary.
- An admission guard prevents legacy entry RPCs from bypassing the required random image binding for these events. Private-room artwork is excluded. The bound tournament artifact remains visible in its event even if its source context later changes.
- Every pair of entrants receives one scheduled head-to-head match. Win = 2 points; tie = 1 each. Equal tournament totals use entry order, with entry UUID as the final deterministic ordering key. These rules are disclosed in the event detail. There is no fabricated elimination bracket.
- Authenticated spectators have one locked vote per match. Competitors cannot vote on their own match. The database checks current match membership and its actual cutoff; the vote ledger supplies the visible score.
- The lifecycle is intro (3 seconds), timed voting, closed (2 seconds), tally (2 seconds), Witness judging (2 seconds), result (4 seconds), next-match countdown (10 seconds). The score cutoff is independent of worker polling. After a delayed worker resumes, it starts the next matchup with a fresh real voting interval rather than skipping unplayed matches.
- The ruling is majority of accepted votes, with equal totals recorded as `tie`. The Witness dramatizes that persisted ruling. No second AI scoring system overrides audience votes.
- The final event records confirmed ranking and pending personal receipts before trying finance settlement. A settlement failure rolls back its entire money subtransaction, records an operational error and keeps results visible with rewards pending. A later tick retries the same derived ranking; finance's unique receipts prevent duplicate payout.
- ELO displays the existing `finance.get_user_career_stats` calculation, captured before entry and after settlement. It is not a new competing rating formula. Its existing aggregate includes entries and historical activity; the result is the authoritative boundary difference, not a separately calculated per-match Elo delta.
- Credit receipt values reference actual entry amount, award allocation and ledger balance. Net is award minus entry. Concurrent other account activity can affect the final balance; no client reconstructs it from a stale balance.
- Events with fewer than two entrants at start cancel through existing finance refunds. The cancelled event and refund receipt remain visible. No entrants or matches are synthesized.

## Security and verification

Private game tables have RLS enabled and no anon/authenticated table privileges. Only narrow security-definer RPCs expose owner-scoped state. Worker/configuration/settlement/recovery RPCs are service-only. Commands, votes, Honey issuance and recovery audit records are immutable. No service key, provider key or worker bearer is shipped to the browser.

Database tests cover actual money and state: one debit on duplicate/different-key races, receipt/late-command fencing, failed entry, fixed pair validation, account isolation, no client worker access, worker dispatch uncertainty and token fencing, successful sibling retention, one Honey issue, legacy-entry bypass rejection, random-bound battle entry, self-vote rejection, vote replay/locking/cutoff, official tie, settlement failure/pending state and exactly-once retry, negative net, existing rating receipts and credit conservation. Existing ledger/custody/settlement race tests continue to run unchanged apart from adding the permitted client game RPCs to the authorization allowlist.

The browser suite covers desktop/mobile journeys and authoritative response presentation. Provider generation and production deployment still require configured external services; local fixtures and SQL tests do not constitute a live paid-provider run.
