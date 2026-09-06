# ADR 0002: Supabase identity; database-authorized financial commands

Date: 2026-09-05. Status: Recorded implementation. Owner: backend/security maintainer.

## Context and decision

Use Supabase email PKCE and native Solana Web3 authentication. A connected wallet is not a session, and signing an authentication message is not a token transfer. Resolve private API identity with server validation, use `auth.uid()` for user-owned SQL operations, and derive wallet identity from verified provider identities rather than editable metadata or a demo profile.

New Solana deposits and withdrawals additionally check the current provider key in `auth.identities` inside the financial transaction, with a share lock preventing an unlink from overtaking an accepted command. Historical deposits alone no longer authorize a new withdrawal. See [verification evidence](../evidence/g1-custody-contracts-2026-09-05.md).

Keep finance tables private with RLS and revoked client access. Grant narrow public security-definer RPCs with an empty search path. Treat session-refresh proxy as transport, not authorization. Authenticated users can call granted RPCs without Next, so essential admission/ownership rules belong in those RPCs. Service-only operations are a separate trust boundary, not safe merely because they are hidden from navigation.

## Alternatives

Do not build a custom SIWS parser or treat client wallet state as identity. Do not put a service key in the browser or proxy every financial operation with an unrestricted service role. Do not automatically merge email/wallet accounts by submitted address.

## Consequences and verification

Managed authentication reduces custom protocol code but still requires CAPTCHA, server rate limits, exact allowed origins and real-device tests. Existing injected-provider support does not imply universal mobile wallet compatibility. Account linking/recovery is deferred. Review operator least privilege separately from user RLS.

Evidence: [auth UI](../../src/components/auth/AccountPanel.tsx), [identity endpoint](../../src/app/api/auth/me/route.ts), [finance migration](../../supabase/migrations/202609050001_wallet_battle_ledger.sql). Required beta verification: two-account isolation, direct RPC denial of privileged commands, sign-in/expiry/sign-out and abuse recovery. [Supabase Web3 authentication](https://supabase.com/docs/guides/auth/auth-web3), [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits).

Revisit when introducing account linking, additional identity providers or changing granted RPC access. Those changes require ownership and recovery tests, not just a new login button.
