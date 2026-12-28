import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Page } from "@/components/page-layout";
import { StructuredData } from "@/components/structured-data";
import {
    FlowDiagram,
    ProjectVisual,
} from "@/components/project-visuals";
import {
    type Project,
    type EngineeringProject,
} from "@/data/site";
import { listProjects } from "@/lib/content.functions";
import { toBuild, toCaseStudy } from "@/lib/content";
import { breadcrumbEntity, entityGraph, projectEntity, webPageEntity, SITE_ORIGIN } from "@/lib/seo/structured-data";
import { hasIndexableProjectSummary } from "@/lib/seo/indexability";

type ProjectEntry =
    | { kind: "case-study"; data: Project }
    | { kind: "engineering"; data: EngineeringProject };

// Resolve unknown slugs before streaming so missing projects retain HTTP 404.
export const instant = false;


export async function generateStaticParams() {
    const rows = await listProjects();

    return rows.length > 0
        ? rows.map((row) => ({ slug: row.slug }))
        : [{ slug: "__no-published-projects__" }];
}
async function findProject(slug: string): Promise<ProjectEntry | null> {
    const rows = await listProjects();

    const caseStudy = rows
        .filter((row) => row.kind === "case-study")
        .map(toCaseStudy)
        .find((project) => project.slug === slug);

    if (caseStudy) {
        return {
            kind: "case-study",
            data: caseStudy,
        };
    }

    const engineeringProject = rows
        .filter((row) => row.kind === "engineering")
        .map(toBuild)
        .find((project) => project.slug === slug);

    if (engineeringProject) {
        return {
            kind: "engineering",
            data: engineeringProject,
        };
    }

    return null;
}

type PageProps = {
    params: Promise<{ slug: string }>;
};

export async function generateMetadata({
                                            params,
                                        }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const entry = await findProject(slug);

    if (!entry) {
        notFound();
    }

    const project = entry.data;
    const kind = entry.kind === "case-study" ? "Case Study" : "Project";
    const title = `${project.title} — ${kind}`;
    const url = `https://www.mcwachira.com/work/${project.slug}`;

    return {
        title,
        ...(project.summary.trim() ? { description: project.summary } : {}),
        robots: {
            index: hasIndexableProjectSummary(project.title, project.summary),
            follow: true,
        },
        alternates: {
            canonical: url,
        },
        openGraph: {
            title,
            description: project.summary || title,
            type: "article",
            url,
            images: [{ url: `${url}/opengraph-image`, width: 1200, height: 630, alt: `${project.title} engineering case study by Charles Wachira` }],
        },
        twitter: {
            card: "summary_large_image",
            title,
            description: project.summary || title,
            images: [{ url: `${url}/twitter-image`, width: 1200, height: 630, alt: `${project.title} engineering case study by Charles Wachira` }],
        },
    };
}

export default async function ProjectDetailPage({ params }: PageProps) {
    const { slug } = await params;
    const entry = await findProject(slug);

    if (!entry) {
        notFound();
    }

    const project = entry.data;
    const url = `${SITE_ORIGIN}/work/${project.slug}`;
    const breadcrumb = breadcrumbEntity(url, [
        { name: "Home", url: `${SITE_ORIGIN}/` },
        { name: "Work", url: `${SITE_ORIGIN}/work` },
        { name: project.title, url },
    ]);
    const structuredData = entityGraph(
        webPageEntity(url, project.title, { "@id": `${url}#project` }),
        projectEntity({
            url,
            title: project.title,
            description: project.summary,
            kind: entry.kind,
            ...(entry.kind === "engineering" ? { codeRepository: (project as EngineeringProject).github } : {}),
            technologies: project.technologies,
        }),
        breadcrumb,
    );

    if (entry.kind === "case-study") {
        return <><StructuredData data={structuredData} /><CaseStudyPage project={entry.data} /></>;
    }

    const rows = await listProjects();
    const bySlug = new Map(rows.filter((row) => row.kind === "engineering").map((row) => {
        const relatedProject = toBuild(row);
        return [relatedProject.slug, relatedProject] as const;
    }));
    const relatedProjects = (entry.data.caseStudy?.relatedSlugs ?? [])
        .map((relatedSlug) => bySlug.get(relatedSlug))
        .filter((relatedProject): relatedProject is EngineeringProject => Boolean(relatedProject));

    return <><StructuredData data={structuredData} /><BuildPage project={entry.data} relatedProjects={relatedProjects} /></>;
}

function Chapter({
                     no,
                     title,
                     children,
                 }: {
    no: string;
    title: string;
    children: ReactNode;
}) {
    return (
        <section className="grid12 border-t border-rule py-8">
            <div className="col-span-2 md:col-span-2 lg:col-span-3">
                <p className="label">
                    {no} — {title}
                </p>
            </div>

            <div className="col-span-2 md:col-span-4 lg:col-span-8">
                {children}
            </div>
        </section>
    );
}

function CaseStudyPage({ project }: { project: Project }) {
    const related = [
        // Related case studies are populated below from the other
        // published case studies when the page data is available.
    ];

    return (
        <Page>
            <section className="border-b border-border">
                <div className="shell grid12 py-10 md:py-14">
                    <div className="col-span-2 md:col-span-6 lg:col-span-8">
                        <Link
                            href="/work"
                            className="label border-b border-accent pb-0.5 text-foreground"
                        >
                            ← All work
                        </Link>

                        <p className="label mt-6">
                            {project.no} / {project.category}
                        </p>

                        <h1 className="fluid-display mt-3 font-bold">
                            {project.title}
                        </h1>

                        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
                            {project.summary}
                        </p>
                    </div>

                    <dl className="col-span-2 mt-8 divide-y divide-rule border-y border-rule md:col-span-6 lg:col-span-4 lg:mt-0 lg:self-end">
                        {[
                            ["Client", project.client],
                            ["Year", project.year],
                            ["Type", project.type],
                            ["Role", project.role],
                        ].map(([label, value]) => (
                            <div
                                key={label}
                                className="flex items-baseline justify-between gap-4 py-3"
                            >
                                <dt className="label">{label}</dt>
                                <dd className="text-right font-mono text-sm">
                                    {value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </section>

            <div className="shell py-10 md:py-14">
                <div className="grid12 pb-6">
                    <div className="col-span-2 md:col-span-6 lg:col-span-8">
                        <ProjectVisual
                            flow={project.flow}
                            no={project.no}
                        />
                    </div>

                    <div className="col-span-2 md:col-span-6 lg:col-span-4 lg:self-end">
                        <p className="label">System flow</p>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                            A schematic of how state moves through the
                            system, drawn from the implementation rather
                            than used as a decorative diagram.
                        </p>
                    </div>
                </div>

                <Chapter no="01" title="Overview">
                    <p className="max-w-prose text-lg leading-relaxed">
                        {project.summary}
                    </p>
                </Chapter>

                <Chapter no="02" title="The Problem">
                    <p className="max-w-prose leading-relaxed text-muted-foreground">
                        {project.problem}
                    </p>
                </Chapter>

                <Chapter no="03" title="My Role">
                    <p className="font-display text-2xl font-bold">
                        {project.role}
                    </p>
                </Chapter>

                <Chapter no="04" title="Approach">
                    <ol className="max-w-prose space-y-3">
                        {project.approach.map((step, index) => (
                            <li
                                key={`${index}-${step}`}
                                className="grid grid-cols-[2rem_1fr] gap-3"
                            >
                                <span className="label pt-1">
                                    {String(index + 1).padStart(2, "0")}
                                </span>
                                <span className="leading-relaxed text-muted-foreground">
                                    {step}
                                </span>
                            </li>
                        ))}
                    </ol>
                </Chapter>

                <Chapter no="05" title="Technologies">
                    <ul className="flex flex-wrap gap-2">
                        {project.technologies.map((technology) => (
                            <li
                                key={technology}
                                className="edge px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em]"
                            >
                                {technology}
                            </li>
                        ))}
                    </ul>
                </Chapter>

                <Chapter no="06" title="Key Decisions">
                    <ul className="max-w-prose space-y-4">
                        {project.decisions.map((decision) => (
                            <li
                                key={decision}
                                className="border-l-2 border-accent pl-4 leading-relaxed"
                            >
                                {decision}
                            </li>
                        ))}
                    </ul>
                </Chapter>

                <Chapter no="07" title="Outcome">
                    <ul className="space-y-3">
                        {project.outcomes.map((outcome) => (
                            <li
                                key={outcome}
                                className="font-display text-xl font-bold leading-snug md:text-2xl"
                            >
                                {outcome}
                            </li>
                        ))}
                    </ul>
                </Chapter>

                <Chapter no="08" title="Data Flow">
                    <FlowDiagram
                        steps={project.flow.map((step) => ({
                            label: step,
                        }))}
                    />
                </Chapter>
            </div>

            {related.length > 0 && (
                <section className="border-t border-border bg-surface py-12">
                    <div className="shell">
                        <p className="label">09 — Related work</p>
                    </div>
                </section>
            )}
        </Page>
    );
}

function ZohoArmcoArchitecture({ current }: { current: string }) {
    return (
        <section className="border border-border bg-surface p-4 sm:p-6" aria-labelledby="armco-architecture-title">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
                <h2 id="armco-architecture-title" className="font-display text-lg font-bold">ZohoArmco ecosystem architecture</h2>
                <span className="label">{current}</span>
            </div>
            <p className="sr-only">Zoho Books sends invoice and credit note submissions to the Gateway, which routes approved requests to Middleware. Middleware coordinates PostgreSQL-backed processing and the Tremol fiscal control unit, which communicates with KRA eTIMS. The Dashboard calls the Gateway through its server-side API. Middleware also manages fiscal evidence writeback to Zoho Books.</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="border border-border bg-background p-3"><p className="label">Accounting source</p><p className="mt-2 font-mono text-sm">Zoho Books</p></div>
                <div className="border border-border bg-background p-3"><p className="label">Public integration boundary</p><p className="mt-2 font-mono text-sm">ZohoArmco Gateway</p></div>
                <div className="border border-accent bg-background p-3"><p className="label">Fiscal workflow</p><p className="mt-2 font-mono text-sm">ZohoArmco Middleware</p></div>
            </div>
            <p className="my-2 text-center font-mono text-xs text-muted-foreground" aria-hidden="true">Zoho Books → Gateway → Middleware</p>
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="border border-border bg-background p-3"><p className="label">Durable state</p><p className="mt-2 font-mono text-sm">PostgreSQL</p></div>
                <div className="border border-border bg-background p-3"><p className="label">Fiscal device</p><p className="mt-2 font-mono text-sm">Tremol fiscal control unit → KRA eTIMS</p></div>
                <div className="border border-border bg-background p-3 sm:col-span-2"><p className="label">Operations interface</p><p className="mt-2 font-mono text-sm">ZohoArmco Dashboard → server API → Gateway → Middleware</p></div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Middleware owns durable fiscalization state, device coordination, receipt evidence, reconciliation and Zoho Books writeback. The Dashboard uses a same-origin server API and Gateway; it does not access PostgreSQL or the device directly.</p>
        </section>
    );
}

function BuildPage({
                       project,
                       relatedProjects,
                   }: {
    project: EngineeringProject;
    relatedProjects: EngineeringProject[];
}) {
    let chapterNumber = 0;

    const nextChapter = () =>
        String(++chapterNumber).padStart(2, "0");

    return (
        <Page>
            <section className="border-b border-border">
                <div className="shell grid12 py-10 md:py-14">
                    <div className="col-span-2 md:col-span-6 lg:col-span-8">
                        <Link
                            href="/work"
                            className="label border-b border-accent pb-0.5 text-foreground"
                        >
                            ← All work
                        </Link>

                        <p className="label mt-6">
                            {project.no} / {project.category}
                        </p>

                        <h1 className="fluid-display mt-3 font-bold">
                            {project.title}
                        </h1>

                        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">
                            {project.summary}
                        </p>

                        <div className="mt-6 flex flex-wrap gap-3">
                            {project.github && (
                                <a
                                    href={project.github}
                                    data-analytics-target="github"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`View ${project.title} public GitHub repository (opens in a new tab)`}
                                    className="press edge bg-foreground px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em] text-background"
                                >
                                    Repository ↗
                                </a>
                            )}

                            {project.live && (
                                <a
                                    href={project.live}
                                    data-analytics-target="live"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`View live application for ${project.title}; opens in a new tab`}
                                    className="press edge px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em]"
                                >
                                    View Live Application ↗
                                </a>
                            )}
                        </div>
                        {project.accessNote && <p className="mt-3 text-sm text-muted-foreground">{project.accessNote}</p>}
                    </div>

                    {project.caseStudy && (
                        <div className="col-span-2 mt-8 md:col-span-12">
                            <ZohoArmcoArchitecture current={project.title} />
                        </div>
                    )}

                    <dl className="col-span-2 mt-8 divide-y divide-rule border-y border-rule md:col-span-6 lg:col-span-4 lg:mt-0 lg:self-end">
                        {[
                            ["Type", project.provenance],
                            ["Status", project.statusLabel],
                            ["Category", project.categories.join(", ")],
                        ].map(([label, value]) => (
                            <div
                                key={label}
                                className="flex items-baseline justify-between gap-4 py-3"
                            >
                                <dt className="label">{label}</dt>
                                <dd className="text-right font-mono text-sm">
                                    {value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </section>

            {project.image && (
                <section className="border-b border-border bg-surface py-8 md:py-12" aria-labelledby="project-interface-heading">
                    <div className="shell">
                        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                            <div>
                                <p className="label">Product interface</p>
                                <h2 id="project-interface-heading" className="mt-2 font-display text-xl font-bold">{project.title} interface preview</h2>
                            </div>
                            <a href={project.image} target="_blank" rel="noopener noreferrer" className="border-b border-accent pb-0.5 font-mono text-xs uppercase tracking-[0.1em]">Open full-size screenshot ↗</a>
                        </div>
                        <a href={project.image} target="_blank" rel="noopener noreferrer" aria-label={`Open the full-size ${project.title} project image in a new tab`} className="block border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                            <Image src={project.image} alt={project.imageAlt ?? ""} width={1610} height={1880} sizes="(max-width: 1280px) 100vw, 1200px" className="h-auto w-full" />
                        </a>
                        {project.accessNote && <p className="mt-3 text-sm text-muted-foreground">{project.accessNote}</p>}
                    </div>
                </section>
            )}

            {project.images && project.images.length > 0 && (
                <section className="border-b border-border bg-surface py-8 md:py-12" aria-labelledby="project-gallery-heading">
                    <div className="shell">
                        <div className="mb-4">
                            <p className="label">Project media</p>
                            <h2 id="project-gallery-heading" className="mt-2 font-display text-xl font-bold">Additional {project.title} views</h2>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-2">
                            {project.images.map((image, index) => (
                                <figure key={`${image.src}-${index}`} className="min-w-0">
                                    <a href={image.src} target="_blank" rel="noopener noreferrer" aria-label={`Open full-size image: ${image.alt}`} className="block border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                                        <div className="relative aspect-[4/3]">
                                            <Image src={image.src} alt={image.alt} fill sizes="(max-width: 640px) 100vw, 50vw" className="object-contain" />
                                        </div>
                                    </a>
                                    <figcaption className="mt-2 text-sm text-muted-foreground">{image.alt}</figcaption>
                                </figure>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            <div className="shell py-10 md:py-14">
                {project.flow.length > 0 && (
                    <div className="grid12 pb-6">
                        <div className="col-span-2 md:col-span-6 lg:col-span-8">
                            <ProjectVisual
                                flow={project.flow}
                                no={project.no}
                            />
                        </div>

                        <p className="col-span-2 text-sm leading-relaxed text-muted-foreground md:col-span-6 lg:col-span-4 lg:self-end">
                            Diagram of the documented system components and
                            request flow.
                        </p>
                    </div>
                )}

                <Chapter no={nextChapter()} title="Overview">
                    <p className="max-w-prose text-lg leading-relaxed">
                        {project.detail ?? project.summary}
                    </p>
                </Chapter>

                {project.features && (
                    <Chapter
                        no={nextChapter()}
                        title="Documented features"
                    >
                        <ul className="grid max-w-3xl gap-x-6 gap-y-2 md:grid-cols-2">
                            {project.features.map((feature) => (
                                <li
                                    key={feature}
                                    className="border-l-2 border-accent pl-3 text-muted-foreground"
                                >
                                    {feature}
                                </li>
                            ))}
                        </ul>
                    </Chapter>
                )}

                {project.caseStudy && (
                    <>
                        <Chapter no={nextChapter()} title="Business problem">
                            <p className="max-w-prose text-lg leading-relaxed">{project.caseStudy.problem}</p>
                        </Chapter>
                        <Chapter no={nextChapter()} title="Engineering challenges">
                            <ul className="space-y-2">
                                {project.caseStudy.challenges.map((item) => <li key={item} className="border-l-2 border-accent pl-3 text-muted-foreground">{item}</li>)}
                            </ul>
                        </Chapter>
                        <Chapter no={nextChapter()} title="Technical decisions">
                            <ul className="space-y-2">
                                {project.caseStudy.decisions.map((item) => <li key={item} className="border-l-2 border-accent pl-3 text-muted-foreground">{item}</li>)}
                            </ul>
                        </Chapter>
                        <Chapter no={nextChapter()} title="Reliability and security">
                            <div className="grid gap-6 md:grid-cols-2">
                                <div><h2 className="font-display text-lg font-bold">Reliability</h2><ul className="mt-3 space-y-2">{project.caseStudy.reliability.map((item) => <li key={item} className="text-muted-foreground">{item}</li>)}</ul></div>
                                <div><h2 className="font-display text-lg font-bold">Security boundaries</h2><ul className="mt-3 space-y-2">{project.caseStudy.security.map((item) => <li key={item} className="text-muted-foreground">{item}</li>)}</ul></div>
                            </div>
                        </Chapter>
                        <Chapter no={nextChapter()} title="Verification">
                            <ul className="space-y-2">{project.caseStudy.verification.map((item) => <li key={item} className="text-muted-foreground">{item}</li>)}</ul>
                        </Chapter>
                        <Chapter no={nextChapter()} title="Outcomes">
                            <ul className="space-y-3">{project.caseStudy.outcomes.map((item) => <li key={item} className="font-display text-xl font-bold leading-snug md:text-2xl">{item}</li>)}</ul>
                        </Chapter>
                    </>
                )}

                <Chapter no={nextChapter()} title="Technologies">
                    <ul className="flex flex-wrap gap-2">
                        {project.technologies.map((technology) => (
                            <li
                                key={technology}
                                className="edge px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em]"
                            >
                                {technology}
                            </li>
                        ))}
                    </ul>
                </Chapter>

                <Chapter no={nextChapter()} title="Source">
                    <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                        {project.github
                            ? "Implementation details were checked against the linked repository and its documentation."
                            : "This case study describes the project work and my responsibilities."}
                    </p>
                </Chapter>
            </div>

            {project.caseStudy && relatedProjects.length > 0 && (
                <section className="border-t border-border bg-surface py-12" aria-labelledby="related-armco-heading">
                    <div className="shell">
                        <p className="label">ZohoArmco fiscalization ecosystem</p>
                        <h2 id="related-armco-heading" className="fluid-section mt-3 font-bold">Related components</h2>
                        <p className="mt-3 max-w-2xl leading-relaxed text-muted-foreground">The Middleware, Gateway and Dashboard have distinct responsibilities in one fiscalization and operations system.</p>
                        <ul className="mt-8 grid gap-0 border-y border-border md:grid-cols-3">
                            {relatedProjects.map((relatedProject) => (
                                <li key={relatedProject.slug} className="border-b border-border p-4 md:border-b-0 md:border-r last:border-0">
                                    <Link href={`/work/${relatedProject.slug}`} className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                                        <span className="label">{relatedProject.category}</span>
                                        <span className="mt-2 block font-display text-xl font-bold group-hover:text-muted-foreground">{relatedProject.title}</span>
                                        <span className="mt-2 block text-sm leading-relaxed text-muted-foreground">{relatedProject.summary}</span>
                                        <span className="mt-4 inline-block border-b border-accent pb-0.5 font-mono text-xs">View case study</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>
            )}
        </Page>
    );
}
