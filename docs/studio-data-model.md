# Studio workspace: PostgreSQL and Supabase

The studio is separate from the frozen Solana, finance, judge, and battle systems. Migrations `202609070038_studio_workspace.sql` , `202609070039_studio_collaboration.sql`, `202609070040_studio_private_room_returning.sql`, and `202609070041_studio_read_models.sql` add only `public.studio_*` objects and the private `studio-artworks` storage bucket. No finance tables or financial transactions are used for generation. The gateway's account pays for requests; the studio does not debit wallet credits.

## Current image storage

Migration 042 moves the application storage boundary to private Cloudflare R2. Image bytes use the existing `dreambees` bucket under `studio-artworks/<storage_path>`. `/api/studio/images/<artwork UUID>` checks Supabase RLS for every request before streaming R2 bytes, with `private, no-store` caching. Browser reads of the old Supabase bucket are disabled; the empty source bucket is retained. Earlier Supabase signing descriptions below are historical and superseded by this section. See [Cloudflare deployment](cloudflare-deployment.md) for the current status and commands.

## Relationships

“One-to-one action mapping” means every UI action has a database operation. Actual relational cardinality follows the data: a user has many rooms and requests, while a successful request has exactly one artwork (`unique(generation_id)`).

```mermaid
erDiagram
 auth_users ||--o| studio_profiles : identity
 studio_profiles ||--o{ studio_rooms : owns
 studio_profiles ||--o{ studio_members : joins
 studio_rooms ||--o{ studio_members : contains
 studio_rooms ||--o{ studio_invitations : invites
 studio_profiles ||--o{ studio_invitations : receives
 studio_profiles ||--o{ studio_generations : requests
 studio_rooms ||--o{ studio_generations : contextualizes
 studio_generations ||--o| studio_artworks : produces
 studio_artworks o|--o{ studio_artworks : prompt_remixes
 studio_artworks ||--o{ studio_comments : discussion
 studio_artworks ||--o{ studio_likes : receives
 studio_artworks ||--o{ studio_artwork_bookmarks : saved_by
 studio_rooms ||--o{ studio_room_bookmarks : saved_by
 studio_profiles ||--o{ studio_follows : follower
 studio_profiles ||--o{ studio_follows : followed
 studio_rooms ||--o{ studio_messages : conversation
 studio_rooms ||--o{ studio_presets : prompt_templates
 studio_artworks ||--o| studio_publications : public_release
 studio_artworks ||--o| studio_favors : curator_pick
 studio_rooms ||--o{ studio_presence : audio_participants
 studio_presence ||--o{ studio_signals : sends
 studio_presence ||--o{ studio_signals : receives
```

The composite foreign key `(generation_id, room_id, user_id)` prevents an artwork from being attributed to a different room or creator than its generation request. Generation provenance and image paths are server-only writes. Identity is always obtained from Supabase Auth, never trusted from a request body.

## Action mapping

| Feature / user action | Relation and operation | Authority |
| --- | --- | --- |
| Create or edit creator profile | `studio_profiles` insert/upsert | Own auth UUID; unique handle |
| Create room / personal studio | `studio_rooms` insert | Authenticated creator owns it; public or private |
| Edit room title, description, style / archive | `studio_rooms` column-limited update | Owner only; visibility and ownership immutable |
| Join public room / leave | `studio_members` insert/delete | Own membership; active public room |
| Remove member | `studio_members` delete | Room owner |
| Invite / decline / revoke invitation | `studio_invitations` insert/delete | Owner creates; owner or recipient deletes |
| Accept invitation | `studio_accept_invitation` | Recipient; expiry checked; membership and deletion atomic |
| Generate image | `studio_reserve_generation` → server claim → GALX → storage → `studio_finish_generation` | Active room member / owner |
| Review generation status | `studio_generations` select | Request owner only |
| Prompt remix | `studio_generations.parent_id` → `studio_artworks.parent_id` | Source must be readable; text-to-image, not image editing |
| Read / share artwork | `studio_artworks` + signed Storage URL | Room visibility/membership or explicit public publication |
| Like / unlike | `studio_likes` insert/delete | One like per creator and artwork |
| Comment / delete own comment | `studio_comments` insert/delete | Readable artwork; deletion by author |
| Save / unsave artwork | `studio_artwork_bookmarks` insert/delete | Private to saving user; cannot reveal revoked artwork |
| Save / unsave room | `studio_room_bookmarks` insert/delete | Private to saving user; room access required |
| Follow / unfollow | `studio_follows` insert/delete | Own outgoing edge; no self-follow |
| Room conversation / delete message | `studio_messages` insert/delete | Active room member writes; author deletes |
| Room prompt presets | `studio_presets` insert/delete | Owner writes; room readers use |
| Publish / unpublish to community | `studio_publications` insert/delete | Artwork author; explicit public disclosure in UI |
| Curator pick / remove pick | `studio_favors` insert/delete | Room owner; cannot endorse own artwork |
| Join / leave audio | `studio_stage` → `studio_presence` | Active member; up to 8 participants |
| Heartbeat / expired session cleanup | `studio_stage` | Own session; expires after 45 seconds |
| Raise / lower hand | `studio_stage` | Own session |
| Promote / demote speaker | `studio_stage` | Room owner |
| Connect audio peers | `studio_signals` insert/read/delete | Sender owns session; recipient in same room; recipient reads |
| Public feed / sitemap | Anonymous reads of real rows | Never uses visitor cookies or service key |

Likes and follower counts are computed from persisted relations. Curator picks are endorsements, not fabricated rank/REP rewards. Studio presets store instructions supported by the text-to-image gateway; the old sampler, CFG, seed, and step sliders are not presented as if GALX accepted them. Existing battle, betting, Solana, and judgment engine source remains preserved. Its demo managers are no longer imported by production routes. The live battle catalog and wallet keep using the existing account APIs.

## Generation lifecycle

1. Validate authenticated user, request body, server configuration, room membership and source access.
2. Reserve a client UUID atomically. Same UUID and same payload returns the existing request; a conflicting payload fails. Serialize quota checks per user: at most 20 reservations/hour and one recent running request.
3. Claim the request with a conditional `claimed_at IS NULL` update. A duplicate HTTP request cannot call the provider again.
4. Use the OpenAI SDK with `baseURL: https://galx.ai/v1`, model `openai-gpt-image-latest`, `response_format: b64_json`, `output_format: png`, `size: 1024x1024`, `n: 1`. Prefix the user prompt with the persisted room style.
5. Accept PNG base64 or an HTTPS image URL. Downloads pin a resolved public IPv4 address, reject private/reserved destinations and redirects, cap bytes at 20 MiB, and verify PNG signature.
6. Upload to private Storage at `<auth UUID>/<request UUID>.png`.
7. Atomically create the artwork and set the request to `succeeded`. Completion is idempotent and server-only.

Automatic SDK retries are disabled. After a claimed request encounters an ambiguous error, the receipt becomes `unknown`; it must not silently resubmit a paid call. A killed server can leave a `running` request, displayed as unconfirmed after ten minutes. Requests currently execute within the HTTP handler (240-second provider timeout, 300-second route budget); deployment must support that duration. There is no claim that a disconnected server process is a durable queue worker.

For reconciliation, check the GALX request history and Storage before issuing a new request. An object uploaded before DB completion uses a deterministic path; a trusted operator can complete the existing receipt after confirming the stored object. Never reset `claimed_at` or automatically replay an uncertain call. Signed image URLs expire after one hour; access revocation prevents new URLs but previously issued URLs remain usable until expiry.

## Audio and live updates

Studio records refresh every ten seconds. Audio uses a three-second signaling/heartbeat poll and browser WebRTC; audio bytes are never written to Postgres. Sessions and signals are relational, short-lived, and permission checked. Expired sessions are cleaned on stage actions; signaling rows expire after two minutes. Configure `STUDIO_ICE_SERVERS` with a production STUN/TURN service for users behind restrictive NAT/firewalls. Without a relay, direct peer connections may only work on compatible networks. Microphone permission is requested only when the user enables their microphone. No fake speaking indicators or fabricated online users are rendered.

## Apply and configure

1. Apply migrations 001–041 in filename order on a fresh Supabase project. The selected hosted project already has all 41 recorded; apply only future migrations there.
2. Keep `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configured.
3. Add server-only `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) and `GALX_API_KEY`. Never use the example `galx_live_your_gateway_key` as a real credential or put either server key into a `NEXT_PUBLIC_*` variable.
4. Optionally set `STUDIO_ICE_SERVERS` to a JSON array of RTCIceServer configuration for your TURN relay. Values are delivered only to signed-in browsers; use appropriately scoped/short-lived relay credentials.
5. Start the app, sign in at `/profile`, create your creator profile at `/u/me`, join Community stream, then generate an image. Create a private room and invite another creator to test membership and audio.

Local tests use a disposable PostgreSQL cluster with a minimal Supabase auth/storage contract and browser API fixtures. Hosted GoTrue, PostgREST, Storage upload, real GALX billing/output, and multi-device audio require a configured deployment and a live smoke test.

Primary references: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [OpenAI Images API](https://developers.openai.com/api/reference/resources/images). GALX model naming and gateway URL follow the supplied integration contract.

## Deployment verification — 2026-09-07

Applied all migrations 001–041 to `njrpbaormgcmqivdtrsq` (`rooms-bees`). Studio 038–040 were installed first; after the user requested full migration, the unchanged existing 001–037 were installed in one transaction with their history. Read-model migration 041 followed its PostgreSQL 17 authorization tests. Every migration is recorded in `supabase_migrations.schema_migrations`.

The database now includes the existing finance, custody, battle, prediction, and judging schemas, as well as 17 RLS-protected studio tables, three invoker views, and a private image bucket. These share Supabase Auth identity. Studio generation does not spend wallet funds and does not mutate battle logic. Only actual configuration was initialized: supported assets, existing engine configuration, and an empty Community stream. No customer financial state was copied from another project. No fabricated customers, battles, balances, or artwork were populated.

The hosted probe passed Auth sign-in, private-room INSERT RETURNING, generation reservation/idempotency, service-only completion, Storage upload and batched signing, invoker views, anonymous privacy, and the real battle catalog. Temporary probe records and objects were removed. The ignored `.env.local` contains the supplied public configuration and retrieved server key.

`GALX_API_KEY` remains absent. No paid GALX request was made. `STUDIO_ICE_SERVERS` remains absent; cross-network audio remains unverified. The application changes are local and build-tested; this database migration does not deploy the web application or configure its hosting environment.

For an opt-in hosted check: `STUDIO_HOSTED_TEST_PROJECT=<project-ref> node --env-file=.env.local scripts/test-studio-hosted.mjs`. It sends no email, makes no GALX call, and cleans up temporary records. Local SQL tests require PostgreSQL 15+ for invoker views; PostgreSQL 17 is preferred and the runner detects its Homebrew installation. Set `TEST_PG_BIN` for another installation.

## Read models and production boundary

`studio_room_cards`, `studio_profile_cards`, and `studio_artwork_cards` are security-invoker views: all underlying RLS policies apply as the caller. Aggregate counts and personal flags are calculated in PostgreSQL; creator metadata and signed image URLs are batched. A 50-artwork page uses at most three Supabase operations instead of several operations per card. Saved filtering and literal prompt search run on the server before pagination. Private room access is also tested through the views.

Studio refreshes commit a complete response only if it still belongs to the active load revision. Sign-out clears private display state. Requests have timeouts; ambiguous paid calls retain their idempotency receipt. These are HTTP polling flows, not a durable background job system.

The production dependency-graph test rejects imports of the old sample data, fake wallet/prestige state, and peer/generation simulators. Frozen prototype source remains in the repository for preservation, but is not reachable from production pages. Prototype tournament, prediction, and sportsbook routes redirect to the actual battle catalog; no invented rankings, matches, or wagering screens are rendered. Old fake room suggestions and image/statistic metadata have been removed from public error, manifest, and social pages.

## Image capability correction — September 8, 2026

GALX advertises one image-generation capability, `openai-gpt-image-latest`. Legacy Image 2 and Image 1.5 names do not establish two independently available models. The paired failures in `docs/evidence/credit-games-launch.json` are historical request observations, not a supported-model catalog. Never fall back between these names to retry an uncertain paid request.

The studio requests explicit base64 JSON and PNG because its storage contract expects PNG bytes. The gateway defaults to binary output when JSON is not requested. Existing generation rows retain their historical model label; that stored label does not select the current gateway request. Paid admission remains gated on completed image verification.

Deployment verification: Cloudflare version `4de078a7-36bb-4024-8aee-b15a9ed11d8b` includes the corrected client. A real client request returned HTTP 200 in 33.343 seconds with a fully decoded, visually inspected 1254×1254 PNG and no retained metadata. See [verification evidence](evidence/image-contract-repair.json). Paid Hive configuration was not changed. This verifies image delivery, not the complete paid-game transaction.

## Resilience audit — 2026-09-08

Internal maintainer notes. The following hardening is locally verified, not deployed.

- Generation UUIDs are sent as idempotency keys. SDK retries remain disabled; status checks never create another image.
- Receipt responses use a fixed public field projection. Generation reads require verified identity and an explicit owner filter; internal prompts, model fields and raw errors are excluded.
- Once claimed, ambiguous errors return an unconfirmed request ID even if persisting the error fails. Inline PNG/base64 is validated and bounded; arbitrary response URLs are not fetched.
- Offline submission preserves the draft. Pending receipts survive refresh in memory when browser storage is blocked. A full reload still requires working persistent storage.
- Status announcements, a Check status action, copyable request IDs, long-text wrapping and honest variable image dimensions improve recovery without suggesting automatic regeneration.

Validation: nine studio unit tests, 52 desktop/mobile browser tests, production build, and desktop/mobile visual inspection passed. Browser fixtures do not establish real paid-entry or database authorization behavior. The earlier real-image repair evidence remains in `evidence/image-contract-repair.json`; it predates this hardening. Paid Hive remains unchanged.

The gateway's retry receipts are process-local and time-bounded. A server restart or a lost artifact can still require manual reconciliation. This release does not implement durable exactly-once synthesis or an asynchronous recovery worker.

Patterns: [safe retries with request tokens](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/), [separate submission and status retrieval](https://learn.microsoft.com/en-us/azure/architecture/patterns/asynchronous-request-reply), and [accessible status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).

### Follow-up: refresh concurrency and response bounds

The next audit found that a 15-second refresh timer could repeatedly cancel 20-second status reads. Focus, reconnect and manual status checks now share the active read; account refreshes do not interrupt an active refresh. Explicit authentication changes still invalidate requests. A generation response invalidates older status reads before updating local receipts. This avoids stale read responses replacing a newer generation response without replaying generation.

Account JSON is capped at 64 KiB and balance JSON at 1 MiB, with deadlines covering body consumption. Malformed account responses fail closed with recoverable customer wording. Studio response envelopes reject primitive and array payloads. These browser checks supplement server authorization; they do not establish identity themselves.

The familiar product reference is [Google Docs' distinction between local and cloud-confirmed status](https://workspaceupdates.googleblog.com/2020/06/new-save-status-online-offline-google-docs.html). We retain explicit accepted, unconfirmed and completed image states; we do not claim Google's offline synchronization capabilities. This follow-up changes refresh behavior, not the visual identity or the durable recovery limitations above.
