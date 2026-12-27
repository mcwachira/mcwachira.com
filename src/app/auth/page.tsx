import type { Metadata } from "next";
import { Suspense } from "react";

import AuthForm from "./auth-form";
import { getAdminReturnDestination } from "./recovery";

export const metadata: Metadata = {
    title: "Sign in",
    alternates: { canonical: null },
    description: "Private sign-in for managing the portfolio content.",
    robots: {
        index: false,
        follow: false,
    },
    openGraph: {
        title: "Sign in — Charles Wachira",
        description: "Private sign-in for managing the portfolio content.",
    },
};

async function AuthContent({ searchParams }: { searchParams: Promise<{ error?: string; password?: string; next?: string }> }) {
    const query = await searchParams;
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
        return <main className="shell py-16"><h1 className="fluid-section font-bold">Sign-in is currently unavailable.</h1><p className="mt-4">Please contact the site owner.</p></main>;
    }
    return <AuthForm callbackError={query.error === "callback"} passwordUpdated={query.password === "updated"} returnTo={getAdminReturnDestination(query.next ?? null)} />;
}

export default function AuthPage({ searchParams }: { searchParams: Promise<{ error?: string; password?: string; next?: string }> }) {
    return <Suspense fallback={<main className="shell py-16" role="status">Loading sign-in…</main>}><AuthContent searchParams={searchParams} /></Suspense>;
}
