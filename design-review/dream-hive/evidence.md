# Dream Hive — design evidence and boundaries

Design review only. Design Wonderland was explicitly rejected and replaced by this feature. No source, backend, app configuration or production component was edited. Review artifacts live in this folder.

## Repository evidence

| Existing capability | Inspected source | Implication for the review |
|---|---|---|
| Single-image generation | `src/app/api/studio/generate/route.ts`; `src/lib/studio/gateway.ts` | One finished 1024×1024 image per request. Authenticated user, room and prompt required. No Hive eight-image set or progressive-preview contract. |
| Generation receipt and idempotent reservation | `supabase/migrations/202609070038_studio_workspace.sql`; generate route | Stable request ID, claim and running/succeeded/failed/unknown state. Ambiguous provider work is not replayed automatically. A running receipt is not a background-session orchestration guarantee. |
| Current Studio quota and economics | `studio_reserve_generation` in migration038 | One recent running request and quota apply; no app-credit debit in this inspected Studio reservation. Hive entry pricing cannot be derived from it. |
| Credits | `src/lib/money.ts`; battle entry handlers and finance migrations | App Credits exist for account-funded battle entry. That transaction contract does not authorize a Hive charge. Wallet API production availability is gated; a real quote/balance read must be established for Hive. |
| Artwork lineage and bookmarks | Studio artwork/generation tables and resources | Single-artwork lineage/bookmark capabilities are not a four-image session collection, paid replay, or Honey ledger. |
| Dream Hive / Honey | Search of `src` and `supabase` found no matching capability | Session entry, mode, eight-image set, pairs, choices, HoneyCombs, Honey reward and durable replay are proposed. No screen claims those mechanics already run. |

No production services were queried. The code inspection grounds the boundaries; it does not validate an unreleased game.

## Design decisions and mock scenario

- Account example: Mira Vale, @miravale. This review begins with a signed-in player; an authentication journey is outside this game-specific board.
- Entry 40 Credits. Available 120 →80 after accepted entry. Completed visit awards illustrative 25 Honey; Honey 180 →205. Credits remain80. Playing again requires a second explicit 40-Credit confirmation, leaving 40 Credits and 205 Honey.
- These amounts are demonstration values, not current pricing or real reward logic. Production must display an authoritative quote, payment outcome and settlement. No cash equivalence, Honey redemption, top-up or currency conversion is invented.
- One accepted entry creates one durable proposed visit. Retries/recovery use the same session and never silently charge a new entry. Unknown payment/provider/choice outcomes must be reconciled before replay.
- Four fixed pairs: (moth, stair), (lotus, glass pear), (orchid, whale), (garden portal, raindrop chair). Main choices are moth, pear, whale and portal. Eight unique source images; four selections, no rematches or final winner. Alternate screenshots are independent branches.
- Source style example: Surrealism. The second collection item is a separate illustrative prior CHAOS visit. CHAOS is an emergent direction, not a random catalog entry. No hidden style recipe or personality diagnosis is exposed.
- No backend progressive pixels exist today. Waiting membranes indicate empty slots. Received complete images replace them. The sequence never fabricates low-resolution artwork or internal reasoning to impersonate real progress.
- Pair art is equal-sized on desktop. Mobile uses simultaneous portrait crops with dedicated full-square Inspect views. Inspection does not choose an image. Completed collection inspection preserves collection context and balance.
- Four collection cells are the progress indicator. Energy traces on selection are visual collection feedback, not per-choice Honey awards. Honey increments only when the completed visit is settled.
- Pending reward collection retains 180Honey and a pending label. Collection storage, session access rules, exactly-once entry/reward semantics, batch recovery and durable choice acknowledgments require future backend contracts.
- Existing HoneyCombs are not charged again to inspect. Revisit/Play Again return to a new explicit entry gate. The original remains kept.
- This HTML is an offline screen review with authored hotspots and a motion study. It does not implement the game, collect preference data, call providers, charge accounts or save real collections. The worked catalog hotspot uses Surrealism; other samples are visual exploration.

## Assets

All art is mock design content. Usernames and collection attributions are fictional. Generated images are made with the built-in image-generation tool for this review; exact prompts and source paths are in `asset-provenance.json`.

- New: host, staircase, glass pear, floating whale, raindrop chair, ink specimen, clay specimen, woodblock specimen. Host transparent-background edit preserves the generated character and is used in the screens.
- `moth.png`: generated for the earlier DreamBees design review, copied here. Original prompt and source are retained in `../evidence.md`.
- `lotus.jpg`, `orchid.jpg`, `portal.webp`: copied from prior design-review assets, themselves copied from existing `public/assets` and `public/art/dreamworld/portal.webp`. Originals untouched. They do not imply real creator ownership.
- Fonts: local Inter/Outfit from prior review assets; Cormorant Garamond and Space Grotesk, with OFL license files copied alongside them.
- Art frames, pass and Honey icons, cell geometry and transitions are authored design graphics in this standalone review, not production components.

## Motion / reduced motion

Sixteen before/transition/after storyboards specify timing, movement, authoritative-state boundaries and a reduced-motion alternative. The interactive reel uses authored mock state snapshots; holds are condensed and not latency promises. The MP4 is a silent held-frame animatic for pacing, not a claim of fully animated production behavior. No sound is generated.
