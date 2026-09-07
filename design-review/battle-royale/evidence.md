# Battle Royale — design evidence and open contracts

This review visualizes the user’s intended Battle Royale game. It does not claim that the entire specified loop exists in production. Only the new `design-review/battle-royale/` directory is written by this phase. Source hashes are captured before design work and checked after rendering.

## Evidence ledger

| Experience | Inspected source | What is established / what is not |
|---|---|---|
| Current destination | `src/app/tournament/page.tsx` | Production route renders `BattlePools`. The older tournament managers are not proof of the current production loop. |
| Entry and credits | `src/app/api/battles/route.ts`; `src/app/api/battles/[id]/entry/route.ts`; `src/lib/money.ts`; finance entry/settlement migrations | Battle ID + asset entry reserves a place and debits credits. Catalog includes fee, entrants, capacity, timing, pool, funded bonus and shares. Entry handler does not link an artwork or check Studio eligibility. |
| Random gallery draw | `src/components/tournament/RankedFreestyleView.tsx`; `TournamentHubView.tsx` | A historical client prototype uses `Math.random`, sample fallbacks and client wallet mutation. It is design history, not an authoritative paid-gallery selection contract. The new specification supersedes that presentation, not the backend by implication. |
| Eligible images | `src/app/api/studio/[resource]/route.ts`; Studio artwork/read policies | A readable personal gallery exists. No inspected production entry handler defines eligible-for-battle artwork or durable selected-artwork persistence. Eligibility criteria must remain unspecified until defined; this design never invents “must be published,” minimum likes, ownership exceptions, or image age. |
| Match action ingestion | `src/app/api/battles/[id]/actions/route.ts`; migration 037 `submit_player_action` | Durable action recording exists, accepting move/score/submission/timeout. The HTTP route and underlying authorization are not an established anonymous/community spectator vote service. Spectator eligibility, vote uniqueness/changeability, self-voting, score read snapshots and match deadlines require explicit contracts. |
| Judge and authoritative result | `src/app/api/battles/[id]/judge/route.ts`; `src/services/judging/judge-worker.ts`; migrations 035–037 | Server-side judging exists. GET ruling exposes winning side, resolution type, scorecard, ruling time, settlement digest and tally attestation. The design’s Witness announces this authority; it is not another score or a generator of votes. |
| Ties | migration 037 `judge_settle_match`; prediction settlement routines; `src/lib/judging/engine.ts` | TIE is an accepted ruling. The entry-pool TIE branch contains a full-refund comment but does not itself show equivalent explicit refund ledger operations; do not promise completed refunds from that comment. The generic ranking engine has score/completion-time/penalty/seed-hash ordering, which must not be presented as the spectator-image tie-break rule. UI holds for the official tie outcome and settlement. No invented overtime, coin flip, advance or winner. |
| Tournament structure | finance rank/results/evidence relations; `src/lib/judging/engine.ts`; current battle catalog | Ordered outcomes exist. No inspected authoritative schema connects a gallery image to a multi-match event with defined bracket topology, round schedule and advancement. A legacy single-elimination graphic is not sufficient evidence. The review therefore shows ordered rank and a separately labeled proposed chronological match record. |
| ELO | migration 024 `finance.v_user_career_stats`, `get_user_career_stats`, `my_career_stats` | SQL exposes `elo_rating`, based on aggregate wins/losses/streak terms. This is not an established per-new-tournament before/after receipt. The design needs authoritative snapshots at entry and final resolution. It does not reimplement the rating formula in a client. |
| Balances and receipts | `src/app/api/wallet/route.ts`; `src/lib/solana-release.ts`; `src/lib/wallet-contract.ts` | Existing shapes support available balance, rank, award components, refund, returned and net amounts. The wallet HTTP API is disabled in production by the release gate. The proposed new lobby and resolution designs depend on a production-safe read contract later. No purchase/withdrawal mechanism is invented. |
| Persistence | entry/result/ledger records, Studio artwork IDs, current catalog | Existing account and financial state persists. Selected image, current tournament-match mapping, authoritative clock, per-spectator vote and resume routing are requirements of this specified experience, not existing client-state behavior that can be assumed. |

## Deliberate review assumptions

- **Voting:** one accepted, locked vote per spectator per match. This is a provisional interaction choice, not a discovered rule. The user was asked whether the vote should instead remain changeable. The review keeps that question visible.
- **Competitor self-voting:** not assumed. Competitor watch-only controls are shown as a separate perspective, with the policy explicitly unresolved.
- **Match format:** no single-elimination tree. The image matchup, its tally and a next-match queue demonstrate the intended event without inventing advancement rules. A match win does not automatically say “advanced to semifinal.”
- **Roles:** entry, locked artwork and personal resolution show Mira Vale’s competitor perspective. Voting states show a spectator perspective on the same event. A competitor can spectate other matches. The review must not be interpreted as granting self-voting.
- **Animation timing:** design proposals. Server readiness always wins over a presentation timeline. Suspense never manufactures a winner; delayed ruling/settlement holds an explicit pending state.
- **Sound:** the review is silent. Motion carries optional future sound cue timing without promising sound is implemented.

## Mock scenario / accounting continuity

All names, artworks as attributed to creators, prompts, image selection, timestamps, event schedules, totals, balances, ratings and rankings are synthetic review content. None is a production record.

Main scenario:

- Night Orchard: 50 credits to enter, 16 places. Pre-entry occupancy 15/16, then 16/16.
- Illustrative pool: 800 gross entry credits; 10% fee removes 80; 280 funded bonus yields 1,000 distributable credits. Example configured shares 60 / 30 / 10 produce awards of 600 / 300 / 100. The UI displays authoritative values; this arithmetic is only scenario consistency.
- Mira’s balance: 1,420 before entry → 1,370 after 50-credit payment → 1,970 after 600-credit award. Net tournament effect +550, not +600. Settlement does not debit the entry a second time.
- Main result: Mira ranked first. Illustrative rating 1,240 → 1,275 (+35). Negative alternative is a separate outcome: 1,240 → 1,225 (−15), no award, balance 1,370, net −50. These are not both outcomes of the same event.
- Match snapshots increase monotonically: 214/198 → 624/618 → 625/618 → 625/642 → 1,184/1,193 → 1,264/1,193 → 1,280/1,193 → 1,283/1,193 → final 1,284/1,193.
- Final main tally is 51.8% / 48.2%. A tied 1,200 / 1,200 is an alternate edge case. No local score or ruling randomness is used.
- Match history and sequential schedule are explicitly proposed event data. The final rank is shown without a fabricated tournament-score number, win/loss record, Elo tier, watcher count or elimination tree.

## Interaction and recovery contracts visualized

- Separate **tap feedback**, **vote sent**, **vote acknowledged** and **authoritative score update**. No optimistic addition to displayed vote totals.
- On deadline, lock controls immediately; freeze last-confirmed score. If the tally later reconciles late accepted votes, display that authoritative tally once, then hold it. No decorative votes after final tally.
- On payment uncertainty, reconcile the same entry. On selection failure after payment, retain the receipt and recover the selected image for that entry; no second debit or random client redraw.
- On connection loss, keep matchup IDs, artworks and confirmed vote; explicitly mark score stale and clock unavailable. Reconnect to current state, skipping old intro, judging or settlement animations where appropriate.
- On late spectator entry, join the current live time and score. The event never restarts locally.
- Refreshing a settled event shows a settled receipt, not another financial transaction. Unknown ELO or credit outcomes remain pending.

## Design assets and review mechanics

Images and fonts are copied from the previous review’s `assets/`; originals are untouched. `moth.png` is the previously generated review illustration. Lotus/orchid/portal are pre-existing repository artwork copied for mock display. Mira/Noor/Sol/Ivo are fictional attributions, not author claims. Font licenses accompany the copied font files; complete original provenance is in `../evidence.md`.

The Witness is an original geometric SVG design study: elliptical optical rings and an aperture. It has no independent scoring behavior.

`index.html` is a standalone, offline visual board. Its hotspots jump among authored screens. The motion reel runs a fixed, labeled sequence of mock snapshots, condenses waiting time and uses no backend calls. It is not a production component, vote simulator, payment system or game-state implementation.
