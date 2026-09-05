# Supabase setup

Reviewed 2026-09-05. This guide owns environment and authentication integration.
See [Wallets and battle pools](wallet-and-battle-backend.md) for financial mechanics,
[architecture](architecture.md) for trust boundaries, and [release readiness](release-readiness.md)
for dated evidence and outstanding gates. Documentation is not launch approval.

The app has cookie-based Supabase authentication, browser and server clients,
and a Next.js 16 session refresh proxy. `/profile` is the account entry point;
public demo portfolios remain under `/u/[handle]`. `/wallet` now reads the real
internal ledger and the ranked page exposes real pool entry. Rooms, generation,
chat, predictions, portfolios and the legacy wallet/battle managers still contain
demo behavior. Real pool admission is not yet connected to authoritative gameplay.

## Environment

Run `npm install`; the Supabase packages are already dependencies.
`.env.local` contains the supplied project URL and publishable key and is ignored
by Git. Set the same two values in your hosting environment before building.
Use `.env.example` as a template. Never use a service-role/secret key in a
`NEXT_PUBLIC_` variable.

## Enable email-link sign-in

In the project's Supabase dashboard, Authentication → URL Configuration:

1. Set Site URL to the deployed app's canonical origin.
2. Add `http://localhost:3000/auth/callback` and the deployed
   `https://YOUR_DOMAIN/auth/callback` to Redirect URLs. Add a separate exact URL
   if your development server uses another port.
3. Keep the standard email confirmation link (`{{ .ConfirmationURL }}`) in the
   Magic Link and Confirm Signup email templates. The browser client uses PKCE;
   `/auth/callback` exchanges the returned `code` for session cookies.
4. Configure production SMTP and review Supabase's email rate limits. Default
   email delivery may be restricted to your project team's addresses.

These dashboard settings cannot be changed with a publishable key. In the preceding
implementation session, email auth and signup were enabled and the redirect allowlist
was updated, but the last observed hosted Site URL still used localhost. Production
mail templates/delivery and SMTP were not proven. Recheck hosted settings before release;
the local `supabase/config.toml` does not prove the live configuration.

## Solana sign-in and abuse protection

Native Supabase Web3 sign-in is integrated with installed Phantom, Backpack,
Solflare and compatible injected wallets. Configure the exact sign-in URI and
domain-root URLs required by provider allowlist validation; avoid production
wildcards. Signing the authentication message does not move funds. Email and wallet
sign-ins may create different accounts; automatic linking is not implemented.

`scripts/supabase-auth-config.mjs` inspects selected hosted settings by default;
`--apply` mutates them using privileged access. Review the script's intended origins
and rate-limit changes first. Never put management credentials in the client app.
Earlier configuration enabled Solana and set the Web3 limit to 10 per five minutes
per IP; verify again before launch. Auth limits do not throttle all financial RPCs.

The frontend CAPTCHA integration passes a Turnstile token to Supabase Auth.
Provision the widget/site key, deploy the client integration, then enable the
matching provider and secret in Supabase and test both sign-in methods together.
Supabase verifies the token; do not consume it in another verification hop.
CAPTCHA provisioning/activation remained incomplete at the last implementation check.

The account form supports new and returning users, pending states, a resend
cooldown, network errors, invalid-link recovery, and sign-out on this device.
Open email links in the browser that requested them, which holds the PKCE verifier.
The UI cooldown supplements Supabase's server-enforced rate limits.

## Use the clients

Client Components:

```ts
import { createClient } from '@/utils/supabase/client';
const supabase = createClient();
```

Server Components, Server Actions, and Route Handlers:

```ts
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
const supabase = createClient(await cookies());
```

Create a new server client for every request. `src/proxy.ts` calls
`updateSession`, which verifies claims and propagates refreshed cookies to both
the request and response, including the SSR package's cache prevention headers.
Proxy is session plumbing, not the authorization boundary. Verify identity in
every private handler and enforce ownership through database policies or narrow
authorized RPCs. Finance tables are private with no client table grants; authenticated
clients can invoke their granted RPCs directly without passing through Next handlers.
`GET /api/auth/me` demonstrates server-verified identity with a minimal response,
401 for guests, and `Cache-Control: private, no-store`.

Do not cache authenticated responses in a CDN, Next.js cache, or service worker.
Auth callback handlers must return `private, no-store` when writing cookies.

## Do not add sample features to the release

The app's home page still opens its room stream. The sample `todos` table is not
an existing feature, so no production table was created for it. Add only tables
required by the [selected release loop](release-scope.md), with reviewed migrations
and isolation tests. Use disposable development resources for fixtures, never the
linked live project. Do not blindly replay initial migrations on an existing schema.

Before exposing any table, add an owner column referencing `auth.users`, enable
RLS, grant only required operations, and use policies comparing `auth.uid()` with
the owner. Verify that a second account cannot read or mutate the first account's
rows. Generate TypeScript database types from the established migration schema;
this remains a hardening task rather than a completed generation pipeline.
Never trust the demo profile name, a submitted user ID, or browser balances as
proof of identity or ownership.

## Verification

Run `npm run typecheck` and `npm run build`. Start the production app with
`npm run start -- --port 3100`, then run `node --test scripts/test-supabase.mjs`
for guest identity, cache headers, callback recovery, and canonical redirects.
Use `TEST_BASE_URL` to target a different local port. In the running app, `/profile` should
show the email form and `/api/auth/me` should return 401 to a guest. Complete one
email-link sign-in, reload, and confirm `/api/auth/me` returns only your ID and
email/wallet identity fields. Check an expired link, rate-limited resend, offline retry, sign-out, and
session refresh after access-token expiry. End-to-end email delivery and expired
session refresh require a real test account and configured dashboard settings.
The full test matrix and current reproducibility gaps are in [release readiness](release-readiness.md).

References: [Supabase SSR clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs),
[passwordless email authentication](https://supabase.com/docs/guides/auth/auth-email-passwordless).
