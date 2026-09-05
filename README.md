# DreamBees Rooms

A room-based creative competition app built with Next.js and Supabase. The repository currently combines a browser-driven product prototype with real account authentication and a database-enforced credits/Solana ledger. It is **not yet an end-to-end, authoritative competition or a production SOL custody service**.

Start with the [documentation index](docs/README.md), [architecture](docs/architecture.md), and [rolling roadmap](docs/roadmap.md). The recommended initial release is a narrowly scoped credits-only closed beta; that product scope is proposed, not an already enabled release mode.

## Development

Install dependencies with `npm install`, create `.env.local` using [.env.example](.env.example), and follow [Supabase setup](docs/supabase-setup.md). Never put server secrets in `NEXT_PUBLIC_*` variables.

```sh
npm run dev
npm run typecheck
npm run build
node --test scripts/test-money.mjs
```

Development startup leaves other listeners alone. Select a port with `npm run dev -- --port 3100`. The existing `lint` script still needs replacement for this Next.js version.

Run `npm test` with Node.js 24+ and PostgreSQL 14+ tools (`initdb`, `pg_ctl`, `psql`) on PATH, as a non-root user. This creates and removes its own disposable database without loading application credentials or connecting to the linked Supabase project. If needed, set `TEST_PG_BIN` to the directory containing those three PostgreSQL binaries. See [verification evidence and limitations](docs/evidence/g1-ledger-2026-09-05.md) and [release verification](docs/release-readiness.md).

## Working agreement

Read [AGENTS.md](AGENTS.md) and the installed Next.js guides before changing framework code. Preserve unrelated worktree changes. Record meaningful boundary or financial-policy changes in an [ADR](docs/adr/README.md); do not add a new feature merely because the prototype has a route for it. Apply the [release scope filter](docs/release-scope.md) first.
