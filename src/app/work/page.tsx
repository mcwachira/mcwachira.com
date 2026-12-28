import type { Metadata } from "next";

import { Page } from "@/components/page-layout";
import { StructuredData } from "@/components/structured-data";
import { listProjects } from "@/lib/content.functions";
import { toBuild, toCaseStudy } from "@/lib/content";
import { entityGraph, webPageEntity, SITE_ORIGIN } from "@/lib/seo/structured-data";
import ProjectsBrowser from "./projects-browser";

export const metadata: Metadata = {
    title: "Work",
    description:
        "Professional case studies in CRM architecture and business systems, plus engineering work built in public on GitHub.",
    alternates: {
        canonical: "https://www.mcwachira.com/work",
    },
    openGraph: {
        title: "Software Engineering and Automation Work",
        description:
            "Professional case studies in CRM architecture and business systems, plus engineering work built in public on GitHub.",
        type: "website",
        url: "https://www.mcwachira.com/work",
    },
    twitter: {
        card: "summary_large_image",
        title: "Software Engineering and Automation Work",
        description: "Professional case studies in CRM architecture and business systems, plus engineering work built in public on GitHub.",
    },
};

export default async function ProjectsPage() {
    const rows = await listProjects();

    const cases = rows
        .filter((row) => row.kind === "case-study")
        .map(toCaseStudy);

    const builds = rows
        .filter((row) => row.kind === "engineering")
        .map(toBuild);

    return (
        <Page>
            <StructuredData data={entityGraph(webPageEntity(`${SITE_ORIGIN}/work`, "Engineering Work"))} />
            <section className="border-b border-border">
                <div className="shell grid12 py-12 md:py-16">
                    <div className="col-span-2 md:col-span-6 lg:col-span-8">
                        <p className="label">01 / Work</p>
                        <h1 className="fluid-display mt-4 font-bold">
                            Work
                        </h1>
                    </div>

                    <p className="col-span-2 mt-4 text-sm leading-relaxed text-muted-foreground md:col-span-6 lg:col-span-4 lg:mt-0 lg:self-end">
                        This page separates completed client work from
                        independent projects. Each entry shows its status.
                    </p>
                </div>
            </section>

            <ProjectsBrowser cases={cases} builds={builds} />
        </Page>
    );
}
