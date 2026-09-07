---
version: 1
slug: "src-components-play-battleroyale-tsx"
primary_target: "src/components/play/BattleRoyale.tsx"
related_targets: ["src/components/tournament/BattlePools.tsx","src/components/play/GameUI.tsx"]
---

# Split Arena with the Witness

Mode: Experience. Competitors enter an event and follow their locked artwork; spectators watch and vote within the authoritative policy. Personal consequences remain distinct from the shared match.

Approved comp: `design-review/battle-royale/screens/S10.png`; `S10.jpg` is the review page's displayed derivative. The wider approved journey supplies Witness, result and entry states. Sources: `BattleRoyale.tsx`, `GameUI.tsx`, `play.css`, `contracts.ts`, `useGame.ts`. Captures: `.impeccable/review/build-*`.

Two large simultaneous artworks anchor the live viewport. Coral and lavender establish left/right ownership; totals, score bar and server clock remain visible. Direct vote actions and separate inspection controls sit beneath the art. Mobile preserves the pair instead of turning it into a carousel. Intro, final countdown, stillness at close, tally, Witness, result and next-match reset stay in the arena without route churn.

The Witness is a geometric aperture presenting official results, never a client judge. Selection acknowledgement, leader cue and numeric interpolation only present authoritative data. The deadline disables voting; connection loss hides the clock and retains stale state with a recovery notice. No client outcome, bracket, advancement or vote policy is inferred.

Admission shows eligibility, price and explicit confirmation before a server-owned random artwork draw. Results include recorded match history/ranking, podium, ELO, Credits receipt and personal summary, with pending settlement distinct from success. Own-entry identification and spectator permission derive from the read model.

The `/api/play/tournaments` read/command/receipt backend, play-schema migration, durable worker and finance integration are implemented locally, with deployment/configuration still pending. Existing funded battle pools remain usable under the unavailable notice. Explicit development `?preview=1` is labeled Local preview and uses synthetic votes, prices, balances and outcomes without real transactions. Backend aggregation, selection, authorization, settlement and deployment requirements are documented in `docs/backend-game-integration.md`.
