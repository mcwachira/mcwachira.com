# Portfolio engineering audit

Audit performed on 14–15 November 2026 against the existing Next.js 16.4.5 application. Existing uncommitted design/content edits were preserved. No production records, database policies, accounts, deployments or credentials were changed.

## A. Executive summary

The mobile menu failure was reproduced in a real Edge browser: its fixed panel was **1 pixel high** because a backdrop-filtered header established its containing block. The panel now sits outside that filtered element, fills the viewport below the header, and retains the existing appearance. Keyboard focus, Escape, scroll locking, route changes, theme controls and breakpoint transitions were repaired and tested.

The audit also found substantial drift between database types/admin queries and the deployed schema, missing publication filters, unsafe external frontmatter support, broken theme initialization, stale settings invalidation and incorrect HTTP statuses for missing dynamic content. These application issues were corrected. The production build succeeds.

Full production approval remains conditional on staging verification of authentication, RLS and contact persistence; configuring the writing repository and notification recipient; and enforcing distributed abuse limits where multiple server instances are used. Optional post tags/featured flags need the reviewed, unapplied database migration.

## B. Issues discovered

| Area | Issue | Severity | Root cause | Status |
|---|---|---|---|---|
| Navigation | Mobile panel opened but was effectively invisible | High | Header backdrop filtering confined fixed descendants to a 57px containing block; panel started at 56px | Fixed; browser reproduced and retested |
| Navigation | Theme/close controls excluded from focus cycle; resize could retain scroll lock | High | Focus scope covered only the panel; no breakpoint cleanup | Fixed; scope includes controls and panel, with one resize subscription while open |
| Navigation | Route-reset effect failed lint; active links lacked visible differentiation | Medium | Synchronous state update in an effect; missing active styling | Fixed; route-keyed state and active styling |
| Accessibility | Invalid dialog role and brand accessible-name mismatch | Medium | Dialog role on a header; explicit brand label omitted visible desktop text | Fixed; dialog container wraps a native header and panel; natural link name |
| Theme | Initial theme script never executed | High | next-themes initialization script marked `application/json` | Fixed; normal initialization restored |
| Theme | Selection semantics and hydration-dependent state | Medium | Radio roles without radio keyboard behavior; server could not know saved theme | Fixed; native buttons with pressed state and hydration-safe selection |
| Database | Project administration queried/wrote nonexistent `verification` | High | Generated types and UI assumed an extra database column | Fixed; persist verification in existing project JSON and default unset values to needs-review |
| Database | Post administration expected nonexistent `id` | High | Deployed posts use slugs; actions and routes assumed UUID identifiers | Fixed; slug identifies records and editor URLs follow slug changes |
| Database | Contact insertion and status changes wrote nonexistent `read` | High | Schema has status, not a separate read flag | Fixed; existing status represents read state |
| Publication | Experience and skill queries ignored publishing flags | High | Existing `is_published` columns were absent from types and public filters | Fixed in public queries and Q&A context |
| Authorization | Several nested admin reads depended on layout protection | High | Nested server renders can execute independently of the layout gate | Fixed; each read and every mutation verifies user and role |
| Authentication | Session refresh and OAuth code exchange missing | High | Server client referred to an absent Proxy; callbacks returned to ordinary pages | Fixed in source; real provider/session lifecycle requires staging verification |
| Contact | Anonymous submission depended on reading private inbox rows | High | Rate checks selected inbox rows; insert requested a returned row | Fixed; insertion requires no SELECT, and bounded process-local limits replace private reads |
| Contact | Repeated attempts could create duplicate enquiries | Medium | No stable attempt identifier or synchronous submission guard | Fixed; single-flight client guard and stable database IDs; fixture tests pass |
| Contact | Initialization and validation failures were poorly announced | Medium | CSRF loading failure only logged; invalid field focus absent | Fixed; initialization feedback, field bounds, first-invalid focus and live summary |
| Writing security | JavaScript frontmatter could execute | High | gray-matter includes an eval-based JavaScript engine | Fixed; executable frontmatter engines explicitly reject input |
| Writing | Client renderer imported RSC MDX compiler; external JSX unrestricted | High | Client/server boundary misuse and no static markup allowlist | Fixed; server rendering, expressions/imports/spreads/handlers rejected, trusted static components retained |
| Writing | Branch mismatch, private raw fetch problems, filename/slug mismatch | High | Listing ignored branch; detail assumed filename equaled frontmatter slug | Fixed; shared published registry, branch-aware listing and authenticated private raw API |
| Writing | Optional/date/frontmatter issues and malformed external files | Medium | YAML date objects rejected; optional SEO types unchecked; no bounded retrieval | Fixed; date normalization, validation, timeout/size bound and per-file isolation |
| Resilience | Missing services could crash the homepage or leave blank sections | Medium | Unconditional configuration/client creation and uncaught project fetch failures | Fixed; profile defaults, explicit empty states, logged failures and recovery UI |
| SEO | Dynamic missing content returned streamed HTTP 200 | Medium | Existence checks happened after streaming began | Fixed; metadata calls notFound and resolves before headers; actual 404 verified |
| SEO | Duplicate homepage title, missing social image, inaccurate last-modified dates | Low | Title template reapplied to full homepage title; no image; current time used as update time | Fixed; absolute home title, generated images and real project timestamps |
| Accessibility | Invalid article image/table markup; low-contrast accent text | Medium | Block figure inside Markdown paragraphs; caption outside table; lime used as text on paper | Fixed; semantic markup and a readable accent ink token |
| Rendering | Three.js could not interpret theme colors | Low | Browser returned lab()/oklch(), unsupported by Three.Color | Fixed; canvas converts computed colors to RGB |
| Caching | Settings changes left cached public settings stale | Medium | Path revalidation omitted the settings cache tag | Fixed; explicit tag invalidation |
| Q&A | Environment name and content source differed from documentation/site | Medium | Only legacy Gemini key accepted; DB posts differed from public GitHub writing | Fixed; documented key plus legacy fallback, published GitHub context and shared cache tags |
| Security | Basic browser security headers absent | Medium | No header configuration | Fixed; nosniff, frame denial, referrer/permissions policies; server signature removed |
| Dependencies | Moderate minimatch advisory | Medium | Transitive installed version 10.2.6 | Fixed with scoped 11.0.1 override; no blanket upgrades |
| Dependencies | Low deepmerge advisory, no published patch | Low | shadcn CLI dependency | Pending upstream; CLI moved to development dependencies; production audit has zero advisories |
| Admin metadata | Tags/featured fields do not exist in database | Medium | UI offered fields absent from deployed schema | Pending migration; basic operations omit absent fields; unsupported metadata fails before a write |
| Abuse prevention | Counters are process-local | High for multi-instance deployment | No shared limiter service or atomic database limiter configured | Pending deployment configuration; limits are explicitly documented |
| Database security | Actual RLS and role-function semantics not independently proven | High release gate | No schema/policy export or authenticated staging session | Pending owner/staging verification; access controls were not weakened |

The default noindex behavior, escaped JSON-LD, published project filtering, server-only credentials and independent handling of Resend failures were retained. No booking/calendar feature was invented.

## C. Files modified

Paths below identify this audit's edits, including edits layered over existing user changes.

| File | Purpose |
|---|---|
| `.gitignore` | Ignore local browser profiles, screenshots and audit output |
| `AGENTS.md` | Next dev automatically appended its enabled feedback instructions |
| `README.md` | Document tests, publication, actual schema, callback, migration and limiter constraints |
| `eslint.config.mjs` | Exclude generated audit artifacts from source linting |
| `next.config.ts` | Security headers, server signature removal and blocking metadata for correct status codes |
| `package.json` | Add Node test command; classify existing shadcn CLI as development tooling |
| `pnpm-workspace.yaml` | Scope the verified minimatch security override |
| `pnpm-lock.yaml` | Record targeted dependency changes |
| `src/components/site-nav.tsx` | Repair panel containing block, keyboard/focus behavior, active state and cleanup |
| `src/components/theme-provider.tsx` | Restore executable theme initialization |
| `src/components/theme.tsx` | Hydration-safe pressed buttons with native keyboard behavior |
| `src/components/hero-scene.tsx` | Convert computed theme colors for Three.js |
| `src/components/site-footer.tsx` | Readable accent link hover color |
| `src/components/writing/article-renderer.tsx` | Server-only Markdown and restricted MDX rendering |
| `src/components/writing/mdx-components.tsx` | Valid image/caption/headings, static server components and readable links |
| `src/app/globals.css` | Accessible accent ink while preserving lime backgrounds |
| `src/app/layout.tsx` | Declare smooth-scrolling behavior to Next.js |
| `src/app/page.tsx` | Correct home title and show explicit content fallback states |
| `src/app/about/page.tsx` | Safe skill grouping and readable accent markers |
| `src/app/contact/page.tsx` | Correct contact Open Graph URL |
| `src/app/contact/contact-form.tsx` | Bounds, focus, CSRF errors, single-flight submissions and retry identifier |
| `src/app/contact/actions.ts` | CSRF, local rate limits, safe persistence, idempotency and independent notifications |
| `src/app/work/[slug]/page.tsx` | Block missing-content metadata before response streaming |
| `src/app/writing/page.tsx` | Distinguish unavailable external content from an empty index |
| `src/app/writing/[slug]/page.tsx` | Proper 404 metadata and resilient prerender discovery |
| `src/app/sitemap.ts` | Use actual update dates and handle unavailable writing |
| `src/app/error.tsx` | Generic recoverable error UI with navigation and retry |
| `src/app/not-found.tsx` | Designed 404 page with working navigation |
| `src/app/opengraph-image.tsx` | Real profile social image, generated at build time |
| `src/app/twitter-image.tsx` | Share the generated social image for Twitter metadata |
| `src/app/auth/page.tsx` | Suspense, configuration fallback, noindex/canonical and callback feedback |
| `src/app/auth/auth-form.tsx` | Correct callback destination and submission handling |
| `src/app/auth/callback/route.ts` | Exchange PKCE code with fixed internal redirect and safe failure feedback |
| `src/proxy.ts` | Persist refreshed auth cookies; private no-store responses |
| `src/integrations/supabase/admin.ts` | Shared independent user/role guard, with page redirect mode |
| `src/integrations/supabase/types.ts` | Correct confirmed schema drift; optional metadata extension marked explicitly |
| `src/app/admin/layout.tsx` | Main landmark and remove inherited public canonical |
| `src/app/admin/loading.tsx` | Accessible admin loading feedback |
| `src/app/admin/page.tsx` | Guard reads, real project verification and post slug identifiers |
| `src/app/admin/projects/page.tsx` | Guard reads and normalize JSON verification |
| `src/app/admin/projects/[id]/page.tsx` | Guard new/existing editor and load actual schema |
| `src/app/admin/posts/page.tsx` | Guard reads, real identifiers and honest publication copy |
| `src/app/admin/posts/[id]/page.tsx` | Guard editor, slug lookup and validate public article link |
| `src/app/admin/posts/[id]/post-editor.tsx` | Follow slug changes; show public link only for a published GitHub article |
| `src/app/admin/posts/actions.ts` | Guarded slug CRUD and migration-aware optional metadata |
| `src/app/admin/messages/page.tsx` | Page guard and status-based normalization |
| `src/app/admin/settings/page.tsx` | Independently guard settings reads |
| `src/lib/projects.actions.ts` | Guard writes, validate JSON and save verification without a nonexistent column |
| `src/lib/posts.actions.ts` | Align alternate post actions with slug keys and metadata support |
| `src/lib/contact-admin.actions.ts` | Shared guard and status updates without a nonexistent read column |
| `src/lib/settings.actions.ts` | Shared guard and settings cache invalidation |
| `src/lib/content.functions.ts` | Publication filters, corrected column selection, timeouts and configuration fallbacks |
| `src/lib/content.ts` | Validate database JSON/settings and isolate homepage content failures |
| `src/lib/project-data.ts` | Runtime project schemas and conservative verification mapping |
| `src/lib/post-metadata.ts` | Detect optional metadata support before writing |
| `src/lib/rate-limit.ts` | Bounded, expiring process-local counters that do not clear active limits |
| `src/lib/ask.actions.ts` | Published context, environment compatibility, bounded limits, cache tags and safe diagnostics |
| `src/lib/writing/config.ts` | Server-only configuration and branch/path encoding |
| `src/lib/writing/fetch.ts` | Branch-aware published registry, canonical slugs, private fetches and one cache layer |
| `src/lib/writing/parse.ts` | Disable executable frontmatter and normalize YAML dates |
| `src/lib/writing/types.ts` | Validate optional fields, cover URLs and slug bounds |
| `src/lib/writing/safe-mdx.ts` | Reject executable/unknown external markup and unsafe URLs |
| `scripts/audit-tests.mjs` | Isolated regression/security fixtures using the Node runner |
| `scripts/browser-audit.mjs` | Actual browser interactions, responsive geometry, routes and SEO checks |
| `scripts/accessibility-audit.mjs` | axe scans with real theme selection and settled styles |
| `scripts/audit-schema.mjs` | Metadata/zero-row column checks without reading records |
| `supabase/migrations/202611150001_post_metadata.sql` | Reviewable optional metadata migration; not executed |
| `AUDIT-REPORT.md` | Findings, evidence, limits and release actions |

Pre-existing modifications to `.env.example`, `src/data/site.ts`, `src/app/robots.ts` and `src/app/work/page.tsx` were left intact. Other initial dirty files received only the corrections described above. No environment file values were changed or printed.

## D. Testing results

| Test | Result | Evidence |
|---|---|---|
| Baseline ESLint | Fail | One `react-hooks/set-state-in-effect` error in SiteNav |
| Baseline TypeScript | Pass on separate rerun | Exit 0; first concurrent run exhausted local process memory |
| Baseline production build | Pass with network access | 35 generated pages; sandbox initially blocked Google Fonts |
| Final ESLint | Pass | `pnpm.cmd lint`, exit 0, no diagnostics |
| Final TypeScript | Pass | `pnpm.cmd exec tsc --noEmit`, exit 0 |
| Production build | Pass | 38 generated pages; Next.js 16.4.5, Cache Components and Proxy enabled |
| Final production browser regression | Pass | 215 checks, 0 failures, 0 captured console exceptions/warnings/network failures on the final build |
| Regression/security fixtures | Pass | 47 tests, 47 pass, 0 fail |
| Mobile navigation | Pass | Edge: open/close, all five links, nested active state, Escape, Tab/Shift+Tab, focus, real wheel scroll lock, themes, back/forward and resize |
| Desktop navigation | Pass | Edge at desktop breakpoints; Link navigation preserves document |
| Responsive layouts | Pass for configured public content | All requested widths: 320, 375, 390, 430, 768, 1024, 1366 and 1920; no horizontal overflow; all 14 project pages included |
| Accessibility automation | Pass within tested scope | 33 axe scenarios: light/dark at 320/1366 on public pages, auth, two project types and open menu; zero reported violations |
| Missing routes | Pass | Actual HTTP 404 for unknown project, writing slug and ordinary route, with designed not-found UI |
| Theme persistence | Pass | Light/dark/system selection, menu open/closed and saved theme after refresh |
| Contact validation | Pass | Actual browser errors, accessible labels, invalid-field focus; no production enquiry submitted |
| Contact persistence/email | Fixture pass; live not tested | Stored-success, email absent/failure/success, duplicate IDs, blocked storage, CSRF and rate limits tested with service doubles |
| Admin security | Partial | Anonymous browser redirects tested; all action/read guards tested with anonymous/non-admin/admin fixtures; no authenticated staging session available |
| Supabase schema compatibility | Pass for queried base fields | Zero-row checks pass for projects, posts, messages, experiences, skills and settings; no schema/data/policy changes |
| Writing integration | Fixture pass; live unconfigured | Draft/malformed content, missing fields, date parsing, canonical slugs, branches, private API headers and 401/403/404/429/503 tested |
| External MDX | Pass in actual compiler fixtures | Safe static component/Markdown renders; scripts, expressions, imports, spreads, unsafe links and arbitrary components reject |
| SEO/security headers | Pass | Canonicals, descriptions, social PNG, public-only sitemap, robots and browser security headers checked |
| Production dependency audit | Pass | 0 info/low/moderate/high/critical advisories in production graph |
| Full dependency audit | One remaining low | deepmerge through development-only shadcn CLI; no moderate/high/critical advisories |

PowerShell blocks the `pnpm.ps1` shim by default on this machine; `pnpm.cmd` runs the same package-manager commands without changing execution policy. Tests ran in a separate browser profile and local server ports, preserving the application already using port 3000. Local memory/disk pressure during simultaneous tools was resolved by stopping audit processes and running heavy checks separately.

Evidence is in `.audit/browser-results.json`, `.audit/accessibility-results.json`, `.audit/unit-tests.txt`, dependency audit files and `.audit/screenshots/`. These generated artifacts are intentionally ignored. axe includes checks requiring human review; zero automated violations is not WCAG certification. Physical Safari/Firefox devices and a screen-reader session were not tested. No Lighthouse/Core Web Vitals claim is made; the browser harness records cold script transfers for review.

Cold homepage measurement in the local production browser: 13 script resources, 341,082 transferred bytes and 1,239,688 decoded bytes after hydration. The largest deferred script was 743,629 decoded bytes (186,397 transferred). This inventory confirms that the decorative Three.js path remains a meaningful client cost; it is not a real-user performance score.

## E. Outstanding issues and exact next actions

1. **Post metadata migration:** Review `supabase/migrations/202611150001_post_metadata.sql`, apply in staging, verify existing records receive empty tags/featured=false, then explicitly authorize production application. It changes only optional columns, not RLS. No migration was run during this audit.
2. **RLS and authenticated admin verification:** Export current policies/role-function definitions or provide an authenticated staging environment. Test owner and non-admin reads, CRUD, sign-out, refresh/revocation and expired sessions. Verify anonymous users can insert enquiries but cannot read inbox data or mutate content. Zero-row column checks do not prove RLS correctness.
3. **Distributed rate limits:** Before multi-instance/serverless release, configure shared atomic limits or an enforced gateway rule for contact and Q&A. Sanitize forwarding headers at the trusted ingress. Existing process-local counters are a bounded local guard, not a distributed guarantee.
4. **Writing configuration:** Set the real repository owner/name and branch; validate the existing token's access if private. Neither owner nor repository is currently configured. Publish a staging sample containing code, lists, headings and a static allowed component, then test its actual public detail route and social metadata. No live article browser pass is claimed.
5. **Contact and email staging:** Configure a real notification recipient and verify the sender/account. `CONTACT_NOTIFICATION_EMAIL` is absent. Submit one staging enquiry, inspect storage/inbox, retry the same attempt, and test Resend success/failure. Production data was not used for destructive/write tests.
6. **OAuth configuration:** Allowlist the real `/auth/callback` URL in Supabase/provider settings. Complete Google sign-in/email confirmation in staging and verify cookie refresh and logout. Source fixes and anonymous protection pass; real provider flows were not exercised.
7. **Q&A:** Both the documented Google key and legacy Gemini key are supported; the legacy key is configured locally. Perform a staging provider smoke test and billing/abuse-limit verification. No live model requests were made.
8. **Unpatched development advisory:** Monitor the deepmerge advisory and shadcn upstream updates. Do not merge untrusted registries/configuration into CLI workflows. Avoid a forced downgrade or broad dependency upgrade solely to silence the report.
9. **Manual device/accessibility/performance follow-up:** Complete screen-reader, physical mobile Safari/Firefox, long-content and real-traffic performance checks. The existing deferred Three.js visual remains a significant optional client asset; measure production Core Web Vitals before changing the visual design.

## F. Final assessment

No verified critical application defect remains in the repaired code. The navbar is working in the tested browser and viewport matrix. Lint, TypeScript, automated regression tests, accessibility scans and production compilation pass. Public configured content is functionally stable in local production testing.

High-priority release gates remain: independently verify deployed RLS/authenticated workflows and provide distributed abuse protection for multi-instance hosting. Optional post metadata needs the prepared migration; writing and notification services require the real missing configuration and staging smoke tests. The code is production-build ready; unconditional end-to-end production approval would exceed the evidence available.

Primary references consulted: [Supabase SSR client/session guidance](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [next-mdx-remote security defaults](https://github.com/hashicorp/next-mdx-remote), [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249), and [deepmerge advisory](https://github.com/advisories/GHSA-gcqx-w48m-w2h4). Next.js implementation followed the installed version's local guides.
