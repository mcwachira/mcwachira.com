import { notFound } from "next/navigation";
import { getAdminClient } from "@/integrations/supabase/admin";
import ProjectEditor from "../project-editor";
import { getProjectVerification } from "@/lib/project-data";

type Props = {
    params: Promise<{ id: string }>;
};

export default async function AdminProjectPage({ params }: Props) {
    const { id } = await params;
    const supabase = await getAdminClient(true);

    // The editor handles new projects without a database lookup.
    if (id === "new") {
        return <ProjectEditor slug="new" initialProject={null} />;
    }

    const { data: project, error } = await supabase
        .from("projects")
        .select("*")
        .eq("slug", id)
        .maybeSingle();

    if (error) {
        throw new Error(`Could not load project: ${error.message}`);
    }

    if (!project) {
        notFound();
    }

    return (
        <ProjectEditor
            slug={project.slug}
            initialProject={{
                slug: project.slug,
                title: project.title,
                kind: project.kind,
                state: project.state,
                verification: getProjectVerification(project.data),
                featured: project.featured,
                featured_order: project.featured_order ?? 0,
                current_build: project.current_build,
                sort_order: project.sort_order,
                data: project.data ?? {},
            }}
        />
    );
}
