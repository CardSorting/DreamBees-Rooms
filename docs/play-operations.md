# Activating the live games

Migrations 043–044 and the hosted runner are deployed. Account wallets and the verified-user Credits drip are active. Recommended launch prices are documented in `credit-drip-launch.md`; paid Hive admission remains gated until real image verification succeeds. See `evidence/credit-drip-activation.json` and `evidence/credit-games-launch.json`.

## Required configuration

The app uses the existing Supabase cookie authentication, service credential, GALX gateway and `STUDIO_IMAGES` R2 binding. Add:

- `PLAY_WORKER_SECRET`: a server-only random bearer of at least 32 characters, shared by the app and worker process.
- `PLAY_DIRECTION_MODEL`: an available GALX text model for Chaos art-direction requests. No model identifier is guessed by the code.
- `PLAY_ORIGIN`: deployed app origin, supplied to the supervised worker process only.

The existing `scripts/push-cloudflare-secrets.mjs` allowlist includes the worker secret and direction model. Management tokens and R2 API credentials stay out of application bindings. No secrets are printed by the new scripts.

## Release order

1. Run the unit/ledger and browser suites; build the application. Migration043 was tested through the full existing migration chain in temporary PostgreSQL.
2. Apply `supabase/migrations/202609070043_play_games.sql` through the project's controlled Supabase migration process. It creates new objects and an admission guard for new playable events; it does not backfill fictional history. Existing accounts and ledger balances remain the money authority.
3. Deploy the app with its runtime credentials and existing R2 binding. `/api/play/hive` and `/api/play/tournaments` should return valid guest/account snapshots. Without configuration, entry stays closed.
4. The production runner is `workers/play-runner`, deployed as `dreambees-play-runner` on Cloudflare. Three Durable Objects run one scheduler and two generation lanes through the app service binding; alarms persist through eviction and a cron watchdog restores missing alarms. Authenticated `/start`, `/stop`, and `/status` control it. The runner needs only `PLAY_WORKER_SECRET`, not a Supabase service key. `npm run worker:play` remains an alternative supervised Node runner; do not start both during ordinary operation.
5. Explicitly set the desired economics using `npm run configure:play -- configure <entry-credits> <Honey-reward> false` with the Supabase URL/service credential in the operator process environment. Use actual approved values, not design-fixture amounts.
6. Confirm scheduler heartbeat and generation readiness, then repeat the configure command with `true`. Both the global enabled flag and a heartbeat within 30 seconds are required for paid entry. Hive also requires the configured generation provider/direction model/storage.
7. Create an actual tournament using `npm run configure:play -- event "Tournament title" <entry-credits> <capacity> <opens-ISO> <starts-ISO> <vote-seconds>`. Capacity is 2–16. Start also closes admission. Only this service operation creates a new live arena; the browser never invents an upcoming event.
8. Exercise one authorized real session on the target environment, including image delivery, refresh/resume, choices and Honey receipt. Exercise a tournament with real test accounts and verify finance reconciliation. Provider calls consume actual configured provider resources.

## Worker and recovery

`POST /api/internal/play/tick` advances durable timers, closes/tallies matches, processes Honey and settles confirmed tournament results. `?generate=1` additionally claims at most one image/direction job. Requests require the server bearer. A single request never performs both a Chaos text generation and an image generation, keeping provider work bounded.

- **Worker missing:** paid entry closes after heartbeat expiry. Existing visits, results and balances remain readable. Restart the supervised process.
- **Pre-dispatch failure:** job can be retried from the same session; no new entry fee.
- **Post-dispatch uncertainty:** no automatic provider retry. R2 reconciliation checks whether the deterministic object path already exists. If not, investigate the provider receipt. Only confirmed no-output evidence should be passed to service RPC `play_resolve_generation(p_id, p_evidence)`; the next tick exposes same-session recovery. Never classify a timeout alone as confirmed failure.
- **Settlement failure:** `play.worker_errors` records the entity and SQLSTATE. Confirmed standings and pending receipts remain visible. Repair the underlying ledger/configuration issue; the scheduler retries settlement with the same ranking. Do not manually edit awards or balances.
- **Pause admission:** set configuration `enabled=false`. This closes new entry and voting through the same configuration gate but does not delete visits or stop recovery/settlement of paid work.
- **Too few entrants:** the event cancels at start and refunds through the existing finance cancellation transaction.

Inspect `play.worker_health`, `play.worker_errors`, old queued/unknown `play.hive_images`, and pending completion receipts through privileged database operations. Treat stale heartbeat, aging unknown jobs and settlement errors as alerts. Internal prompts and provider evidence must not be returned in public snapshots.

## Release limits

V1 serializes game transactions for correctness, polls snapshots every two seconds, returns complete collection/history envelopes, and limits each round-robin event to 16 players. Measure database/response latency before opening larger traffic. Cursor pagination, partitioned locks and a streaming projection are scaling extensions, not claims made by this release.

Production migration, runtime secret upload, app/runner deployment and runner startup were authorized and performed on 2026-09-07. Provider smoke requests were made. The user subsequently authorized recommended pricing and a Credits drip. Launch configuration uses 40 Credits per Hive visit, 25 Honey per completion and 10 Credits for Opening Night battle entry. GALX streaming chat succeeds; authenticated image generation still returns gateway 504s. `PLAY_GENERATION_ENABLED=false` prevents paid Hive entry while tournament scheduling continues. See the newer credit launch evidence for current state.
