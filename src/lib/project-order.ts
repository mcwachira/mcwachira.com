export function sortEngineeringProjects<T extends { slug: string; featuredOrder: number }>(
    projects: readonly T[],
): T[] {
    return [...projects].sort((a, b) => a.featuredOrder - b.featuredOrder || a.slug.localeCompare(b.slug));
}
