# ADR 0007: Decommission and Purge Client-Side Simulated Derivatives Trading Engine

Date: 2026-09-06. Status: Implemented and Accepted. Owner: Product Owner with Engineering Lead.

## Context

The prototype originally included an obsolete, client-side simulated token derivatives trading engine (`derivativesManager.ts`), which defined simulated Pump.fun meme coins (`$QCAT`, `$AI`, `$ORCHID`, `$LOTUS`, `$NEO`, `$CYBER`), bonding curve calculations, simulated order executions, trade tapes, and fake token portfolio holdings.

This simulated trading engine presented several architectural and product risks:
1. **Misleading User Experience**: Displaying simulated meme coin balances and bonding curves created confusing expectations alongside real Web3 wallet custody and double-entry ledger accounts.
2. **Unsound Authority Boundary**: The client-side bonding curve mathematics and order matching lacked server-side transaction validation, double-entry ledger balancing, and anti-spoofing guarantees.
3. **Product Misalignment**: The application core revolves around collaborative generative AI style rooms, single-elimination Battle Royale tournaments, spectator parimutuel prediction markets, and authentic Solana treasury custody. Simulated Pump.fun tokens diluted the platform's focus.

In response to explicit user direction ("*remove this (derivativesManager.ts token catalog, bonding curve calculations, order execution, trade tape, and portfolio holdings) we no longer support this*"), the decision was made to deprecate and permanently eliminate the subsystem.

## Decision

Permanently decommission and purge all client-side simulated derivatives trading code, mock token catalogs, bonding curves, and token portfolio holdings from the codebase:

1. **Delete obsolete engine and styles**:
   - Delete `src/components/derivativesManager.ts` (1,068 lines).
   - Delete `src/styles/derivativesMarket.css` and remove its import from `src/app/layout.tsx`.
2. **Refactor downstream consumers**:
   - `battleRoyaleManager.ts`: Remove `DerivativesManager` dependency and `launchWinnerToken` background trigger on match completion. Retain tournament brackets and spectator prediction markets.
   - `watchlistManager.ts`: Remove `derivativesManager` dependency and watched coins sub-tab. Refactor watchlist to focus exclusively on **Saved Studio Artworks** and **Bookmarked Style Rooms**.
   - `profileManager.ts`: Remove `derivativesManager` dependency and the mock token holdings sub-tab. Focus profile on synthesized creations, tournament trophies, and favorited community seeds.
   - `walletManager.ts`: Remove `derivativesManager` dependency and mock token valuation tables. Refactor assets display into **Treasury Balances**, cleanly presenting **Layer-1 Native Solana Gas (SOL)** and **USD Clearing Reserves**.
   - `AppContext.tsx` & `main.ts`: Remove `DerivativesManager` imports, context properties, and DOM viewport manipulations.
   - `proxy.ts`: Issue HTTP 308 permanent redirect from `/u/:handle/tokens` to `/u/:handle/artworks`.
   - `taxonomyService.ts`: Remove `tokens` from `PROFILE_TABS` registry and replace legacy bonding curve descriptions with studio liquidity and on-chain treasury settlements.
   - Style sheets & OpenGraph generators: Clean up obsolete selectors and descriptions.

## Alternatives Rejected

1. **Migrate Simulated Bonding Curves to PostgreSQL**: Converting client-side bonding curve simulations into relational tables and constant-product AMM procedures under `finance` was rejected because the product strategy permanently deprecates simulated meme coin speculation in favor of tournament competition, spectator predictions, and real treasury operations.
2. **Soft-deprecation / Hiding in UI**: Simply hiding UI buttons while retaining `derivativesManager.ts` and its background simulations was rejected because dead code compromises maintainability and bloats bundle size.

## Consequences and Verification

- **Code Health**: 1,068 lines of dead simulation logic and dedicated CSS deleted; bundle size reduced.
- **Clean Contracts**: Zero references to `derivativesManager`, mock tokens, or bonding curve calculations remain in the codebase.
- **Verification**:
  - `npm run typecheck`: 0 TypeScript errors.
  - `npm run lint`: 0 ESLint errors.
  - `npm test`: 104 passed, 0 failed.
  - `node scripts/test-ledger.mjs`: 24 migrations + postflight check + 12 test suites + concurrency drills pass with 0 balance discrepancies.
  - `npm run test:drills`: Crash recovery, RPC partition, and backup/restore drills pass.
  - `npm run build`: Next.js Turbopack production build succeeds with all 178 static and dynamic routes.
  - `npm run test:browser`: 6 of 6 Playwright browser tests pass.
