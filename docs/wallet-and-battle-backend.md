# Wallets and battle pools

## Implementation and dated configuration observations

Reviewed 2026-09-05. This document describes financial mechanics, not release
approval. See the [architecture](architecture.md), [decision records](adr/README.md),
[audit](audit-2026-09-05.md), and [rolling roadmap](roadmap.md) for scope and gaps.
Hosted settings below were observed during the preceding implementation session;
they were not re-queried during the documentation pass and must be checked before
activation. The [proposed first release](release-scope.md) is credits-only; broader
schema capabilities do not imply approved product economics or custody readiness.

Project: `axzraakrkwyhylkswylw` (DreamBees-Rooms).

- Solana Web3 sign-in is enabled. Web3 rate limit: 10 per five-minute interval per IP.
- Sign-in URL and domain-root allowlist entries include dreambeesai.com, www.dreambeesai.com, and localhost ports 3000/3100. Existing entries are preserved.
- The three SQL migrations in `supabase/migrations` were applied to this project.
- `finance` is a private schema. Its 12 tables use RLS and have no client table privileges. Narrow public RPCs enforce access.
- Credits are enabled. Mainnet SOL and devnet SOL are separate assets, both disabled for entry until custody infrastructure is configured.
- No production balances, battles, prizes, deposits, or withdrawals were seeded.

`/profile` supports injected Phantom, Backpack, Solflare, and compatible Solana wallets, with email sign-in as a fallback. Signing a login message does not authorize spending. Email and wallet sign-ins may create separate accounts; no automatic balance merge is performed. Use verified Supabase identity linking for future account linking, never merge by a claimed address or display name.

## Payout policy

The implementation uses **separate prize classes by payment asset**. This was the recommended default while payout preferences remained unanswered. There is no exchange rate and no credit-to-SOL redemption.

| Payment | Contribution | Eligible prizes | Cancellation |
| --- | --- | --- | --- |
| Credits | Credit pool | Credit prizes and funded credit bonus | Full credits returned |
| Mainnet SOL | Mainnet SOL pool | Mainnet SOL prizes and funded SOL bonus | Full SOL entry amount returned |
| Devnet SOL | Devnet SOL pool | Devnet test SOL only | Devnet test SOL returned |

Each player may enter a battle once, using one asset. A retry returns the same entry. The asset cannot be switched after entry. The account balance is charged atomically with capacity checking and entry creation. Browser-supplied prices, user IDs, standings, and balances have no authority.

An operator supplies the entry price, capacity, close time, fee in basis points, and positive rank shares totalling 10,000 before opening a battle. There is **no hardcoded production prize split**. Rules are locked in the database when the battle opens. Rank shares are evaluated within each asset's eligible finishers, not across assets. If fewer finishers exist than configured prize places, the available shares are renormalized. Ties must be resolved by the future authoritative competition service before settlement; the RPC accepts an ordered list with no duplicate entrants, not tied ranks.

For example, with a test split of 70/30, a credit payer ranked second overall can be first in the credit prize class if the overall winner paid SOL. With only one SOL entrant, that entrant receives the whole net SOL pool. This is a deliberate consequence of separate prize classes, and the entry UI explains it before charging. If that behavior is undesirable, run single-asset battles or define a separately approved conversion product.

Entry fees are deducted once from each asset pool during settlement. Bonuses come from a sponsor's existing same-asset balance, are funded while the battle is a draft, and follow the rank split without a fee. They never mint funds or draw on another asset. A percentage/multiplier promotion must be translated into a funded, capped bonus before opening; unfunded advertised payouts are not supported.

All arithmetic uses integer credit units or integer lamports. APIs encode amounts as decimal strings. Fractional rounding remains in the same pool and is allocated to its highest eligible finisher. Settlement requires a complete, distinct ranking of all entrants and is atomic across pools, fees, and bonuses. Repeating identical results is harmless; changing settled results is rejected. Pools with no entrants return their sponsor funding. Cancellation before settlement returns full entries and sponsor bonuses, without charging a fee.

## Ledger and operations

```mermaid
flowchart LR
  A[Verified deposit or credit grant] --> B[User asset balance]
  B --> C[Battle asset pool]
  S[Sponsor same-asset balance] --> D[Funded bonus pool]
  C --> E[Atomic settlement]
  D --> E
  E --> F[Winner same-asset balance]
  E --> G[Same-asset fee account]
  F --> H[SOL withdrawal reservation]
  H --> I[Persist signed transaction]
  I --> J[Broadcast and verify finality]
```

`finance.transfers` records one debit and one credit of exactly the same asset and amount. Accounts are locked in a consistent order. Operation keys are unique and bind to the original payload. Entries, transfers, results, awards, deposits, bonus funding, and settlements cannot be edited or deleted. Corrections need explicit compensating transfers and review, not edits to history.

Trusted service-role RPCs:

- `grant_credits`: issue credits against the credit issuance clearing account, using a stable operator grant reference. No automatic signup grants or implemented purchase flow.
- `create_battle`, `fund_battle_bonus`, `open_battle`, `lock_battle`: configure and fund a competition.
- `settle_battle`, `cancel_battle`: authoritative outcome and refunds. Never call these from the browser or the simulated arena.
- `record_sol_deposit`: called only after finality, chain, signer, recipient, amount, and verified user identity checks.
- `withdrawal_jobs`, `save_signed_withdrawal`, `confirm_sol_withdrawal`, `cancel_unsigned_withdrawal`: withdrawal outbox operations.
- `ledger_reconciliation`: account balances must equal transfer history, and each asset's total must equal zero, including clearing accounts.

Authenticated users can call `wallet_summary`, `enter_battle`, and `request_sol_withdrawal`; these derive identity from `auth.uid()`. Withdrawal requests reserve funds and are restricted to a source address previously verified by a deposit for that user and asset. SOL entry enablement also gates withdrawal requests. Guests can read only the bounded battle catalog. API responses carrying account data use `private, no-store`.

## Solana custody boundary

This is an **off-chain custodial ledger scaffold**, not an on-chain escrow program. SIWS is authentication; it is not a deposit or permission to move wallet funds. An app SOL balance would represent a treasury-backed claim, not the external wallet's balance. Actual backing must be independently verified; internal balanced-transfer reconciliation does not prove it.

The verifier in `src/lib/solana-deposit.ts` requires the configured genesis hash and a finalized successful transaction. It accepts a single native System transfer from a verified signer to the treasury, optionally with compute-budget instructions. Other programs, CPI, token transfers, non-finalized transactions, and amounts that cannot be parsed exactly are rejected. A signature can be credited once only, including across networks/users.

`scripts/confirm-solana-deposit.mjs` combines that verifier with Supabase's server-verified Web3 identity and `record_sol_deposit`. It requires the secret configuration in `.env.example`. It never signs transactions.

Before enabling SOL, supply and validate:

1. A treasury address for each supported network, a trusted RPC URL, its expected genesis hash, and the operator's Supabase secret key.
2. A custody/signing service and worker that fetches queued withdrawals, validates recipient/amount/network, signs a transaction, **persists the signed bytes and signature before broadcasting**, broadcasts those exact bytes, verifies finality and exact transfer details, and then confirms the reservation. The worker/signer is not deployed by this change.
3. A recovery procedure for signed but unconfirmed transactions. Never generate a replacement or refund merely because a request timed out. Reconcile the signature and blockhash expiry first. Unsigned jobs can safely be cancelled through the dedicated RPC.
4. Treasury reconciliation against on-chain balances, a separately funded gas budget, monitoring, and operational limits. Gas is not deducted from the recorded principal by the current schema.
5. An authoritative battle result service. The existing browser arena remains a practice simulation; it cannot settle account-funded battles.

This list is not sufficient by itself: also close the independent-control, worker ownership and custody findings in the [audit](audit-2026-09-05.md), and satisfy the separate [SOL release gates](release-readiness.md). The existing `entry_enabled` switch also blocks withdrawal requests and is not a complete incident control. Only after explicit activation approval should the intended asset be enabled through a controlled migration. Do not enable mainnet just to make the UI button active.

## Abuse protection

Supabase validates SIWS signatures, message timing, and allowed domain/URI. Login messages also carry a fresh nonce and five-minute expiry. Auth requests go directly to Supabase so its IP limits apply to the browser. Web3 rate limiting is active. RLS, non-public operator RPCs, no signup credit grants, duplicate-entry constraints, and balanced transfers limit what a newly created account can do.

**CAPTCHA is not enabled yet.** No Cloudflare API token or Turnstile widget credentials were available. The client integration supports `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; it submits a token for both email and wallet login, clears it after each attempt, and disables submit while verification is pending. Supabase must validate the token itself: do not redeem it a second time in Next.js.

Provision a managed Turnstile widget for the intended hostnames using an Account.Turnstile:Edit token, store its site key in the app environment and secret in the Supabase Auth CAPTCHA configuration, then enable CAPTCHA. `scripts/supabase-auth-config.mjs --apply` can set the Supabase configuration when `TURNSTILE_SECRET` is present. Supply secrets through the environment/secret manager, never chat or committed files. Verify a real token and replay rejection after activation. Separate production and development widgets are preferable when using Supabase's native verifier.

## Verification and deployment notes

Validated locally: SQL migration application; grant and deposit retries; permission denial; insufficient funds; duplicate entry and payment-asset locking; mixed-asset settlement; bonus funding and rounding; cancellation/refund retries; frozen rules; withdrawal reservation and repeated confirmation; signed-transaction replacement/refund rejection; and balanced-ledger reconciliation. A separate concurrency test verifies two simultaneous entries cannot spend one balance twice.

- `node --test scripts/test-money.mjs`: integer formatting and mocked Solana verifier failures.
- `psql ... -v ON_ERROR_STOP=1 -f supabase/tests/ledger.sql`: rollback-only SQL suite in a test database with Supabase auth roles.
- `TEST_PG_SOCKET=/tmp/dreambees-ledger.YOUR_DIR node scripts/test-ledger-concurrency.mjs`: isolated PostgreSQL race test.
- `npm run build` and `node --test scripts/test-supabase.mjs` against port 3100: compilation and HTTP boundaries.

The migrations were executed through Supabase's Management API via `supabase db query --project-ref axzraakrkwyhylkswylw --linked --file ...`. The workspace was then linked to this project and versions `202609050001`, `202609050002`, and `202609050003` were recorded as applied using `supabase migration repair --status applied`. Future `supabase db push` operations can build on that history. Machine-local project links are ignored by Git; a new checkout must explicitly link the intended project before deployment.

Desktop (1440px) and mobile (390px) browser checks passed for cancelled wallet approval, guest access, exact large/lamport balance display, payment-asset selection, and failed-entry recovery. Wallet approval, account balances, and payments were mocked in these browser checks; no external wallets were charged.

Live email delivery, real wallet signature approval, real CAPTCHA verification, and on-chain deposits/withdrawals still require their external configuration and a test wallet. No funds were moved during verification.

Design references: [Supabase Web3 authentication](https://supabase.com/docs/guides/auth/auth-web3), [auth rate limits](https://supabase.com/docs/guides/auth/rate-limits), [CAPTCHA protection](https://supabase.com/docs/guides/auth/auth-captcha), [Solana transaction verification](https://solana.com/docs/rpc/http/gettransaction), and [Stripe's separate charge/transfer model](https://docs.stripe.com/connect/separate-charges-and-transfers). Stripe is an architectural analogy for separating funding from distribution; this implementation does not use Stripe or imply that its policies apply to paid competitions.
