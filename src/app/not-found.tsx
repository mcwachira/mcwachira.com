import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/page-layout";

export const metadata: Metadata = {
    title: "Page not found",
    alternates: { canonical: null },
    openGraph: null,
    twitter: null,
};

export default function NotFound() {
    return <Page><section className="shell py-16">
        <p className="label">404 / Page not found</p>
        <h1 className="fluid-section mt-4 font-bold">That page is not here.</h1>
        <p className="mt-4 text-muted-foreground">The link may have changed, or the content is no longer published.</p>
        <Link href="/" className="edge mt-6 inline-block px-4 py-3">Return home</Link>
    </section></Page>;
}
