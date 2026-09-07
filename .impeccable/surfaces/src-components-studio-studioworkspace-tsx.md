---
version: 1
slug: "src-components-studio-studioworkspace-tsx"
primary_target: "src/components/studio/StudioWorkspace.tsx"
related_targets: ["src/components/studio/StudioNavigation.tsx","src/components/auth/AccountPanel.tsx"]
---

# Living Room

Mode: Operate. Players browse real room artwork, join a room, create, converse and return to their creations. Rooms, Saved, Studio, Account and artwork details share this direction.

Approved comp: `design-review/screens/L01.png`. Implemented evidence: `src/components/studio/living-room.css`, `StudioNavigation.tsx`, `StudioWorkspace.tsx`; final captures are under `.impeccable/review/build-*`. The comp remains the spatial authority; documentation does not waive a visual mismatch.

Desktop: horizontal navigation, compact account tools, large editorial room title, rust primary action, compact tabs/membership toolbar. A dominant left artwork and two stacked discoveries at right sit beside conversation when at least three real artworks exist. The first card uses one internal column, with the image stretched above its caption; search has a 200px width constrained by its container. The composer follows the artwork. Mobile: scrollable top navigation, first artwork spans the gallery, controls wrap and conversation follows content. There is no persistent rail or navigation-strip eyebrow.

The memorable moment is a preserved prompt resolving through its real receipt into inspectable artwork. Source/API content controls artwork, attributions, access, membership and activity. Empty collections remain empty. Creation, publication and battle admission are distinct operations; existing conversation/audio, remix, save, like, comment and profile functions remain available.

Living Room replaces the former Creative Clubhouse/cobalt rail direction. Design Wonderland is rejected. Game backend code is now implemented locally but is not yet deployed/configured; see `docs/backend-game-integration.md`. No synthetic room activity is a production fallback.

Final review disposition: **ship** for the scored frontend fixes. After the user-authorized final correction, the reviewer confirmed artwork begins at y=300 and all three artworks are visible at 1200×760, with no desktop/mobile regression in that review. This closes the prior opening-density finding at the review's scope; it is not a claim of pixel-identical reproduction or production backend readiness.
