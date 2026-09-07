# Approved DreamBees frontend

Implemented directions: Living Room for Rooms/Studio/Saved/Account; Split Arena with Witness for Battle Royale; Luminous Hive for Dream Hive. Design Wonderland is rejected and not routed or built.

## Running it

Run `npm run dev`. Existing Rooms, artwork, Saved, creator profiles and account flows use the existing configured backend. New games use the implemented `/api/play/*` routes and PostgreSQL game transactions. Apply migration043, configure prices and run the supervised worker as described in `play-operations.md` to activate live play. Until configured and healthy, paid entry stays closed.

In development, `/preview` links to `/dream-hive?preview=1` and `/tournament?preview=1`. These are explicit **local previews**: synthetic artwork attributions, balances, prices, votes, timestamps and outcomes. They do not charge, generate, vote or settle anything in production. Preview controls expose insufficient funds, failures, interrupted connections and pending rewards. Reset clears the local fixture, not account data. The fixture module rejects non-development execution; production query parameters cannot activate it.

The live routes never substitute sample competitors, wallet balances or rewards when an endpoint fails. Existing account-funded pools remain usable beneath the arena availability notice.

## Screen/state coverage

| Experience | Frontend states and behavior |
|---|---|
| Room first visit | Room identity, gallery/conversation, public/private access, creator gate, joined/browsing/archived state, saved room, explicit participation. |
| Create in a room | Persistent prompt, room direction/presets, prompt lineage, submitting/accepted/running/unknown/failed/succeeded receipt, actual image inspection, separate public publication. |
| Returning creator | Real artwork wall and conversation preview, live read refresh, conversation/audio, Studio identity/gallery/history, room return, inspect/remix/like/save/comment/publish actions. |
| Saved | Account-scoped saved rooms and artwork, search/paging, unavailable access, originating-room return. Hive visits link to their own collection. |
| Hive entry | Atmospheric landing/host/gate, actual quote eligibility, explicit payment, accepted transition, existing visit resume. |
| Hive dream | Style/Chaos portals, visual catalog and selection, generation membranes, received images, partial/unknown/recoverable generation, eight-image reveal. |
| Hive play | Four fixed pairs, direct choice, neutral full-image inspection, acknowledgement boundary, four filled collection cells, leave/resume. No rematches or winner ranking. |
| Hive resolution | Assembly, host celebration, pending/settled Honey, current separate balances, durable HoneyComb collection/detail, new paid entry for replay/revisit. |
| Battle admission | Event lobby/detail, eligibility/quote, explicit entry, pending random selection, locked image, selection recovery, waiting/watch. |
| Live arena | Authoritative intro/current timer, simultaneous images, live bar/numeric motion, direct votes and acknowledgements, locked/changeable policy, leader state, final countdown, close/tally/Witness/result/next without route churn. |
| Battle results | Ordered match history/ranking (no invented bracket), podium, positive/negative/pending ELO, pending/settled credit receipt and net effect, personal summary, persistent entry/results in lobby. |
| Recovery | Rejected action vs uncertain receipt, disabled duplicate actions, retained session/match, stale score and hidden clock while disconnected, refresh reconciliation, no automatic mutation replay. |
| Mobile / accessibility | Two opposing images remain simultaneous; inspection is separate from choosing. Visual style catalog, four-cell progress, native dialogs, keyboard focus, reduced-motion alternatives. |

## Motion boundaries

| Moment | Treatment | Authority boundary |
|---|---|---|
| Enter / host / gate | 650–850ms spatial entrance and accepted presentation | Accepted entry precedes gate acknowledgement. |
| Chaos / received images | 700ms world shift; 400ms received-art reveal | No fake progress pixels or reasoning text. |
| Choice | Immediate tactile selection, 400ms retained pair, filled cell | Acknowledged choices fill cells. Failed commands preserve the open pair. |
| HoneyComb | 750ms assembly → reward → host | Reward animation waits for settled Honey; artifact exists while pending. |
| Match intro | 450ms opponent entrance plus server countdown | Late joins skip expired ceremony. |
| Score / lead | 300ms scale-based bar, 360ms numeric interpolation, 320ms lead cue | Targets come only from authoritative totals. |
| Final ten / lock | Restrained timer pulse → stillness | Deadline disables voting before delayed close projection. |
| Witness / victory / next | Aperture motion, winner dominance, reset/recharge | No client ruling or invented advancement. |
| ELO / Credits | Numeric transition and receipt entrance | Positive/negative settled values come from receipt. |

Reduced motion removes spatial/pulsing animations and numeric interpolation; all content and controls remain available.

## Ownership and verification

`src/components/play/contracts.ts` defines the read/write boundary, `useGame.ts` owns transport and reconciliation, and `preview.ts` is an isolated development fixture service. No provider keys, financial formulas, vote aggregation or random paid-gallery selection are implemented in the browser.

Backend implementation map: `backend-game-integration.md`. Machine-readable required wire contract: `contracts/play-api.openapi.json`. The backend is now implemented in migration043, `src/lib/play`, the API routes and `src/services/play-worker.ts`. Deployment and production configuration are separate from the local implementation. See `play-operations.md`.

Checks: `npm run typecheck`, `npm run lint`, `npm run build`, `npm test`, and `npm run test:browser -- tests/browser/game.spec.mjs tests/browser/play.spec.mjs tests/browser/play-authority.spec.mjs`. Visual evidence is captured under `.impeccable/review/build-*.png`. Existing linter warnings in unrelated legacy tournament/prediction components are not new failures.

Review assets retain original provenance under `design-review`; optimized application copies and origin sidecars are in `public/art/hive`. Font licenses are in `public/fonts`.
