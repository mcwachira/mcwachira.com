import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cache } from "react";

import { getHomeContent } from "@/lib/content";
import { formatDate } from "@/lib/format";
import { Page, SectionHead, Band } from "@/components/page-layout";
import { ProjectVisual, FlowDiagram } from "@/components/project-visuals";
import { HeroScene } from "@/components/hero-scene";
import { sortEngineeringProjects } from "@/lib/project-order";

import {
  profile,
  metrics as defaultMetrics,
  focus,
  stack,
  principles,
  architecture,
  industries,
} from "@/data/site";

const defaultTitle =
    "Charles Wachira | Software Engineer & Technical Lead";

const defaultDescription =
    "Charles Wachira is a software engineer and technical lead based in Nairobi, Kenya, specializing in full-stack software, Zoho CRM, business automation and API integrations.";

/**
 * Load homepage data on the server.
 *
 * React cache() allows generateMetadata() and the page to reuse
 * the same result during a server render.
 */
const getHomeContentCached = cache(getHomeContent);

const getHomeData = cache(async () => {
  const { projects, posts, experiences, settings } =
      await getHomeContentCached();

  return { projects, posts, experiences, settings };
});

/**
 * Next.js SEO metadata.
 * Replaces TanStack Router's head() configuration.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getHomeData();

  const title = settings?.homeTitle || defaultTitle;
  const description = settings?.homeDescription || defaultDescription;

  const ogTitle = settings?.ogTitle || title;
  const ogDescription = settings?.ogDescription || description;

  return {
    title: { absolute: title },
    description,

    alternates: {
      canonical: "https://www.mcwachira.com/",
    },

    openGraph: {
      title: ogTitle,
      description: ogDescription,
      type: "profile",
      url: "https://www.mcwachira.com/",
      siteName: "Charles Wachira",
    },

    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
    },
  };
}

export default async function Home() {
  const { projects, posts, experiences, settings } = await getHomeData();

  const featured = projects.cases.filter((project) => project.featured);
  const publishedEngineering = projects.builds;
  const ecosystemProjects = sortEngineeringProjects(publishedEngineering
      .filter((project) => project.caseStudy?.relatedSlugs.length));

  const metricList = settings?.metrics?.length
      ? settings.metrics
      : defaultMetrics;

  const employment = experiences.filter(
      (experience) => experience.kind === "Employment",
  );

  const personData = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": "https://www.mcwachira.com/#person",
    name: profile.name,
    jobTitle: "Software Engineer, Full-Stack Developer, Automation Specialist and Zoho CRM Technical Lead",
    email: `mailto:${profile.email}`,
    url: "https://www.mcwachira.com",
    address: {
      "@type": "PostalAddress",
      addressLocality: "Nairobi",
      addressCountry: "KE",
    },
    sameAs: [profile.linkedin, profile.github],
    knowsAbout: profile.specialisms,
  };

  const websiteData = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": "https://www.mcwachira.com/#website",
    name: "Charles Wachira",
    url: "https://www.mcwachira.com",
    publisher: { "@id": "https://www.mcwachira.com/#person" },
  };

  return (
      <>
        {/* Structured data for search engines */}
        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(personData).replace(/</g, "\\u003c"),
            }}
        />

        <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(websiteData).replace(/</g, "\\u003c"),
            }}
        />

        <Page>
          {/* 02 — HERO */}
          <section className="rule-field border-b border-border">
            <div className="shell grid12 relative items-start py-10 sm:py-14 md:py-20 lg:py-24">
              <HeroScene className="pointer-events-none absolute inset-0 opacity-50" />

              <div className="relative col-span-2 min-w-0 md:col-span-6 lg:col-span-8 rise">
                <p className="label">01 / Profile — Based in Nairobi</p>

                <h1 className="fluid-display mt-5 min-w-0 max-w-[16ch] text-balance font-bold leading-[0.94] tracking-[-0.055em] sm:max-w-[18ch] sm:leading-[0.96] lg:max-w-none lg:text-[clamp(3.75rem,5.25vw,7rem)] lg:leading-[0.98]">
                  <span className="block">Software engineer</span>
                  <span className="block">building applications,</span>
                  <span className="mt-[0.18em] block">
                    <span className="inline-block bg-accent px-[0.1em] py-[0.01em] leading-none text-accent-foreground">
                      integrations
                    </span>
                  </span>
                  <span className="block">and business automation.</span>
                </h1>

                <p className="mt-7 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
                  {settings?.statement ?? profile.statement}
                </p>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {settings?.currentLine ??
                      "Currently technical lead at Finlanza, working across full-stack engineering, CRM architecture, automation and technical delivery."}
                </p>

                <div className="mt-8 flex flex-col gap-3 min-[420px]:flex-row min-[420px]:flex-wrap">
                  <Link
                      href="/work"
                      className="press edge inline-flex items-center justify-center bg-foreground px-5 py-3 text-center font-mono text-xs uppercase tracking-[0.14em] text-background"
                  >
                    View selected work
                  </Link>

                  <Link
                      href="/contact"
                      className="press edge inline-flex items-center justify-center bg-background px-5 py-3 text-center font-mono text-xs uppercase tracking-[0.14em]"
                  >
                    Let&rsquo;s work together
                  </Link>
                </div>
              </div>

              {/* Technical identity module */}
              <aside className="relative col-span-2 mt-10 min-w-0 md:col-span-6 lg:col-span-4 lg:mt-0">
                <div className="edge shadow-hard bg-surface">
                  <div className="hairline flex items-center justify-between border-b border-border px-4 py-2">
                    <span className="label">Identity</span>
                    <span className="label">CW / 01</span>
                  </div>

                  <dl className="divide-y divide-rule">
                    {[
                      ["Location", profile.location],
                      ["Role", "Software Engineer"],
                      ["Also", "Technical Lead"],
                      ["Experience", `${profile.years} years`],
                    ].map(([key, value]) => (
                        <div
                            key={key}
                            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3"
                        >
                          <dt className="label">{key}</dt>
                          <dd className="min-w-0 text-right font-display text-sm font-bold">
                            {value}
                          </dd>
                        </div>
                    ))}
                  </dl>

                  <div className="grid grid-cols-2 border-t border-border">
                    {[
                      "Full-stack",
                      "Systems",
                      "Automation",
                      "Integrations",
                    ].map((technology, index) => (
                        <span
                            key={technology}
                            className={`px-4 py-3 font-mono text-[11px] uppercase tracking-[0.14em] ${
                                index % 2 === 0 ? "border-r border-rule" : ""
                            } ${index < 2 ? "border-b border-rule" : ""}`}
                        >
                      {technology}
                    </span>
                    ))}
                  </div>
                </div>

                <p className="label mt-3">
                  Building software systems — full-stack + automation
                </p>
              </aside>
            </div>
          </section>

          {/* 03 — METRICS */}
          <section className="border-b border-border bg-surface">
            <div className="shell grid grid-cols-2 divide-rule lg:grid-cols-4">
              {metricList.map((metric, index) => (
                  <div
                      key={metric.label}
                      className={`min-w-0 py-6 ${
                          index % 2 === 1
                              ? "border-l border-rule pl-4 sm:pl-6"
                              : ""
                      } ${
                          index < 2
                              ? "border-b border-rule lg:border-b-0"
                              : ""
                      } ${
                          index === 2 || index === 3
                              ? "lg:border-l lg:border-rule lg:pl-6"
                              : ""
                      } ${index === 0 ? "lg:pl-0" : ""}`}
                  >
                    <p className="font-display text-4xl font-bold leading-none tracking-[-0.05em] sm:text-5xl lg:text-[3.5rem]">
                      {metric.value}
                    </p>

                    <p className="mt-3 max-w-[16ch] text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {metric.label}
                    </p>
                  </div>
              ))}
            </div>
          </section>

          {/* 04 — ENGINEERING FOCUS */}
          <Band>
            <SectionHead
                no="02"
                title="Engineering Focus"
                lead="Four areas that account for most of the work I ship. They usually appear together on the same project."
                meta={["Architecture", "Implementation", "Integration"]}
            />

            <div className="grid12">
              {focus.map((item) => (
                  <article
                      key={item.no}
                      className={`col-span-2 min-w-0 border-t border-border pt-5 md:col-span-3 ${item.span}`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="label">{item.no}</span>
                      <span className="label">{item.tech.length} tech</span>
                    </div>

                    <h3 className="mt-4 font-display text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                      {item.title}
                    </h3>

                    <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">
                      {item.body}
                    </p>

                    <ul className="mt-4 flex flex-wrap gap-1.5">
                      {item.tech.map((technology) => (
                          <li
                              key={technology}
                              className="edge px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors hover:bg-accent hover:text-accent-foreground"
                          >
                            {technology}
                          </li>
                      ))}
                    </ul>
                  </article>
              ))}
            </div>
          </Band>

          {/* 05 — SELECTED WORK */}
          <Band>
            <SectionHead
                no="03"
                title="Selected Work"
                lead="Completed enterprise systems and professional case studies across financial operations, real estate, construction, hospitality and NGO operations."
                meta={["2018—2026", "Nairobi / Remote"]}
            />

            {ecosystemProjects.length > 0 && (
                <section className="mb-12 border-y border-border" aria-labelledby="home-zohoarmco-heading">
                  <div className="grid12 border-b border-border py-5">
                    <h2 id="home-zohoarmco-heading" className="col-span-2 font-display text-2xl font-bold md:col-span-8">ZohoArmco Fiscalization Ecosystem</h2>
                    <p className="col-span-2 mt-2 text-sm text-muted-foreground md:col-span-4 md:mt-0 md:self-end">Three completed enterprise systems for fiscal processing, controlled service communication and operations.</p>
                  </div>
                  <ul className="grid gap-0 md:grid-cols-3">
                    {ecosystemProjects.map((project) => (
                      <li key={project.slug} className="min-w-0 border-b border-border p-4 md:border-b-0 md:border-r last:border-0">
                        <Link href={`/work/${project.slug}`} className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                          {project.image ? (
                            <div className="relative aspect-[16/8] overflow-hidden border border-border bg-surface">
                              <Image src={project.image} alt={project.imageAlt ?? ""} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover object-top" />
                            </div>
                          ) : (
                            <div className="overflow-hidden"><div className="transition-transform duration-300 group-hover:-translate-y-1"><ProjectVisual flow={project.flow} no={project.no} /></div></div>
                          )}
                          <p className="mt-4 flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3"><span className="label">{project.category}</span><span className="label text-foreground">{project.statusLabel}</span></p>
                          <h3 className="mt-2 font-display text-xl font-bold group-hover:text-muted-foreground">{project.title}</h3>
                          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{project.summary}</p>
                          <span className="mt-4 inline-block border-b border-accent pb-0.5 font-mono text-xs uppercase tracking-[0.12em]">View case study →</span>
                        </Link>
                        {project.live && (
                          <div className="mt-3">
                            <a href={project.live} target="_blank" rel="noopener noreferrer" className="border-b border-accent pb-0.5 font-mono text-xs uppercase tracking-[0.1em]">View Live Application ↗</a>
                            {project.accessNote && <p className="mt-2 text-xs text-muted-foreground">{project.accessNote}</p>}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
            )}

            <div className="grid12">
              {featured.length === 0 && <p className="col-span-full text-muted-foreground">Selected case studies are currently unavailable. You can contact me to discuss my work.</p>}
              {featured.map((project) => (
                  <article
                      key={project.slug}
                      className={`group col-span-2 min-w-0 md:col-span-6 ${project.span}`}
                  >
                    <Link href={`/work/${project.slug}`} className="block">
                      <div className="overflow-hidden">
                        <div className="transition-transform duration-500 ease-out group-hover:-translate-y-1">
                          <ProjectVisual
                              flow={project.flow}
                              no={project.no}
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex items-baseline justify-between gap-4 border-t border-border pt-3">
                    <span className="label">
                      {project.no} — {project.category}
                    </span>

                        <span className="label">{project.year}</span>
                      </div>

                      <h3 className="mt-2 font-display text-2xl font-bold transition-colors group-hover:text-muted-foreground sm:text-3xl">
                        {project.title}
                      </h3>

                      <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                        {project.summary}
                      </p>

                      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
                        {project.technologies.slice(0, 5).map((technology) => (
                            <li key={technology} className="label">
                              {technology}
                            </li>
                        ))}
                      </ul>

                      <p className="mt-3 font-mono text-xs uppercase tracking-[0.14em] text-foreground">
                    <span className="border-b border-accent pb-0.5 transition-colors group-hover:border-foreground">
                      View case study &rarr;
                    </span>
                      </p>
                    </Link>
                  </article>
              ))}
            </div>
          </Band>

          {/* BUILT IN PUBLIC */}
          <Band className="border-t border-border">
            <SectionHead
                no="03b"
                title="Built in Public"
                lead="What I'm building now, on GitHub. Kept separate from client work and labelled honestly — current builds are current builds."
                meta={[
                  `${publishedEngineering.length} engineering projects`,
                  "github.com/mcwachira",
                ]}
            />

            <ul className="border-t border-border">
              {!publishedEngineering.some(project => project.featured && !project.caseStudy) && <li className="py-5 text-muted-foreground">Explore my GitHub profile for current engineering work.</li>}
              {publishedEngineering
                  .filter((project) => project.featured && !project.caseStudy)
                  .sort((a, b) => a.featuredOrder - b.featuredOrder)
                  .map((project) => (
                      <li
                          key={project.slug}
                          className="border-b border-border"
                      >
                        <Link
                            href={`/work/${project.slug}`}
                            className="group grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4 gap-y-2 py-5 transition-colors duration-200 hover:bg-surface sm:grid-cols-6 lg:grid-cols-12"
                        >
                    <span className="label row-span-3 pt-1 sm:col-span-1 sm:row-span-1">
                      {project.no}
                    </span>

                          <span className="min-w-0 font-display text-lg font-bold transition-colors group-hover:text-muted-foreground sm:col-span-5 sm:text-xl lg:col-span-3">
                      {project.title}
                    </span>

                          <span className="col-span-2 min-w-0 text-sm leading-relaxed text-muted-foreground sm:col-span-6 lg:col-span-5">
                      {project.summary}
                    </span>

                          <span className="col-span-2 sm:col-span-6 lg:col-span-3 lg:text-right">
                      <span
                          className={`inline-block px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.1em] ${
                              project.currentBuild
                                  ? "bg-accent text-accent-foreground"
                                  : "edge"
                          }`}
                      >
                        {project.statusLabel}
                      </span>
                    </span>
                        </Link>
                      </li>
                  ))}
            </ul>

            <p className="mt-6 font-mono text-xs uppercase tracking-[0.14em]">
              <Link
                  href="/work"
                  className="border-b border-accent pb-0.5"
              >
                All work and repositories &rarr;
              </Link>
            </p>
          </Band>

          {/* 06 — ARCHITECTURE + PRINCIPLES */}
          <Band className="bg-surface">
            <SectionHead
                no="04"
                title="How I Build"
                lead="The shape most of my systems take, and the principles that decide the trade-offs inside them."
                meta={["Systems thinking", "Trade-offs"]}
            />

            <div className="grid12">
              <div className="col-span-2 min-w-0 md:col-span-6 lg:col-span-5">
                <p className="label mb-5">System layers</p>
                <FlowDiagram steps={architecture} />
              </div>

              <div className="col-span-2 min-w-0 md:col-span-6 lg:col-span-6 lg:col-start-7">
                <p className="label mb-5">Principles</p>

                <ul className="divide-y divide-rule border-y border-rule">
                  {principles.map((principle) => (
                      <li
                          key={principle.no}
                          className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 py-4"
                      >
                    <span className="label pt-1">
                      {principle.no}
                    </span>

                        <div className="min-w-0">
                          <p className="font-display text-base font-bold uppercase leading-snug tracking-tight">
                            {principle.text}
                          </p>

                          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                            {principle.note}
                          </p>
                        </div>
                      </li>
                  ))}
                </ul>
              </div>
            </div>
          </Band>

          {/* 07 — TECHNOLOGY INDEX */}
          <Band>
            <SectionHead
                no="05"
                title="Technology Index"
                lead="What I actually work with, grouped the way I use it rather than as a logo wall."
                meta={[
                  "Index",
                  `${stack.reduce(
                      (total, group) => total + group.items.length,
                      0,
                  )} entries`,
                ]}
            />

            <dl className="divide-y divide-rule border-y border-rule">
              {stack.map((group) => (
                  <div
                      key={group.category}
                      className="grid12 gap-y-2 py-4"
                  >
                    <dt className="label col-span-2 md:col-span-2 lg:col-span-3">
                      {group.category}
                    </dt>

                    <dd className="col-span-2 min-w-0 md:col-span-4 lg:col-span-9">
                      <ul className="flex flex-wrap gap-x-5 gap-y-2">
                        {group.items.map((technology) => (
                            <li
                                key={technology}
                                className="font-mono text-sm"
                            >
                              {technology}
                            </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
              ))}
            </dl>
          </Band>

          {/* 08 — EXPERIENCE */}
          <Band className="bg-surface">
            <SectionHead
                no="06"
                title="Experience"
                lead="Software developer to technical lead, across product work and long-running client systems."
                meta={["2018 — Present"]}
            />

            <ol className="border-t border-border">
              {employment.map((experience) => (
                  <li
                      key={experience.id}
                      className="grid12 gap-y-5 border-b border-rule py-6"
                  >
                    <div className="col-span-2 min-w-0 md:col-span-2 lg:col-span-3">
                      <p className="label">
                        {experience.start_label} — {experience.end_label}
                      </p>

                      <p className="label mt-1">
                        {experience.location}
                      </p>
                    </div>

                    <div className="col-span-2 min-w-0 md:col-span-4 lg:col-span-6">
                      <h3 className="font-display text-xl font-bold sm:text-2xl">
                        {experience.role}
                      </h3>

                      <p className="mt-1 font-mono text-sm text-accent-foreground dark:text-foreground">
                        {experience.company}
                      </p>

                      <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                        {experience.description}
                      </p>
                    </div>

                    <ul className="col-span-2 space-y-2 md:col-span-6 lg:col-span-3">
                      {experience.achievements.map((achievement) => (
                          <li
                              key={achievement}
                              className="text-sm leading-snug text-muted-foreground"
                          >
                      <span className="mr-2 text-accent-ink">
                        &#9633;
                      </span>
                            {achievement}
                          </li>
                      ))}
                    </ul>
                  </li>
              ))}
            </ol>

            <p className="label mt-4 leading-relaxed">
              Progression: Software Developer &rarr; Front-End Engineer
              &rarr; Full-Stack Engineer &rarr; Technical Lead
            </p>
          </Band>

{/* 09 — WRITING */}
          <Band>
            <SectionHead
                no="07"
                title="Blog"
                lead="Notes on engineering problems I have actually worked through."
            />

            <ul className="divide-y divide-rule border-y border-rule">
              {posts.length === 0 && <li className="py-5 text-muted-foreground">Technical notes will appear here as they are published.</li>}
              {posts.slice(0, 3).map((post, index) => (
                  <li
                      key={post.slug}
                      className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2 py-5 sm:grid-cols-6 lg:grid-cols-12"
                  >
                <span className="label row-span-2 pt-1 sm:col-span-1 sm:row-span-1">
                  {String(index + 1).padStart(2, "0")}
                </span>

                      <div className="min-w-0 sm:col-span-5 lg:col-span-3">
                        <span className="label">{post.category}</span>
                      </div>

                      <div className="min-w-0 sm:col-span-5 lg:col-span-5">
                        <h3 className="font-display text-lg font-bold leading-snug sm:text-xl">
                          <Link
                              href={`/writing/${post.slug}`}
                              className="transition-colors hover:text-muted-foreground"
                          >
                            {post.title}
                          </Link>
                        </h3>
                      </div>

                      <div className="col-start-2 flex flex-wrap gap-x-4 gap-y-1 sm:col-span-5 sm:col-start-2 lg:col-span-3 lg:col-start-auto lg:justify-end">
                <span className="label">
                  {formatDate(post.date)}
                </span>

                          <span className="label">{post.readTime}</span>
                        </div>
                      </li>
              ))}
            </ul>

            <Link
                href="/writing"
                className="label mt-5 inline-block border-b border-accent pb-0.5 text-foreground"
            >
              All notes &rarr;
            </Link>
          </Band>

          {/* 10 — ABOUT */}
          <Band className="bg-surface">
            <SectionHead
                no="08"
                title="About"
                meta={[profile.location, `${profile.years} years`]}
            />

            <div className="grid12">
              <div className="col-span-2 min-w-0 space-y-4 md:col-span-6 lg:col-span-7">
                <p className="text-lg leading-relaxed">
                  I have spent {profile.years} years building software, most
                  of it for businesses where the software has to match how
                  the operation already works. That has meant full-stack
                  applications, CRM architecture, automation and the
                  integrations between systems that were never designed
                  to talk to each other.
                </p>

                <p className="leading-relaxed text-muted-foreground">
                  My work now centres on CRM architecture, business
                  automation, API integrations, custom business
                  applications and technical leadership — architecting
                  the system, implementing it, testing it, deploying it
                  and training the team that runs it afterwards.
                </p>

                <Link
                    href="/about"
                    className="press edge inline-flex items-center justify-center bg-background px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em]"
                >
                  More about me
                </Link>
              </div>

              <div className="col-span-2 min-w-0 md:col-span-6 lg:col-span-4 lg:col-start-9">
                <p className="label">Industries</p>

                <ul className="mt-3 divide-y divide-rule border-y border-rule">
                  {industries.map((industry) => (
                      <li
                          key={industry}
                          className="py-2 font-mono text-sm"
                      >
                        {industry}
                      </li>
                  ))}
                </ul>
              </div>
            </div>
          </Band>

          {/* 11 — CONTACT */}
          <section className="border-t border-border py-16 sm:py-20 md:py-28">
            <div className="shell grid12">
              <div className="col-span-2 min-w-0 md:col-span-6 lg:col-span-7">
                <p className="label">09 / Contact</p>

                <h2 className="fluid-display mt-4 max-w-[12ch] text-balance font-bold leading-[0.94] tracking-[-0.05em]">
                  <span className="block">Have a system</span>
                  <span className="block">that needs</span>
                  <span className="block">building?</span>
                </h2>
              </div>

              <div className="col-span-2 min-w-0 md:col-span-6 lg:col-span-4 lg:col-start-9 lg:self-end">
                <p className="leading-relaxed text-muted-foreground">
                  I take on software systems, business applications,
                  integrations, automation and full technical delivery.
                  Tell me what the operation needs to do and I will tell
                  you what it takes to build.
                </p>

                <Link
                    href="/contact"
                    className="press edge mt-7 inline-flex min-h-12 items-center justify-center bg-accent px-6 py-3 font-mono text-xs uppercase tracking-[0.14em] text-accent-foreground transition-transform duration-200 hover:-translate-y-0.5"
                >
                  Start a conversation
                </Link>
              </div>
            </div>
          </section>
        </Page>
      </>
  );
}
