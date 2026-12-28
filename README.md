# Charles Wachira — Engineering Portfolio

[mcwachira.com](https://www.mcwachira.com) is the professional portfolio of Charles Wachira, a software engineer and technical lead based in Nairobi, Kenya. It presents professional systems work, full-stack engineering, Zoho CRM and Books integrations, business automation, technical writing, and a direct contact path.

The site keeps its dark industrial visual identity, lime accent, editorial typography, technical labels and architecture schematics. Its engineering focus is visible in the case studies: business problems, system boundaries, technical decisions, reliability and verified evidence.

## Capabilities

- Server-rendered profile, work, experience, skills, writing and contact pages.
- Professional case studies and separately labelled GitHub engineering projects.
- Three related ZohoArmco case studies: Middleware, Gateway and Dashboard.
- The completed ZohoArmco ecosystem leads homepage and Work listings; cards use deterministic featured ordering.
- Related project navigation, an HTML architecture schematic, and a sanitized authentic Dashboard screenshot.
- Project-level GitHub links and content-derived Open Graph and X/Twitter images.
- Supabase-backed project CRUD and protected administration for projects, contact messages and site settings.
- GitHub-backed Markdown and restricted MDX article CRUD, including draft/publication state and SHA conflict checks.
- Consent-based first-party page-view collection and an admin report for traffic, route, project and article views, with explicit estimated visitor/session counts.
- Server-validated analytics ingestion; anonymous Supabase clients cannot insert arbitrary events. With consent, it records public page views, outbound link categories and successful contact-form submissions. Reports include date ranges, previous-period comparisons, daily/weekly/monthly page-view and unique-visitor trends, session depth estimates, referrers and content rankings where collected data is available.
- Contact form with validation, CSRF checks, per-process rate limiting and Supabase persistence.
- Admin inbox with server-side status filtering, search, sorting and pagination, unread count, refresh polling, conversation history and idempotent Resend replies (after the additive migrations are applied).
- Administrator-only Supabase Storage project cover/gallery uploads with previews, alt text and reference-aware removal (after the storage migration is applied).
- Resend delivery status webhooks and authenticated inbound-reply matching, subject to provider and domain configuration.
- Supabase email/password and Google authentication, protected admin actions and password recovery.
- Optional Google GenAI portfolio Q&A assistant based on published site content.
- Light, dark and system themes, responsive layouts, reduced-motion handling and keyboard-accessible navigation.
- Canonical metadata, robots directives, a published-content sitemap and JSON-LD entity relationships.

## Technology

Versions come from the checked-in manifest and current lockfile.

| Area | Technology |
| --- | --- |
| Runtime | Node.js 20.9 or newer; Node.js 24 used for this audit |
| Package manager | pnpm 12.18.0 |
| Web | Next.js 16.4.5 App Router, React 19.3.0, TypeScript 5 |
| Styling and UI | Tailwind CSS 4, shadcn/ui conventions, Base UI |
| Data and auth | Supabase JS 2, Supabase SSR |
| Writing | GitHub Contents API/raw content, Markdown, restricted MDX |
| Optional services | Resend 6, Google GenAI 3 |
| Verification | Node.js built-in test runner, ESLint 9, TypeScript, Chromium CDP, axe-core |

## Architecture

```mermaid
flowchart TD
  Visitor --> Next[Next.js App Router]
  Next --> Public[Server-rendered public pages]
  Next --> Admin[Protected admin routes and server actions]
  Public --> Supabase[(Published Supabase content)]
  Public --> GitHub[Configured writing repository]
  Admin --> Supabase
  Contact[Contact server action] --> Supabase
  Contact -. optional notification .-> Resend
  Analytics[Consent-gated analytics route] --> Supabase
  Resend -->|signed webhook| Supabase
  QA[Optional portfolio Q&A server action] --> Supabase
  QA --> GitHub
```

Public pages and metadata are server-rendered. Client Components are used for interactive behavior such as the mobile menu, theme selector, project filters, consent choice, contact form and Q&A interface. Project, experience, skill and settings queries are in `src/lib/content.functions.ts`; `src/lib/content.ts` maps database rows to the public content types. Contact submissions, consented analytics and verified Resend lifecycle webhooks use the server-only `SUPABASE_SECRET_KEY` through `src/integrations/supabase/privileged.ts`. The modern `sb_secret_` key is opaque, is sent only as the `apikey` header, and never becomes a bearer JWT. Browser clients do not receive direct contact or analytics insert privileges. The admin analytics loader reads bounded data using the authenticated admin client and publishable key.

Supabase `projects.state` controls project visibility. Public queries only return `published` rows. `draft` and `archived` records remain excluded. Verification remains in `projects.data.verification`; there is no separate verification column. If Supabase is not configured, the site uses the verified repository definitions in `src/data/site.ts` for public project previews. When Supabase is configured, its results remain authoritative, including an intentionally empty published result.

The configured GitHub repository is the source of truth for public writing and its admin editor. Admin article actions use the server-only `GITHUB_TOKEN`, preserve unknown frontmatter, check the current GitHub SHA before updates/deletes, and invalidate `writing-articles` plus affected routes after confirmed commits. Supabase `posts` data is not used by the current Writing admin screen.

## Local setup

Requirements: Node.js 20.9 or newer and pnpm 12.18.0 (Corepack can provide the pinned package manager).

### Linux and macOS

```bash
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

### Windows PowerShell

```powershell
corepack enable
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
pnpm dev
```

Edit `.env.local` for the services you want to use. The file is ignored by Git. The app can render its profile and repository project definitions without Supabase, but contact persistence, authentication, protected admin functions and database-backed publication need a configured Supabase project.

## Environment variables

`.env.example` contains placeholders. Values must be configured in the local environment or hosting provider; never commit credentials.

| Variable | Requirement | Use and behavior |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional for public preview; required for database-backed content, auth, contact and admin | Supabase project URL; browser-safe URL only |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional for public preview; required with Supabase | Modern `sb_publishable_` API key used by browser and cookie-aware user-session clients; safe to expose as a publishable key and still subject to RLS. See the [Supabase API key migration guide](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys). |
| `WRITING_REPO_OWNER` | Required for the external writing source | `mcwachira` for the approved `mcwachira/mcwachira-writing` repository |
| `WRITING_REPO_NAME` | Required for the external writing source | `mcwachira-writing`, containing the public `posts/` source directory |
| `WRITING_REPO_BRANCH` | Optional | Verified repository default is `main` |
| `GITHUB_TOKEN` | Optional for public reads; required for admin writes | Server-only fine-grained token with Contents read/write access to the configured writing repository and target branch |
| `RESEND_API_KEY` | Optional | Server-only key for new-message notifications and dashboard replies |
| `CONTACT_NOTIFICATION_EMAIL` | Optional with Resend | Administrator notification recipient; when unset, the address in `RESEND_FROM_EMAIL` is used |
| `RESEND_FROM_EMAIL` | Optional with Resend | Verified sender accepted by Resend; never set to the visitor's address |
| `RESEND_WEBHOOK_SECRET` | Optional until Resend webhooks are enabled | Server-only signing secret for the Resend webhook endpoint |
| `RESEND_INBOUND_EMAIL` | Optional until inbound replies are enabled | Resend receiving address used as `Reply-To` for dashboard replies |
| `SUPABASE_SECRET_KEY` | Required, server-only for contact persistence and consent-based analytics; also used for verified Resend lifecycle webhooks | Modern `sb_secret_` API key. Keep server-only in local/Vercel environments; never prefix it with `NEXT_PUBLIC_`, send it as `Authorization`, or expose it to a browser. It is not a JWT. |
| `GOOGLE_GENAI_API_KEY` | Optional | Server-only key for the portfolio Q&A assistant; `GEMINI_API_KEY` is accepted as a legacy fallback |
| `INDEXNOW_ENABLED` | Optional; defaults to disabled | Set to `true` to submit changed published article/project URLs after successful admin mutations and cache invalidation |
| `INDEXNOW_KEY` | Required only when IndexNow is enabled | IndexNow verification key (8–128 letters, numbers or hyphens); the public verification file is served at `https://www.mcwachira.com/indexnow-key.txt`. This is not a privileged application credential. |

Contact messages are validated and rate limited by the server action, then persisted through the server-only privileged client using `SUPABASE_SECRET_KEY`. Direct anonymous and authenticated PostgREST inserts are revoked by the authorization foundation migration. A saved message remains persisted if notification delivery fails. Notifications and replies require a Resend API key and verified sender; the notification recipient defaults to the sender address or can be overridden. Delivery webhooks require the signing secret and `SUPABASE_SECRET_KEY`. Incoming replies additionally require a Resend receiving domain/address and `RESEND_INBOUND_EMAIL`; replies are attached only when provider message references match a stored outbound reply and the sender matches the original contact. Analytics collection is disabled unless server credentials and its migration are configured. Without repository coordinates, the public Writing list is empty and GitHub article management reports a configuration error. Without the write token, configured public articles remain readable but cannot be changed from the admin. Without the GenAI key, the site remains usable and the optional Q&A assistant reports that it is unavailable.

IndexNow submission is disabled by default. Enable it only after setting a valid `INDEXNOW_KEY` in the hosting environment; `/indexnow-key.txt` then returns the matching public verification value. Notifications follow successful published-content mutations and cache invalidation. Failures are reported in admin feedback and do not undo the content mutation. No production URL has been submitted as part of this audit.

## Commands and verification

```bash
pnpm dev
pnpm exec next typegen
pnpm exec tsc --noEmit
pnpm lint
pnpm test
pnpm build
pnpm start --port 3101
```

`pnpm test` uses Node's built-in test runner and fixture doubles; tests do not send contact messages or write to Supabase or GitHub. It covers MDX restrictions, project validation/publication and media policies, authorization guards, contact and reply action branches, analytics validation/reporting, Resend webhook signatures and event handling, article metadata, GitHub content CRUD/conflicts, password recovery and project renames.

### Browser and accessibility audits

Start a separate Chromium process with a dedicated profile and remote debugging enabled:

```bash
chromium --headless --no-sandbox --disable-gpu --no-first-run \
  --remote-debugging-port=9222 --user-data-dir=/tmp/mcwachira-audit about:blank
```

With the local site running on port 3101:

```bash
AUDIT_BASE_URL=http://localhost:3101 node scripts/browser-audit.mjs
AUDIT_BASE_URL=http://localhost:3101 node scripts/accessibility-audit.mjs
AUDIT_BASE_URL=http://localhost:3101 node scripts/performance-audit.mjs
AUDIT_BASE_URL=http://localhost:3101 node scripts/remediation-browser.mjs
AUDIT_BASE_URL=http://localhost:3101 node scripts/qa-focus.browser.mjs
```

The focused remediation and Q&A scripts also accept `AUDIT_CDP_URL`. Results and screenshots are written under ignored `.audit/`. Browser coverage is laboratory evidence, not field Core Web Vitals. Automated axe results need manual contrast, screen reader, zoom and device checks. Do not submit a valid contact form in a production environment during an audit.

## Projects and publication

### Project records

`src/data/site.ts` contains profile fallback content, professional case studies, repository engineering projects and the three ZohoArmco definitions. Engineering project-specific information is stored in the existing `projects.data` JSON column. The mapper in `src/lib/content.ts` parses the data using `src/lib/project-data.ts` and adds the database-owned `slug`, `title`, featured fields, current-build flag and publication state.

Use `/admin/projects` to create, edit, publish, unpublish or archive project records when an authorized admin session is available. Choose `case-study` for professional case studies and `engineering` for repository-backed engineering projects. Set `state` to `published` only after content and links are reviewed. `sort_order` sets list order; `featured` and `featured_order` set featured placement. The three ZohoArmco records use -3, -2 and -1 for both ordering columns so they precede existing projects without changing their relative order. Set `data.verification` to `verified` only when project evidence has been checked. External links require HTTP or HTTPS. Optional `data.image` paths must be safe same-origin `/images/...` paths; `data.imageAlt` and `data.accessNote` describe the image and access boundary. The editor supports project cover and gallery uploads to the public `project-media` bucket after `202612270003_project_media_storage.sql` is reviewed and applied. Uploads validate file type, content signature and size; removal is refused when a project still references the image.

Repository definitions are fallback content only when Supabase is not configured. A configured Supabase project with zero published rows displays zero rows; it does not silently republish repository fallbacks.

### ZohoArmco ecosystem

All three systems are completed enterprise client projects. The owner confirms each is deployed and operational. The portfolio labels them `Completed · Production`, sets `state=published`, `featured=true`, `current_build=false`, and records repository verification. The Dashboard application is linked as a restricted production application; Middleware and Gateway service endpoints are not published. Repository visibility does not establish an open-source license. No private production system was accessed for this portfolio pass.

The three independent slugs are:

- `zoho-armco-middleware` — Zoho OAuth and Books invoice/credit-note mapping, durable PostgreSQL request/attempt queues, Tremol fiscal device coordination, receipt and KRA eTIMS evidence, writeback/retry, diagnostics, recovery, reconciliation and Windows service deployment.
- `zoho-armco-gateway` — controlled HTTP routing with payload validation, explicit route/method boundaries, applicable service credentials, correlation identifiers, timeouts and upstream error handling; fiscal business logic stays in Middleware.
- `zoho-armco-dashboard` — completed React/TypeScript operations interface with overview, invoice/credit-note registers and details, fiscalization workspace and queue, pending operations, request/attempt diagnostics, writeback, receipt/reconciliation, manual review, incidents, derived events, health views and canonical document navigation through authenticated same-origin server routes.

The public GitHub URLs are `mcwachira/zoho-amarco-middleware-node`, `mcwachira/zoho-armco-gateway` and `mcwachira/zoho-armco-dashboard`. Their repository URLs returned HTTP 200 in read-only checks. Public repository visibility does not itself establish an open-source license; no license claim is made. The Dashboard application URL is [zoho-armco-dashboard.vercel.app](https://zoho-armco-dashboard.vercel.app) and is labelled “Completed production application — authorized access required.” Middleware and Gateway service endpoints are not published.

The Dashboard case study uses the supplied dashboard capture at `public/images/projects/zoho-armco/dashboard-overview.webp`. The original interface and proportions are preserved; the G03 receipt alert and full current service-diagnostics panel are masked because they expose live operational states. The full image opens directly from the case-study page. The screenshot contains no customer records or financial documents.

The current repository also defines these existing public demos: [Kijani Atelier](https://kijani-atelier.vercel.app/), [Maua.ke](https://maua-ke-inky.vercel.app/) and [Kenya Trek Adventures](https://kenya-trek-adventures.vercel.app/). A read-only HTTP check returned 200 for each demo and for the three new GitHub repositories. The `swift-invoice` and `campaign-fiti` records remain drafts because their current GitHub URLs returned 404; verify the correct URLs and publication approval before changing their state. A 404 does not establish whether a repository was deleted, renamed or made private.

The project data lives in `zohoArmcoProjects` in `src/data/site.ts`. The local repository fallback includes these records only when Supabase is not configured. With configured Supabase, only rows whose `state` is `published` are returned; a configured empty result does not republish repository fallbacks or reveal draft/archived rows. The optional public Q&A context selects published project rows from Supabase. Review `docs/supabase/zoho-armco-projects.sql` and run it manually in the authorized SQL Editor; it updates only the three target slugs and preserves unrelated top-level JSONB keys. Before writing, run the read-only checks in `docs/supabase/zoho-armco-projects-verification.sql` and capture target rows. The application does not execute the SQL.

For the current owner-provided snapshot, preflight should report 16 projects (14 published and 2 drafts); after successful publication it should report 19 (17 published and the same two draft slugs). Open the intended Supabase project → **SQL Editor** → **New query**, run the full preflight section of the verification file, save the target-record and draft-slug snapshots, inspect the publication SQL, then run it in the same project only after every preflight requirement is approved. Run the post-publication section and check every returned result and the saved draft-slug list. This project has a versioned schema migration for optional post metadata, but no existing project-seed migration convention; the reviewed project publication remains the single manual SQL artifact in `docs/supabase/`.

After direct SQL publication, use an authorized admin session to open `/admin/projects/zoho-armco-dashboard` and save the record without changing values. The existing server action calls `updateTag("public-projects")` and revalidates `/`, `/work`, project detail paths and `/sitemap.xml`. No unauthenticated cache invalidation route exists. Verify the pages and sitemap after the action.

The Middleware records request acceptance, physical receipt evidence, KRA transmission evidence and Zoho writeback as distinct states; an accepted request does not by itself prove each downstream outcome. Dashboard repository evidence includes durable-queue, pending-operation, manual-review, derived-event and operational monitoring views. The owner confirms all three systems are operational; repository verification is kept distinct from independent production access.

## Writing content and admin access

The approved single source of truth is `mcwachira/mcwachira-writing` on its verified `main` branch. Configure `WRITING_REPO_OWNER=mcwachira`, `WRITING_REPO_NAME=mcwachira-writing`, and `WRITING_REPO_BRANCH=main`. Admin create/update/delete also needs a server-only `GITHUB_TOKEN` with Contents write access. Articles live in `posts/` as `.md` or `.mdx`. New editor content uses `title`, lowercase hyphenated `slug`, `description`, ISO `date`, boolean `published` and string-array `tags`. The reader also accepts the repository’s legacy `image` and numeric `timeToRead` fields, derives a lowercase slug from the filename, and safely handles escaped apostrophes in quoted YAML. Legacy articles without an explicit `published: true` remain hidden until an administrator reviews and publishes them; they are not silently republished.

Only `published: true` articles appear in listings, detail routes and the sitemap. The loader supports frontmatter slugs that differ from filenames and normalizes YAML dates. MDX is server-rendered through an allowlist; JavaScript expressions, imports, event handlers, unsafe URLs and arbitrary components are rejected. Do not enable arbitrary MDX execution to support an article.

The `/admin/posts` area reads all valid Markdown/MDX files, including drafts, from the configured branch. Save operations use GitHub Contents API commits with the current file SHA; a stale SHA produces a conflict message rather than overwriting a concurrent edit. Unknown frontmatter is preserved. Successful commits invalidate the public writing cache and old/new article routes. GitHub write access and public deployment refresh still require the external repository and deployment configuration to be available.

Admin access starts at `/auth`. Supabase email/password and Google sign-in are supported; password recovery returns through `/auth/callback` and requires the production callback URL to be allowlisted in Supabase Auth. Authorization is checked with the `public.has_role(_user_id, _role)` RPC in each protected server read/action as well as the admin layout. Apply `202612270000_admin_authorization_foundation.sql` before the four dependent December 27 migrations. The migration creates the `admin | user` role contract and protected `user_roles` table but does not provision a user. The existing confirmed administrator account must be matched against `auth.users` and assigned the `admin` role separately by an authorized Supabase owner; the owner-run SQL checks both the email and UUID before insertion. No password is created or reset by this repository.

The inbox at `/admin/messages` supports read/unread/replied/archive status, server-side search, sorting and pagination, an unread count, refresh polling and conversation history. New-enquiry emails link to the exact protected inbox record and preserve that destination through sign-in. Replies are sent server-side through Resend to the contact's recorded email, protected by an idempotency key, saved in `contact_message_replies` and labelled “accepted by provider” until an event confirms further status. Contact messages remain persisted if notifications fail. Review migrations `202612270001_contact_message_replies.sql` and `202612270004_resend_message_lifecycle.sql` before applying. Configure a signed Resend webhook at `/api/webhooks/resend` for sent, delivery-delayed, delivered, bounced, complained, failed and suppressed events. Receiving visitor email replies also needs a Resend inbound receiving domain/address, MX configuration and `RESEND_INBOUND_EMAIL`; matching uses provider message references and the original sender address. Source and automated tests are present, but live delivery, inbound routing and webhook verification remain untested until owner configuration and an approved test recipient are available.

## SEO, AEO and GEO

- Preferred canonical host is `https://www.mcwachira.com`. On 2026-12-27, read-only HTTP checks found both `https://mcwachira.com` and `https://www.mcwachira.com` return 200, while the live homepage canonical and `og:url` use the non-`www` host. In Vercel, keep `www.mcwachira.com` assigned to the production project as the primary domain and configure `mcwachira.com` as a permanent redirect (308) to `www.mcwachira.com`, preserving path and query. Verify the final redirect and all emitted canonical URLs after deployment. Repository metadata, JSON-LD, sitemap and robots use the preferred `www` host.
- Route metadata includes page-specific titles, descriptions and canonicals. Project and article metadata use published content. Not-found pages are noindex and omit a canonical.
- `/sitemap.xml` contains public routes and published projects/articles. `/robots.txt` advertises that sitemap and disallows admin, auth and API paths. Robots directives are not access control.
- Home JSON-LD declares stable `#person` and `#website` entities. Project JSON-LD links to those entities. Article data uses article-specific metadata. Structured data describes visible content; it does not guarantee rich results.
- Generated social cards preserve the dark, lime-accented portfolio identity. Project cards use the published project title and category.
- Important profile and case-study information is server-rendered and available without the Q&A assistant. The assistant reads only published project, experience, skill and writing content and does not access private admin records.
- No `llms.txt` is published. It remains an optional proposal and is not treated as a search ranking requirement.
- `robots.txt` currently has general public crawl rules, not crawler-specific AI training or retrieval rules. Search indexing, user-initiated fetches, AI search retrieval and model-training crawls are separate policies; review current provider documentation before changing crawler rules. No ranking or AI citation outcome is promised.
- Because the generic `User-agent: *` group allows public paths, compliant crawlers without a more specific group are currently not disallowed. Make an explicit owner decision for search/retrieval versus model-training crawlers before adding crawler-specific policy. Do not infer that permission for one use grants permission for another.

## Accessibility and responsive behavior

The implementation targets WCAG 2.2 AA. Current features include a skip link, main/navigation landmarks, visible focus styles, keyboard-operable navigation and theme controls, labelled contact controls, form status announcements, reduced-motion handling, responsive project and content layouts, and server-rendered text alternatives for technical diagrams.

The Chromium axe script checks representative public routes and themes. Prior public checks covered 45 route/theme/viewport scenarios; they do not cover the authenticated admin workspace. Authenticated admin browser and screen-reader flows, Safari/Firefox, forced-colors and 400% zoom remain unverified because an authorized staging admin session is not available. Automated results do not establish full WCAG conformance.

## Deployment and operational notes

The repository is a standard Next.js application and can run in a Node.js 20.9+ hosting environment. Vercel is compatible, but deployment wiring is external and no automatic deployment is configured here.

Before deployment, configure the Supabase schema, row-level security, admin role check and redirect URLs; configure `mcwachira/mcwachira-writing` on `main`; review and apply the additive migrations through the approved migration process; configure `SUPABASE_SECRET_KEY` with a modern `sb_secret_` value for contact persistence, analytics and Resend lifecycle updates; and configure the Resend webhook and inbound address only if those features are enabled. In Vercel, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the intended environments, and set `SUPABASE_SECRET_KEY` as a server-only environment variable (never use a `NEXT_PUBLIC_` name). Confirm that public content queries return only published rows. No production database migration, content insertion, environment change or deployment is performed by repository build/test commands.

### Administrator setup and additive migrations

The sign-in page is `/auth`; password recovery returns through `/auth/callback` to `/auth/reset-password`. Set the Supabase Auth Site URL to `https://www.mcwachira.com`. Allow `https://www.mcwachira.com/auth/callback*` so the OAuth callback can retain its validated `next` query, and allow `http://localhost:3000/auth/callback*` for local development. Add only owner-approved preview patterns. The callback destination accepts only password reset or the exact UUID-based protected inbox route; other values return to `/admin`. The existing confirmed Auth account is not recreated or password-reset by this project. Apply migration 000, then use the owner-reviewed role assignment statement to match its email and UUID in `auth.users` before adding the `admin` role.

The additive SQL files must be applied in this exact order: `202612270000_admin_authorization_foundation.sql`, `202612270001_contact_message_replies.sql`, `202612270002_analytics_events.sql`, `202612270003_project_media_storage.sql`, then `202612270004_resend_message_lifecycle.sql`. Review the live schema and existing policies first. Migration 000 installs `public.app_role`, `public.user_roles`, `public.has_role` and administrator policies. Contact submissions use the `SUPABASE_SECRET_KEY` server-only privileged client, so configure the modern `sb_secret_` API key before deploying this code and before revoking client INSERT access with migration 000. The PostgreSQL `service_role` grants in these migrations refer to the database role used by Supabase; they do not require the deprecated JWT-based `service_role` API key. The storage migration intentionally stops if an existing `project-media` bucket has different reviewed settings; existing permissive Storage policies must also be inspected because policies are additive. Confirm each migration's grants and RLS in an isolated project before production. Test analytics only after setting the server-only secret API key; otherwise ingestion fails closed. The historical `202611150001_post_metadata.sql` is separate: query `information_schema.columns` for `posts.tags` and `posts.featured` before deciding whether it is still needed.

For the preferred `https://www.mcwachira.com` canonical, add both `www.mcwachira.com` and `mcwachira.com` to the same Vercel project, set `www.mcwachira.com` as Primary, and configure the apex domain's Vercel domain redirect to `www.mcwachira.com` with a permanent 308. Use the DNS records Vercel displays for this project and preserve unrelated mail records. The homepage `site_settings` values `homeTitle`, `homeDescription`, `ogTitle` and `ogDescription` can override the repository defaults; review them in the authorized admin before deployment.

The “Book a Call” contact link opens an email draft; it is not a calendar scheduling integration. Analytics collection is consent-gated and uses a server endpoint; anonymous clients have no direct insert grant on `analytics_events`. The reports include date windows, previous-period comparisons, daily/weekly/monthly view trends, top pages/referrers, project/article views and visitor estimates, and project link clicks when collected. Visitor and session counts are pseudonymous estimates, not counts of individual people; rankings and unique counts are explicitly bounded when the 10,000-row report sample is exceeded. Collection requires its migration and server-only `SUPABASE_SECRET_KEY`. Contact persistence also requires the server-only key, and migration 000 revokes direct client INSERT on `contact_messages`. WhatsApp alerts are not implemented and remain optional. Project image uploads require the reviewed Storage migration. Resend source supports signed delivery events and sender/thread-validated inbound replies, but live webhook and inbound routing need provider/domain configuration and an approved test recipient. New-message notifications use `CONTACT_NOTIFICATION_EMAIL` when set and otherwise the verified sender address configured in `RESEND_FROM_EMAIL`; dashboard replies require the API key and verified sender. Contact, Q&A and analytics request limits are in-process, not distributed. For a multi-instance or serverless deployment, use a shared limiter or an enforced gateway rate rule and verify trusted proxy headers. The `/auth` login, administrator role, Supabase policies and redirect settings, authenticated admin workflows, media policies, GitHub public synchronization, real analytics, and email event handling still require approved staging/live verification. No production migration, message, article, email or deployment operation is performed by build/test commands.
