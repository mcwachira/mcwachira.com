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
- Supabase-backed publication and protected admin tools for projects, posts, contact messages and site settings.
- GitHub-backed Markdown and restricted MDX articles.
- Contact form with validation, CSRF checks, per-process rate limiting, Supabase persistence and optional Resend notifications.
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
  QA[Optional portfolio Q&A server action] --> Supabase
  QA --> GitHub
```

Public pages and metadata are server-rendered. Client Components are used for interactive behavior such as the mobile menu, theme selector, project filters, contact form and Q&A interface. Project, experience, skill and settings queries are in `src/lib/content.functions.ts`; `src/lib/content.ts` maps database rows to the public content types.

Supabase `projects.state` controls project visibility. Public queries only return `published` rows. `draft` and `archived` records remain excluded. Verification remains in `projects.data.verification`; there is no separate verification column. If Supabase is not configured, the site uses the verified repository definitions in `src/data/site.ts` for public project previews. When Supabase is configured, its results remain authoritative, including an intentionally empty published result.

The public writing source is a separately configured GitHub repository. Admin post records and published GitHub articles are distinct systems; saving an admin post does not write a GitHub article.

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
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Optional for public preview; required with Supabase | Publishable/anon key; never use a service-role key in browser code |
| `WRITING_REPO_OWNER` | Required for the external writing source | GitHub user or organization that owns the article repository |
| `WRITING_REPO_NAME` | Required for the external writing source | Repository with a `posts/` directory |
| `WRITING_REPO_BRANCH` | Optional | Defaults to `main` |
| `GITHUB_TOKEN` | Optional | Server-only token when the writing repository is private |
| `RESEND_API_KEY` | Optional | Server-only key for contact email notifications |
| `CONTACT_NOTIFICATION_EMAIL` | Optional with Resend | Notification recipient |
| `RESEND_FROM_EMAIL` | Optional with Resend | Verified sender accepted by Resend |
| `GOOGLE_GENAI_API_KEY` | Optional | Server-only key for the portfolio Q&A assistant; `GEMINI_API_KEY` is accepted as a legacy fallback |

Without the three Resend values, contact messages can still be stored in Supabase and reviewed in the admin inbox. Without the GenAI key, the website remains usable and the optional Q&A assistant reports that it is unavailable. No Supabase service-role key is used by public application code.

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

`pnpm test` uses Node's built-in test runner and fixture doubles; tests do not send contact messages or write production data. It covers MDX restrictions, project validation and publication behavior, authorization guards, contact action branches, article metadata and project renames.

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
AUDIT_BASE_URL=http://localhost:3101 node scripts/remediation-browser.mjs
AUDIT_BASE_URL=http://localhost:3101 node scripts/qa-focus.browser.mjs
```

The focused remediation and Q&A scripts also accept `AUDIT_CDP_URL`. Results and screenshots are written under ignored `.audit/`. Browser coverage is laboratory evidence, not field Core Web Vitals. Automated axe results need manual contrast, screen reader, zoom and device checks. Do not submit a valid contact form in a production environment during an audit.

## Projects and publication

### Project records

`src/data/site.ts` contains profile fallback content, professional case studies, repository engineering projects and the three ZohoArmco definitions. Engineering project-specific information is stored in the existing `projects.data` JSON column. The mapper in `src/lib/content.ts` parses the data using `src/lib/project-data.ts` and adds the database-owned `slug`, `title`, featured fields, current-build flag and publication state.

Use `/admin/projects` to create or edit project records when an authorized admin session is available. Choose `case-study` for professional case studies and `engineering` for repository-backed engineering projects. Set `state` to `published` only after content and links are reviewed. `sort_order` sets list order; `featured` and `featured_order` set featured placement. The three ZohoArmco records use -3, -2 and -1 for both ordering columns so they precede existing projects without changing their relative order. Set `data.verification` to `verified` only when repository or project evidence has been checked. External links require HTTP or HTTPS. Optional `data.image` paths must be safe same-origin `/images/...` paths; `data.imageAlt` and `data.accessNote` describe the image and access boundary.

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

## Writing content

Set `WRITING_REPO_OWNER`, `WRITING_REPO_NAME` and optionally `WRITING_REPO_BRANCH`. Articles live in `posts/` as `.md` or `.mdx`. Required frontmatter: `title`, lowercase hyphenated `slug`, `description`, ISO `date`, boolean `published` and string-array `tags`. Optional fields: `updatedAt`, `category`, `coverImage`, `readTime`, `seoTitle` and `seoDescription`.

Only `published: true` articles appear in listings, detail routes and the sitemap. The loader supports frontmatter slugs that differ from filenames and normalizes YAML dates. MDX is server-rendered through an allowlist; JavaScript expressions, imports, event handlers, unsafe URLs and arbitrary components are rejected. Do not enable arbitrary MDX execution to support an article.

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

The Chromium axe script checks representative public routes and themes. The latest run covered 45 scenarios with zero automated violations after the audit harness began waiting for the theme controls to hydrate and confirm selection. Representative computed text contrast was 6.20:1 in light and 7.25:1 in dark for muted labels; lime theme/filter controls measured 11.17:1 and 12.65:1. Automated and sampled contrast checks do not establish full WCAG conformance. Physical screen-reader announcements, Safari/Firefox, forced-colors, 400% zoom and hardware testing remain unverified.

## Deployment and operational notes

The repository is a standard Next.js application and can run in a Node.js 20.9+ hosting environment. Vercel is compatible, but deployment wiring is external and no automatic deployment is configured here.

Before deployment, configure the Supabase schema, row-level security, admin role check and redirect URLs; configure a writing repository; and add optional Resend/GenAI variables only if those features are required. Confirm that public content queries return only published rows. No production database migration, content insertion, environment change or deployment is performed by this repository's build or test commands.

For the preferred `https://www.mcwachira.com` canonical, add both `www.mcwachira.com` and `mcwachira.com` to the same Vercel project, set `www.mcwachira.com` as Primary, and configure the apex domain's Vercel domain redirect to `www.mcwachira.com` with a permanent 308. Use the DNS records Vercel displays for this project and preserve unrelated mail records. The homepage `site_settings` values `homeTitle`, `homeDescription`, `ogTitle` and `ogDescription` can override the repository defaults; review them in the authorized admin before deployment.

The “Book a Call” contact link opens an email draft; it is not a calendar scheduling integration. Contact and Q&A request limits are in-process, not distributed. For a multi-instance or serverless deployment, use a shared limiter or an enforced gateway rate rule and verify trusted proxy headers. The writing source, Resend delivery, GenAI provider, live admin authorization, RLS behavior and contact persistence require separately authorized staging verification.
