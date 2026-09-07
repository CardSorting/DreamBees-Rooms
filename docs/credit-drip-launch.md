# Account Credits and daily drip

Launch economics: 100 welcome Credits after account verification, then 20 Credits per 24 hours while below a 100-Credit refill cap. Missed days do not accumulate. Purchased or earned balances above 100 are preserved. The first welcome grant tops up an existing account to 100 rather than resetting its funds.

Hive entry: 40 Credits. Completion reward: 25 Honey. Battle entry: 10 Credits. Honey is a separate earned balance, not spendable entry currency.

Migration 044 provisions a Credits ledger account on signup. Verification grants the welcome allocation exactly once. Existing users are backfilled. Authenticated `/api/credits` and game reads reconcile the same user-bound ledger. The frontend refreshes on account change, focus, periodic checks and game balance changes; stale cross-account responses are rejected.

The drip is credited when the verified user returns, or on an account verification/update. It does not require an extra scheduler. The game runner remains responsible for matches, images and Honey settlement.

`GALXAI_API_KEY` is accepted by the deployment secret uploader as an alias for `GALX_API_KEY`. Chaos uses streaming chat. `PLAY_GENERATION_ENABLED` must be explicitly `true` after real image verification; when false, the runner continues tournament scheduling while rejecting new paid Hive admission.

Validation includes signup before/after verification, repeated welcome checks, missed-day behavior, balances above the cap, anonymous-account exclusion, concurrent daily refill, wallet ownership validation and desktop/mobile account display. Production signup checks use a rolled-back transaction and leave no test account or grant.
