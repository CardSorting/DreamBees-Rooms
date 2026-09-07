# DreamBees

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Players create images, participate in shared rooms, manage a creator identity, save artwork and rooms, and enter account-funded battles.

## Product Purpose

Connect creation and competition within the existing Next.js application. The user explicitly authorizes a replacement frontend world while preserving backend behavior and route identities.

## Capabilities and Constraints

The creation loop is account sign-in, creator setup, room membership, image generation, receipt status, artwork inspection, and optional publication. Public room artwork is readable through the room; publication is a separate public release. Generation uses room style, 1024 × 1024, one image, at most 20 reservations per hour and one recent running request. It does not debit app credits. Unknown provider outcomes must not be replayed automatically.

Saved contains artwork and room bookmarks. Conversation, comments, likes, follows, invitations, presets, room settings, and audio already exist and must survive.

Battle entry uses only a battle ID and payment asset, reserves a place, and debits the account through existing APIs. No studio artwork relationship exists. The catalog exposes entry dates, capacity, state and pools, but no battle-specific rules or playable match definition. The only HTTP balance and receipt API is gated off in production with the Solana preview. These are existing integration limitations, not permission to change backend code.

Keep /rooms/mainstream, /watchlist, /u/me, /tournament and /profile; Dream Hive adds /dream-hive and /dream-hive/collection. Preserve existing server behavior and accounting contracts; the subsequently authorized game backend extends them through dedicated play routes, migration and worker.

Dream Hive and live Battle Royale now have a local backend implementation: migration043 adds the play schema; six `/api/play/*` read/command/receipt routes, authorized image routes, a durable worker and finance-ledger integration are present in the repository. This records implementation, not production deployment or configuration. Applying the migration, configuring services and running the worker remain deployment requirements. The existing funded battle pools remain available when the new arena is unavailable. See `docs/backend-game-integration.md` and `contracts/play-api.openapi.json` for implementation and operational boundaries.

Hive presents eight visions as four fixed pairs and stores four acknowledged choices in a HoneyComb; it does not rank winners. Credits and Honey are separate units. Arena separates competitor identity/entry from spectator voting and presents authoritative results. The host and Witness are presentation roles, never decision authorities.

Synthetic game data exists only in explicit development previews (`?preview=1`), labeled Local preview and unable to charge or settle real accounts. Live API failures never activate fixtures. Approved comp content does not establish real prices, votes, creators or rewards.

## Brand Commitments

DreamBees is a creative multiplayer game. The user delegates presentation decisions and requests bold frontend design, clear next actions, honest empty states, and no fabricated content, activity, statistics or game rules.

## Evidence on Hand

src/app/api/studio, src/app/api/battles, src/app/api/wallet, supabase/migrations, docs/studio-data-model.md and existing browser and SQL tests define the supported behavior.

## Product Principles

- Show real state and actual costs before actions.
- Keep players oriented across identity, room, creation and competition.
- Distinguish published artwork, personal request history, saved objects and battle entries.
- Preserve drafts and pending receipts; never substitute simulated success.

## Accessibility & Inclusion

Usable mobile navigation, keyboard operation, visible focus, semantic controls and reduced-motion support.
