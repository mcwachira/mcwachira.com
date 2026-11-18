# Charles Wachira — Portfolio

Personal portfolio for Charles Wachira, a software engineer, full-stack developer, automation specialist, and Zoho CRM technical lead based in Nairobi, Kenya. The site presents professional case studies, current engineering projects, technical writing, and a contact form.

## Website sections

- **Home:** professional introduction, engineering focus, selected case studies, current builds, experience, and technical stack.
- **Work:** published case studies and engineering projects, with individual detail pages.
- **About:** background, work history, skills, and working principles.
- **Writing:** published Markdown and MDX articles from a separately configured GitHub repository.
- **Contact:** an enquiry form, email contact, and professional profile links.
- **Admin:** protected project, post, inbox, and site-settings management routes.

There is no appointment booking route or calendar integration in this repository. The contact page offers an email link for arranging a conversation.

## Technology

- Next.js 16 App Router, React 19, and TypeScript
- Tailwind CSS v4 and shadcn/ui components
- Supabase for published portfolio content, authentication, and contact message storage
- Resend for optional contact notification emails
- GitHub raw/API endpoints for external Markdown and MDX articles
- Google GenAI for the optional site Q&A feature
- pnpm 12 (the package manager pinned in `package.json`)

## Requirements

- Node.js compatible with Next.js 16 (Node.js 20.9 or newer)
- pnpm 12.18.0, available through Corepack or an equivalent installation
- Supabase project credentials for database-backed portfolio content, contact submissions, and admin access

## Install and configure

```bash
corepack enable
pnpm install
Copy-Item .env.example .env.local
```

Edit `.env.local` with the values for the services you have configured. `.env.local` is ignored by Git. `.env.example` contains placeholders only.

| Variable | Required for | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase-backed content, admin, and contact form | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase-backed content, admin, and contact form | Publishable/anon key; safe for browser use according to Supabase's key model |
| `WRITING_REPO_OWNER` | External writing repository | GitHub owner or organization |
| `WRITING_REPO_NAME` | External writing repository | Repository containing the `posts/` directory |
| `WRITING_REPO_BRANCH` | External writing repository | Optional; defaults to `main` |
| `GITHUB_TOKEN` | Private writing repository | Optional token; omit for a public repository |
| `RESEND_API_KEY` | Contact email notifications | Optional; messages can still be stored without email delivery |
| `CONTACT_NOTIFICATION_EMAIL` | Contact email notifications | Recipient of enquiry notifications |
| `RESEND_FROM_EMAIL` | Contact email notifications | Verified sender supported by the Resend account |
| `GOOGLE_GENAI_API_KEY` | Site Q&A feature | Optional; used by the site's AI Q&A server action |

The checked-in `.env.example` documents these names. No database service role key is used by the application code.

## Commands

```bash
pnpm dev             # Local development server
pnpm lint            # ESLint
pnpm exec tsc --noEmit  # TypeScript check
pnpm test            # Isolated regression and security fixtures; no live writes
pnpm build           # Production build
pnpm start           # Serve a completed production build
```

Regression tests use Node's built-in test runner and the installed TypeScript compiler. No test framework was added. `scripts/browser-audit.mjs` uses Chromium's debugging protocol, and `scripts/accessibility-audit.mjs` uses the already installed axe-core package. They require a separate headless Chromium/Edge browser launched with `--remote-debugging-port=9222` and a dedicated profile. Set `AUDIT_BASE_URL` to the running local server (for example `http://localhost:3100`), then run the scripts with Node. Results and screenshots are saved in the ignored `.audit/` directory. Browser tests validate forms without submitting production enquiries.

## Project structure

```text
src/
  app/                  App Router pages, route metadata, sitemap and robots
    admin/              Protected content-management pages
    about/              Profile and experience
    contact/            Contact page, form, and server action
    work/               Project listing and project detail routes
    writing/            Article listing and dynamic article routes
  components/           Shared site components and shadcn/ui primitives
    writing/             Markdown/MDX renderers
  data/site.ts          Profile fallback data, skills and portfolio projects
  integrations/supabase/ Supabase clients and generated database types
  lib/                  Content mapping, server actions, and writing loader
public/                 Static assets and icons
```

## Routing and content maintenance

The public website uses the Next.js App Router under `src/app`. Dynamic project URLs are `/work/[slug]`; published writing uses `/writing/[slug]`. `src/components/page-layout.tsx` provides the shared public navigation, main landmark, and footer. The admin area is gated by Supabase authentication and an admin role check.

Published projects, experiences, skills, and homepage settings are read from Supabase tables through `src/lib/content.functions.ts`, then mapped for display in `src/lib/content.ts`. `src/data/site.ts` holds profile details and fallback homepage data, skill evidence, and engineering project definitions. Keep public project records in the published state; drafts and archived records are excluded from public queries. The `work` listing and detail pages, homepage, and sitemap consume the published Supabase data.

The external writing repository is configured with `WRITING_REPO_OWNER`, `WRITING_REPO_NAME`, and optionally `WRITING_REPO_BRANCH`. Put `.md` or `.mdx` articles in its `posts/` directory. Frontmatter must include `title`, a lowercase hyphenated `slug`, `description`, ISO `date`, a boolean `published`, and a string array `tags`. Optional fields include `updatedAt`, `category`, `coverImage`, `readTime`, `seoTitle`, and `seoDescription`. Only entries with `published: true` appear in the listing, article routes, and sitemap. A private source repository also needs `GITHUB_TOKEN` configured on the server.

## Contact form and scheduling

Public experience and skill queries require `is_published = true`. If Supabase is not configured, the repository profile supplies experience and skill fallbacks; configured empty results do not republish hidden records. Project visibility is controlled by `projects.state`. Project verification is stored in the existing `projects.data.verification` JSON property, defaulting to `needs-review` when unset. The deployed project table has no separate verification column.

Database posts use their slug as the administration identifier. Public writing comes from GitHub; saving a database post does not write to the writing repository. Tags and featured flags require the reviewed migration in `supabase/migrations/202611150001_post_metadata.sql`. It was not applied by the audit. Basic post operations work without these optional fields; attempts to save unsupported metadata fail before writing.

The writing loader honors the configured branch for both listings and article bodies, supports frontmatter slugs that differ from filenames, normalizes YAML dates, and skips malformed files with server diagnostics. Markdown and MDX render on the server. External MDX permits static, allowlisted markup and local components; JavaScript expressions, imports, spread attributes, event handlers, unsafe URLs and arbitrary components are rejected. JavaScript frontmatter is disabled. Do not enable arbitrary MDX execution to accommodate an article.

The contact form submits to a server action in `src/app/contact/actions.ts`. The action validates fields, checks a CSRF token and per-email rate limit, and stores the enquiry in Supabase `contact_messages`. When the three Resend variables are present it also sends an email notification. If email delivery is not configured or fails, a successfully stored message still returns as accepted; check the admin inbox for enquiries. Configure the Supabase schema, row-level security, and admin role function to match the app's queries before deployment.

There is no scheduling provider or booking page configured. Conversations are arranged through the email link on the contact page.

Contact storage requires anonymous INSERT access under a narrow RLS policy; anonymous SELECT access to the inbox is not required. Message read state is represented by the existing `status` field. Submission attempts have stable row IDs so retries do not create additional enquiries. Resend notifications remain independent of persistence.

The contact limiter allows five attempts per email and twenty per visitor IP per hour in one server process. Q&A has its own per-process limit. Before deploying multiple instances, add a shared limiter or an enforced gateway rule, and ensure the hosting proxy supplies trusted forwarding headers. In-memory counters alone do not provide a distributed abuse limit.

Supabase OAuth and email confirmation redirect through `/auth/callback`; allowlist that URL in Supabase and the OAuth provider configuration. `src/proxy.ts` refreshes authentication cookies for admin/auth routes. Admin reads and mutations independently verify the current user and admin role. The Q&A action accepts `GOOGLE_GENAI_API_KEY`, with the existing `GEMINI_API_KEY` name retained as a fallback.

## SEO

- Shared title defaults, metadata base, robots defaults, and social-card defaults live in `src/app/layout.tsx`.
- Route titles, descriptions, canonical URLs, Open Graph and Twitter fields are defined in the relevant App Router page files. Project and article detail pages generate metadata from published content.
- The homepage emits Person and WebSite JSON-LD; project and article pages emit their respective CreativeWork/SoftwareApplication and BlogPosting JSON-LD.
- `src/app/sitemap.ts` includes public routes and published project/article slugs. `src/app/robots.ts` links the sitemap and disallows admin, auth, and API paths.
- Admin and sign-in pages are marked `noindex`. Unpublished writing entries are not listed or included in the sitemap.

When editing profile or SEO data, keep `src/data/site.ts`, the homepage settings in Supabase, and visible page copy consistent. Structured data should only contain verified public information.

## Deployment

Build and run with `pnpm build` and `pnpm start` in an environment supporting Next.js 16. Vercel is compatible with this Next.js application, but deployment is not configured in the repository. Set the required environment variables in the hosting provider, configure Supabase tables, policies and admin role, and ensure the writing repository is reachable from the server. For contact email notifications, configure a sender accepted by Resend. The `next/font/google` fonts are fetched during build, so the build environment needs access to the configured font source or a suitable network connection.
