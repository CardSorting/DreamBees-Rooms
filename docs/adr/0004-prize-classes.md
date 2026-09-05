# ADR 0004: Same-asset prize classes and funded bonuses

Date: 2026-09-05. Status: Recorded implementation; mixed-asset activation policy unapproved. Owner: product owner with finance maintainer.

## Context and implemented decision

Each battle can have distinct CREDITS, SOL_DEVNET and SOL pools. A player enters once using one asset. Global result order is filtered separately for each asset; only that asset's eligible finishers receive its prizes. There is no conversion and no claim that all entrants paid economically equivalent entry prices.

Per pool, deduct the configured fee from entry funds only. Distribute the net pool and pre-funded same-asset sponsor bonus using the configured positive basis-point weights. If fewer eligible winners exist, normalize the first N weights. Floor lower-place allocations independently and give the remainder to first place. No entrants for an asset means its bonus funding is returned. Cancellation refunds entries and sponsor funding in full without fees. Pool economics and bonus funding are frozen before opening.

## Example and product consequence

Illustrative, not production pricing: four entrants pay 100 credits each, fee is 5%, split is 70/30, bonus is 11 credits. Fees = 20; net prizes = 266 and 114; bonus = 8 and 3. Total 400 + 11 = 20 + 274 + 117. With one eligible finisher, that player receives the entire net pool and bonus.

In a mixed battle, a player last overall can still be first in their payment class. A lone SOL entrant can receive all net SOL even when others outperform them. This incentive must be accepted and disclosed, or mixed-asset battles must remain disabled. The recommended beta uses only CREDITS and no bonus campaign; minimum-field rules are a product decision still to implement if required.

## Alternatives and verification

A shared converted-value pool is rejected absent pricing, custody and conversion policy. Paying a global winner assets they did not enter with is not implemented. Separate single-asset battles simplify disclosure and are the recommended first-release configuration.

Evidence: `settle_battle`, `fund_battle_bonus`, `cancel_battle` in [migration 001](../../supabase/migrations/202609050001_wallet_battle_ledger.sql), [rule guards](../../supabase/migrations/202609050003_lock_financial_rules.sql). Test single entrant, empty asset class, short winner field, rounding, sponsored cancellation and conflicting results. UI must show asset-specific eligibility, fees and split before entry; it cannot promise one shared jackpot.

Revisit before mixed-asset activation, new bonus economics, tie handling or minimum-field requirements. Changing terms of an open battle is not an acceptable migration strategy.
