import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { createClient } from "@/integrations/supabase/server";
import { Toaster } from "@/components/ui/toast";
import { signOutAdmin } from "./actions";

export const metadata = {
    title: "Administration",
    robots: { index: false, follow: false },
    alternates: { canonical: null },
};

const navigation = [
    { label: "Overview", href: "/admin" },
    { label: "Analytics", href: "/admin/analytics" },
    { label: "Projects", href: "/admin/projects" },
    { label: "Writing", href: "/admin/posts" },
    { label: "Messages", href: "/admin/messages" },
    { label: "Settings", href: "/admin/settings" },
];

async function AdminContent({
                                children,
                            }: Readonly<{
    children: React.ReactNode;
}>) {
    const supabase = await createClient();

    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
        redirect("/auth");
    }

    const { data: isAdmin, error: roleError } = await supabase.rpc(
        "has_role",
        {
            _user_id: user.id,
            _role: "admin",
        },
    );

    if (roleError) {
        throw new Error(
            `Could not verify administrator access: ${roleError.message}`,
        );
    }

    let unreadMessages = 0;
    if (isAdmin) {
        const { count, error: messageCountError } = await supabase
            .from("contact_messages")
            .select("id", { count: "exact", head: true })
            .eq("status", "new");
        if (!messageCountError) unreadMessages = count ?? 0;
    }

    return (
        <div className="min-h-screen bg-background text-foreground">
            <header className="border-b">
                <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
                    <div>
                        <Link
                            href="/admin"
                            className="text-lg font-semibold tracking-tight"
                        >
                            Admin
                        </Link>

                        <p className="text-sm text-muted-foreground">
                            Content management
                        </p>
                    </div>

                    <div className="flex items-center gap-4">
                        <span className="hidden text-sm text-muted-foreground sm:inline">
                            {user.email}
                        </span>

                        <form action={signOutAdmin}>
                            <button
                                type="submit"
                                className="rounded-md border px-3 py-2 text-sm transition-colors hover:bg-muted"
                            >
                                Sign out
                            </button>
                        </form>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl px-6 py-6">
                <nav
                    aria-label="Admin navigation"
                    className="mb-8 flex flex-wrap gap-2 border-b pb-4"
                >
                            {navigation.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                                    {item.label}
                                    {item.href === "/admin/messages" && unreadMessages > 0 && (
                                        <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 py-0.5 text-xs font-semibold text-accent-foreground" aria-label={`${unreadMessages} unread messages`}>
                                            {unreadMessages > 99 ? "99+" : unreadMessages}
                                        </span>
                                    )}
                        </Link>
                    ))}
                </nav>

                {!isAdmin ? (
                    <div className="rounded-lg border p-8">
                        <h1 className="text-lg font-semibold">No access</h1>

                        <p className="mt-2 text-sm text-muted-foreground">
                            This account cannot manage content.
                        </p>
                    </div>
                ) : (
                    children
                )}
            </main>
        </div>
    );
}

function AdminFallback() {
    return (
        <div className="min-h-screen bg-background text-foreground">
            <div className="mx-auto max-w-7xl px-6 py-6">
                <p className="text-sm text-muted-foreground">
                    Loading administration...
                </p>
            </div>
        </div>
    );
}

export default function AdminLayout({
                                        children,
                                    }: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <>
            <Suspense fallback={<AdminFallback />}>
                <AdminContent>{children}</AdminContent>
            </Suspense>
            <Toaster />
        </>
    );
}
