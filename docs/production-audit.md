# Production audit — 7 September 2026

The database is fully migrated through 041. The web application changes are local; a successful database migration does not publish the site.

## Findings and implemented changes

| Finding | Change | Evidence |
| --- | --- | --- |
| Legacy shell generated simulated peers and sample account state | Replaced production shell with persistent studio navigation | Route dependency test rejects prototype data/simulator imports |
| Prototype tournament, prediction and sportsbook pages displayed fictional people, rankings and matches | Redirected prototype URLs to the actual battle catalog; preserved engine and payment API source | Desktop/mobile redirect and empty catalog checks |
| Sample social images, room recovery links and manifest art remained | Replaced with product identity, actual routes, and plain recovery copy | Source audit, production build |
| Gallery made several HTTP database calls for every card | Added three RLS-preserving invoker views and batch creator/image signing | PostgreSQL 17 policy tests and hosted PostgREST/Storage probe |
| Saved items required one artwork request per bookmark | Filter saved artwork in SQL before pagination | API implementation and private access tests |
| Search only inspected the current page | Apply literal prompt search server-side before pagination; debounce input | API filter review |
| Room creation and conversation competed for attention | Persistent navigation, Gallery/Conversation sections, explicit creation destination and visibility | Desktop/mobile screenshots, keyboard-visible focus and skip link |
| Stale asynchronous responses could mix room state | Commit complete current-revision responses; clear private state on auth changes; bound requests | Implementation review and regression suite |
| Personal action state depended on first 50 records | Scope membership, follow, and room-save lookup to the current user and target | API query review |
| Health readiness treated missing-table errors as success | Verify the actual studio read contract and return 503 on any query error | Implementation review |

## Patterns used

[Midjourney’s folder workflow](https://docs.midjourney.com/hc/en-us/articles/34580542725645-Using-Folders) keeps the destination of new generations visible. The room composer now names its destination and public/private visibility.

[Slack’s discussion design](https://slack.engineering/weaving-threads/) separates focused discussion from the main channel context. Gallery and conversation now have explicit navigation, so audio/chat do not crowd the creation surface.

[Supabase migration guidance](https://supabase.com/docs/guides/deployment/database-migrations) treats migration history as the schema deployment record. All 41 migrations are tracked on the selected project; the existing engine migrations were applied unchanged.

These are specific product patterns, not a claim of feature parity, accessibility certification, or production SLO compliance.

## Validation and remaining launch work

- 175 Node tests pass, including the production dependency boundary and GALX SDK request contract.
- Full PostgreSQL 17 migration, RLS, finance reconciliation, and concurrency suite passes.
- Hosted Auth, private room CRUD, generation receipt, service-only completion, Storage batch signing, read views, and anonymous privacy checks pass. Temporary records were removed.
- Hosted read-only finance postflight reports zero account, pool, receipt, wire, or asset-balance mismatches.
- 16 desktop/mobile browser checks pass. Production build and typecheck pass. Lint has zero errors; remaining warnings mainly concern preserved prototype source and image elements.
- No real GALX key is configured, so no paid provider request has been verified. Requests currently run in the HTTP handler, not a durable queue. Hosting must support the 300-second route budget; uncertain provider results require reconciliation.
- TURN is not configured; multi-device audio across restrictive networks remains unverified.
- Frozen prototype source and its assets are retained in the repository, but production pages do not import its simulated data. Actual user content starts empty; no invented customers, funds, artwork, or competitions were inserted.
