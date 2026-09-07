---
version: 1
slug: "src-components-play-hivegame-tsx"
primary_target: "src/components/play/HiveGame.tsx"
related_targets: ["src/components/play/GameUI.tsx","src/components/play/play.css"]
---

# Luminous Hive

Mode: Experience. A player enters a paid creative visit, discovers eight visions, chooses once from each of four fixed pairs and keeps a four-image HoneyComb. Collection and entry are connected but distinct states.

Approved comps: `design-review/dream-hive/screens/D01.jpg` (landing) and `design-review/dream-hive/screens/D14.jpg` (finale); the full approved journey is in that review directory. Sources: `HiveGame.tsx`, `GameUI.tsx`, `play.css`, `contracts.ts`, `useGame.ts`. Captures: `.impeccable/review/build-*`.

The first viewport uses a dark atmospheric ground, oversized expressive title, authored vision teasers, porcelain-winged host and collection object. The journey moves through welcome/quote gate, Style or Chaos, contained visual style cards, real received-art reveals, four simultaneous pairs, assembly and collection. Full-image inspection never chooses. Acknowledgement fills each cell; no tournament ranking or rematch occurs.

The finale is a desktop grid: host left, HoneyComb center, reward/actions right; tablet actions occupy a lower full-width row. Mobile keeps both choices visible, uses dedicated four-cell progress and a smaller gate host clear of the heading. Actual italic emphasis and authored imagery belong to this direction.

Assembly lasts 750ms and reward presentation waits for settled Honey. Credits pay entry; Honey is separate. The host is a guide, not a generation/settlement authority. Resume preserves session choices; another visit requires a fresh quote and confirmed paid entry.

The `/api/play/hive` read/command/receipt backend, authorized image delivery, play-schema migration, durable worker and finance integration are implemented locally. Production deployment and service configuration remain separate; unavailable/recovery UI remains necessary. Explicit development `?preview=1` is labeled Local preview, contains synthetic data and cannot charge or settle real accounts. No backend or model logic lives in presentation. See `docs/backend-game-integration.md` for implementation and deployment requirements.
