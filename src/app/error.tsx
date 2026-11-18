"use client";

import Link from "next/link";
import { SiteNav } from "@/components/site-nav";

export default function ErrorPage({ retry }: { retry: () => void }) {
    return <>
        <SiteNav />
        <main className="shell py-16">
            <h1 className="fluid-section font-bold">This page is temporarily unavailable.</h1>
            <p className="mt-4 text-muted-foreground">Please try again in a moment, or explore another page.</p>
            <div className="mt-6 flex flex-wrap gap-4">
                <button type="button" onClick={retry} className="edge bg-accent px-4 py-3 text-accent-foreground">Try again</button>
                <Link href="/" className="edge px-4 py-3">Return home</Link>
            </div>
        </main>
    </>;
}
