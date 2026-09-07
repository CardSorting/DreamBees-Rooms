# DreamBees frontend rebuild

## Scope and recovery

Rebuilt the player experience inside the existing Next.js app, using its router, npm dependencies, fonts, scoped CSS, Supabase authentication and HTTP contracts. No backend implementation, application routes, migrations, dependency manifests or deployment configuration were changed.

The pre-edit worktree archive is `/private/tmp/dreambees-checkpoint.Gh5jLY/worktree.tar.gz`; its extracted comparison copy is `/private/tmp/dreambees-checkpoint.Gh5jLY/before`. The archive was created before editing and includes working-tree content, not just the last commit. It is private (mode 600) and includes local environment files: do not commit or share it. Copy it to private durable storage if longer-term recovery is needed; temporary storage is not permanent. Restore selected files from an extracted copy, never blindly overwrite subsequent work.

The original uncommitted `next-env.d.ts` change is retained. No commits or deployments were made.

## Connected player journey

- Persistent Rooms, Saved, My studio, Battle royale and Account navigation, with the existing development-only Wallet destination preserved behind its existing release gate. Mobile navigation stays above content and does not overlay the composer.
- Shared account, creator, generation receipt and available-balance state. Account changes clear private display state; focus, polling and confirmed mutations refresh relevant data. Unknown or failed balances are not shown as zero.
- Public room browsing; separate sign-in, creator-setup and membership gates. Creator setup returns to the originating room. Prompt, remix origin and conversation drafts survive route switches, reloads and recoverable failures in the same browser tab.
- A room composer with the actual room style, one 1024 × 1024 image per request and the backend's request limits. The implemented studio does **not** debit app credits; the generation gateway account pays provider costs.
- Accepted and generating receipts remain visible without fabricating progress. Jobs resume through reads on return, never another generation POST. The browser locks duplicate clicks, preserves request IDs, and requires explicit review before a new request after an uncertain attempt.
- Successful receipts reveal the actual readable artwork, its prompt and links to artwork details and My studio. Personal generation history is separate from room artwork and community publication.
- Creator setup asks for handle and display name. Established creators lead with identity and creations; editing is secondary. Artwork details retain prompt, room, lineage, likes, comments, saves and author publication controls. Unpublishing asks for confirmation naming the artwork. No unsupported artwork deletion was added.
- Saved retains both artwork and room bookmarks. Saves update only after backend confirmation. Conversation uses the existing message API and retains unsent text on errors. Existing room ownership/settings, invitations, presets, follows and audio controls remain present.
- Battle details preserve query-string deep links and browser history. They explain dates, capacity, actual cost, pool values and the exact action: sending `{ asset }` reserves an account entry; it does not submit existing artwork or start an image generation. A separate acknowledgement precedes the paid action. Confirmed entries and validated receipts drive participation and outcome displays.

## Existing limitations, deliberately not rewritten

1. **Live generation configuration:** the local environment did not contain `GALX_API_KEY`. Image delivery uses the existing authorized R2 streaming route and needs its deployment binding. This rebuild did not configure credentials, change the provider, or issue a paid generation. The HTTP handler is not a durable worker; uncertain or interrupted jobs need existing operator reconciliation.
2. **Production credits and receipts:** `/api/wallet` and its history routes are disabled in production by the existing Solana release gate. They are the existing HTTP balance/receipt integration. Production therefore shows credits unavailable and cannot show authoritative settled receipts through that integration. This task did not bypass the gate with direct browser database/RPC access, expose finance routes, or add credit purchasing.
3. **Playable battle phases:** the backend accepts account-funded entry and recorded match actions, but the catalog does not expose battle-specific player instructions or a usable gameplay definition. The UI discloses this before entry. It does not invent move controls, voting, brackets, judging rules, artwork submissions or automatic generation. Connecting a playable match requires a separately scoped integration decision.
4. **Historical battle discovery:** the catalog exposes open/locked battles, not a full terminal history. Same-tab confirmed entries remain visible if they disappear from the catalog, but disappearance is never interpreted as completion, winning or refund. Historical outcomes require a validated receipt; without the production receipt API, complete participation history across browsers is unavailable.
5. **Inaccessible saved objects:** database row-level security may hide both an item and its bookmark after access is revoked. The UI explains this; it cannot enumerate unavailable records the backend does not return. Readable room bookmarks whose room cannot be resolved get an unavailable state.
6. **External authentication and audio:** the existing email sign-in flow is preserved, but email delivery and real multi-user audio were not exercised against live services. `STUDIO_ICE_SERVERS` was not configured locally. No replacement auth or chat system was introduced.

## Verification

The browser suites use isolated API fixtures, not live user data. They exercise the actual rendered app and request contracts. Synthetic fixture artwork, identities, balances and battles exist only in tests and review screenshots, never the production frontend.

- `npm test`: passed all 176 unit tests, migration/rollback checks, PostgreSQL RLS and authorization tests, ledger/receipt contracts and concurrent entry/settlement/accounting tests.
- `npm run typecheck`: passed.
- `npm run lint`: passed with 11 warnings in untouched legacy components; no lint rules were weakened.
- `git diff --check`: passed.
- `npm run test:browser`: passed all 48 desktop/mobile checks (including all existing browser checks, unchanged).
- `npm run test:production-freeze`: production build passed; both production release-gate checks passed. Local test servers required sandbox approval to bind their ports; no configuration was changed to work around this.
- SHA-256 comparison against the pre-edit checkpoint: 237 protected files checked, zero differences. Scope includes all `src/app` routes/layouts/API handlers, server libraries, authentication utilities, services, contexts, data/types, proxy, database migrations, scripts, package files, Next/Cloudflare/TypeScript configuration, AGENTS.md and local environment files. Existing authentication functions in AccountPanel were preserved; only its UI and safe return-link state changed.
- Impeccable's manual detector ran once over the changed frontend and returned no findings. Desktop and mobile screenshots are in `.impeccable/review/`; these are fixture-based review evidence, not claims of live community activity.
- Independent finish review found no material visual changes needed and requested two state-transition fixes: isolating artwork by generation receipt and exposing creator-lookup retry in My studio. Both were implemented with desktop/mobile regression coverage. The reviewer's final disposition was `ship`, scoring both fixes resolved; this is not a certification of live infrastructure readiness. DESIGN.md and `.impeccable/design.json` record the built visual system.

Browser coverage includes public/empty rooms, signed-out return links, creator setup and room joining, creator-lookup failure/retry, draft persistence, pending/successful/failed/unknown generation states, result isolation across successive requests, duplicate prevention, result inspection/publication/unpublication, saves and message failures/recovery, query search/pagination/back/reload, account sign-out privacy, insufficient credits, rejected and confirmed battle entry, locked states, confirmed receipt outcomes, unavailable images and balances, responsive layout and browser errors.

Live paid generation, real email delivery, production credit history and playable battle completion are **not** claimed as verified end to end.
