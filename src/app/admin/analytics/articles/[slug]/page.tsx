import { AnalyticsContentDetail } from "@/app/admin/analytics/detail-page";

export default async function ArticleAnalyticsPage({ params, searchParams }: {
    params: Promise<{ slug: string }>;
    searchParams: Promise<{ range?: string; group?: string; from?: string; to?: string }>;
}) {
    const { slug } = await params;
    return <AnalyticsContentDetail contentType="article" slug={slug} searchParams={searchParams} />;
}
