# Cloudflare deployment and R2 cutover

## Configuration

- Worker: `dreambees-rooms`; intended custom domain: `dreambeesai.com`.
- Account: `33f8b2564698c222880cbad3e42decad`.
- Image binding: `STUDIO_IMAGES` → existing private `dreambees` bucket. Object namespace: `studio-artworks/<auth UUID>/<generation UUID>.png`.
- Build cache: separate private `dreambees-rooms-cache` bucket, created for this deployment.
- Supabase continues to hold identity, metadata, room membership and RLS policies. It no longer serves image bytes.
- Solana remains frozen in production, including its configuration and transfer endpoints.

R2 public access remains disabled. The unrelated `R2_PUBLIC_DOMAIN` in the supplied environment is deliberately unused: private-room images must not go through a public asset domain. Image URLs are stable application URLs; each read checks the caller's `studio_artworks` access before touching R2 and returns `private, no-store`. Publishing/unpublishing therefore changes access on the next request.

## Commands

1. `npm run build:cloudflare` — build OpenNext and strip private environment values from generated output. The output scan fails if supplied credentials appear anywhere in `.open-next`.
2. `STUDIO_MIGRATION_PROJECT=njrpbaormgcmqivdtrsq node --env-file=.env.local scripts/migrate-studio-images-r2.mjs` — copy any legacy objects and verify R2 checksums. Source data is retained.
3. `node --env-file=.env.local scripts/deploy-cloudflare.mjs` — populate versioned cache through S3 and deploy with Wrangler. Uses OpenNext's cache-key function from the lockfile-pinned adapter. This avoids a remote preview helper that stalled with the supplied account token.
4. `node --env-file=.env.local scripts/push-cloudflare-secrets.mjs` — upload only the Supabase server key and optional GALX/ICE configuration. Cloudflare management credentials, R2 access keys, and frozen financial secrets are never uploaded to the app.
5. Run the hosted probe below after deployment, then verify the domain and production freeze endpoints.

`npm run deploy:cloudflare` combines steps 1 and 3. Runtime secrets must be provisioned separately for the first deployment. No GALX key was provided, so generation remains unavailable until it is supplied as a Worker secret.

OpenNext normally copies `.env.local` into a generated server module. The sanitizer removes private values without modifying the user's environment file. Deploy through the repository scripts so the sanitizer runs. `.dev.vars` is ignored, contains only the local Supabase key, and is used for local Worker tests.

## Verification

- Next.js 16.3.4 / OpenNext 1.20.6 Worker build and Wrangler dry run pass. The adapter warns that Node middleware support is experimental; real route checks in workerd pass, including Supabase reads and the frozen wallet endpoint.
- PostgreSQL 17 migration/RLS/finance suite passes with migration 042.
- Inventory found zero source objects and zero artwork references. No historical bytes needed copying; the source bucket was retained.
- A temporary hosted Auth user, private room and generation receipt were tested with a local Worker. The fixture was uploaded to both remote R2 and the local R2 simulator; the application returned exact PNG bytes to the signed-in user, 404 to a guest, 200 after publication, and 404 after unpublishing. All temporary records and both R2 objects were removed. No GALX call was made.
- Hosted probe: `STUDIO_HOSTED_TEST_PROJECT=njrpbaormgcmqivdtrsq STUDIO_HOSTED_BASE_URL=https://dreambeesai.com node --env-file=.env.local scripts/test-studio-hosted.mjs`. For a local Worker, use `http://127.0.0.1:8787` and `STUDIO_TEST_LOCAL_R2=true`.

## Deployment status — 7 September 2026

The Worker is deployed and `https://dreambeesai.com` is live (HTTPS 200). Wrangler successfully bound the custom domain after the Cloudflare token permissions were updated. Initial deployment version: `dfcbce9a-0fe7-4024-8eb6-e17c080a2119`; the Supabase runtime secret was then provisioned through Wrangler secret bulk.

R2 is provisioned, the versioned Next.js build cache is uploaded, and migration 042 is applied in Supabase. The hosted probe passed against the production domain: authenticated private image streaming, guest denial, publication and unpublication, Auth, room CRUD, reservation idempotency and server-only completion. Temporary records and R2 objects were removed. The homepage returns 200; wallet, deposit, withdrawal, custody, history, treasury and wager checks return 404 as required by the production freeze.

`GALX_API_KEY` is still absent from the supplied environment, so paid image generation remains unavailable. No GALX request was made. Cloudflare management credentials and R2 access keys were not uploaded to the Worker.

References: [Cloudflare Next.js](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/), [OpenNext setup](https://opennext.js.org/cloudflare/get-started), [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/), [Worker custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
