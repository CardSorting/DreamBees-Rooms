# Solana production freeze

Solana is unavailable in production until operational testing resumes. No engine source, configuration files, migrations, keys, or database records were deleted.

`src/lib/solana-release.ts` is the release gate. Production always disables it; an environment variable cannot enable it. Non-production testing requires the explicit `NEXT_PUBLIC_ENABLE_SOLANA_PREVIEW=true` opt-in and a server restart. The normal local experience also hides Solana by default.

## Production boundary

- Wallet navigation, wallet pages and social-image routes are hidden.
- Wallet discovery, wallet sign-in controls, and connected wallet addresses are hidden on the account page. Email sign-in remains available.
- `/api/wallet` and descendants, `/api/admin/treasury/*`, and battle wager/claim routes return an uncached 404 before authentication, database access, or network operations. Wager endpoints are frozen as a unit, including their credit branches.
- Each existing handler has its own guard in addition to the proxy path gate. Direct page execution is also guarded.
- The battle catalog exposes credit pools only. SOL and SOL_DEVNET entry requests are rejected before account/database access. Battle engine and settlement code remain preserved.
- Browser CSP no longer permits connections to Solana RPC domains.

This is an application-route freeze. It does not alter Supabase's hosted Auth provider settings, direct database RPC grants, or separately deployed workers. No external workers were started or reconfigured. Reopening production requires an explicit code change and operational validation.

## Verification

`npm run test:production-freeze` builds the application and runs Playwright against `next start`. Checks cover hidden pages, all frozen API families, GET/POST requests, SOL entry denial, email-only account controls, and CSP. The test runtime deliberately sets the local-preview flag to true to verify production stays frozen.

The existing `playwright.config.mjs` explicitly opts into local preview so preserved wallet regression tests remain executable. It is not the production configuration.

Application changes must be deployed to take effect on the hosted web site; the database needs no migration for this freeze.
