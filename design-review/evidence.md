# DreamBees design evidence

Design review only. No live services were queried. Existing source, backend, dependencies, PRODUCT.md and DESIGN.md were not edited. Content and visual directions here do not supersede approved product behavior.

## What the screens assume

| Capability | Repository evidence | Design consequence |
|---|---|---|
| Account and creator are separate | `src/components/auth/AccountPanel.tsx`; `src/app/api/auth/me/route.ts`; profiles resource | Email sign-in returns to the room; creator handle/name setup follows. Battle entry requires account authentication, not a Studio creator profile. |
| Public-room membership | `supabase/migrations/202609070038_studio_workspace.sql`; members resource | Browse before joining; explicit join unlocks creation and conversation. |
| Generation | `src/app/api/studio/generate/route.ts`; `src/lib/studio/gateway.ts`; reservation RPC | One 1024 × 1024 image, persisted room style prepended to prompt, one recent running request, 20 reservations/hour. No app-credit debit. |
| Generation uncertainty | generate handler and `docs/studio-data-model.md` | Preserve receipt; no fake percentage, preview pixels, queue position, guaranteed duration or automatic provider replay. A running receipt is not a durable background-job guarantee. |
| Artwork and publication | artworks/publications resources; Studio RLS | Public-room artwork is already room-readable. Publication is an explicit additional public release of image, prompt and identity. Private-room publication needs the same disclosure. |
| Remix | `studio_generations.parent_id`; reservation RPC | Prompt lineage plus a new text-to-image request. Not image-to-image editing. |
| Social actions | likes/comments/messages/follows resource handlers | Artwork comments and room conversation are separate contexts. Likes and follows carry no fictional progression reward. |
| Saved | artwork_bookmarks/room_bookmarks + invoker read models | Private bookmarks retain source context. Saving cannot bypass revoked room/artwork access. |
| Studio | profiles/artworks/generations/rooms read models | Personal cross-room work and private request history. It is not an isolated image generator. |
| Private collaboration | invitations resource; `studio_accept_invitation`; `studio_stage` | Accept invitation, private membership, owner style controls, audio listener/speaker roles; max 8 audio participants. Microphone permission only when enabling microphone. |
| Battle discovery | `src/app/api/battles/route.ts`; `src/lib/money.ts`; relational battle catalog migration 015 | Title, availability window, capacity, entrants, pool, bonus, fee and prize shares. Production catalog filters to CREDITS. |
| Battle entry | `src/app/api/battles/[id]/entry/route.ts`; `enter_battle` RPC | Battle ID + payment asset. Atomic account debit and reservation; response returns entryId. No artwork or prompt attachment. Duplicate/uncertain responses require refreshed server state, not simulated success. |
| Battle status | catalog `state` | Open, locked, settled, cancelled. Locked is not proof of playable live gameplay. Settled is not proof of the visitor’s prize. |
| Results and balance | `src/lib/money.ts`; `src/app/api/wallet/route.ts`; `src/lib/solana-release.ts` | Receipt schema includes ranks, prize/no_prize/refunded, returned and net amounts. Wallet API is unavailable in production. C07/M10 show the honest limitation; C08 is explicitly conditional. |
| Match infrastructure | `src/app/api/battles/[id]/actions/route.ts`; judge handlers, engine and migrations 035–037 | Action ingestion exists for move/score/submission/timeout, but catalog does not expose a battle-specific game definition or playable interaction contract. Do not invent a voting contest, image submission, tournament bracket, countdown round or battle controls. |

## Demonstration content

All screen content is mock design content, including names, messages, handles, artworks as attributed to creators, prompts, timestamps, balances/amounts, membership, titles, activity and room direction. This does not imply records exist in production.

- Mira Vale / @miravale: example visitor. Noor Kato and Sol Rivera: example creators.
- Community Stream is the surviving route. The real seed description is “Join the room and create your first image.” The shown richer positioning and “Surreal miniatures, tactile light” room style are design content; the seed does not establish that style.
- Night Orchard: example battle. 18 places × 100 credits = 1,800-credit gross entry pool. 10% fee and 200-credit funded bonus give 1,820 credits for an illustrative 60/30/10 split; example second-place receipt returns 546 credits, net +446. Later entry increases occupancy; C08 is an independent conditional receipt scenario, not a claim about that exact final entrant count.
- No fake balance is shown during payment review. Available funds are checked by the backend. No production top-up or withdrawal flow is invented.
- Screens are temporal design states. Their buttons are review hotspots, not functioning product actions. Inputs are illustrative, email does not send, generations do not call GALX, payments do not debit an account.

## Assets / provenance

All copied and generated assets are confined to `design-review/assets`.

- `moth.png`: generated with the built-in imagegen tool for this review. Original retained at `/Users/bozoegg/.codex/generated_images/01a07b76-d492-7fc1-9ac1-bc03af798ff2/exec-64f39ddf-8b23-4dee-ad48-f0033dc3345c.png`.
- `portal.webp`: copied from existing `public/art/dreamworld/portal.webp`; original untouched.
- `lotus.jpg`, `orchid.jpg`: copied from existing biomorphic JPGs in `public/assets`; original files untouched. Associated creator names are fictional demonstration attributions, not authorship claims.
- `editorial.ttf`: Cormorant Garamond from Google Fonts repository, OFL.
- `space.ttf`: Space Grotesk from Google Fonts repository, OFL.
- `inter.woff2`, `outfit.woff2`: copied from existing Next font build assets; original files untouched.

Exact image-generation prompt:

> Use case: stylized-concept. Create one exquisite square surreal artwork for a DreamBees UX design review, no UI and no text. A tiny scarlet observatory on the back of an enormous ivory moth, floating above a dark jade sea with small coral islands. The moth wings feel like sculptural pleated silk and the observatory like a handmade architectural model. A peach moon hangs low in the sea haze. Strong silhouette, poetic analog science fiction, painstaking miniature photography mixed with painterly textures, rich tactile detail, quiet strange wonder. Palette ivory, oxidized jade, tomato red, peach. No cyberpunk neon, no hexagons, no bee logos. Full bleed square composition, subject fills about 70 percent of frame.

## Review use

Open `index.html` in a browser directly; no server or application build is required. Click any screen to enlarge, use Previous/Next or arrow keys to step through that sequence, Escape to close. The review hotspots jump to related screens. Read the caption for alternate/error/role branches. PNGs in `screens/` are full-resolution static designs. PDF preserves all screens at legible scale.

Recommendation is provisional: Living Room, with Creative Game’s creation reveal and an optional Canvas exploration mode. Implementation is not authorized by this document.
