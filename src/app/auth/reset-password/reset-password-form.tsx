"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/integrations/supabase/client";

export default function ResetPasswordForm() {
    const router = useRouter();
    const [ready, setReady] = useState(false);
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [hasRecoverySession, setHasRecoverySession] = useState(false);

    useEffect(() => {
        let active = true;
        void supabase.auth.getSession().then(({ data, error }) => {
            if (!active) return;
            setHasRecoverySession(!error && Boolean(data.session));
            setReady(true);
        }).catch(() => {
            if (!active) return;
            setHasRecoverySession(false);
            setReady(true);
        });
        return () => { active = false; };
    }, []);

    async function submit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy || !hasRecoverySession) return;
        setBusy(true);
        setMessage(null);
        try {
            const { error } = await supabase.auth.updateUser({ password });
            if (error) {
                setMessage("This reset link may have expired. Request a new link and try again.");
                setBusy(false);
                return;
            }
            await supabase.auth.signOut({ scope: "local" });
            router.replace("/auth?password=updated");
        } catch {
            setMessage("This reset link may have expired. Request a new link and try again.");
            setBusy(false);
        }
    }

    return (
        <main className="rule-field flex min-h-screen items-center justify-center px-4">
            <div className="edge shadow-hard w-full max-w-sm bg-background p-6">
                <p className="label">CW / Admin</p>
                <h1 className="mt-2 font-display text-3xl font-bold">Set a new password</h1>
                {!ready ? (
                    <p className="mt-4 text-sm text-muted-foreground" role="status">Checking reset link…</p>
                ) : !hasRecoverySession ? (
                    <div className="mt-4 space-y-4">
                        <p className="text-sm text-muted-foreground">This password reset link is invalid or has expired. Request a new link to continue.</p>
                        <Link href="/auth" className="label inline-block border-b border-accent pb-0.5 text-foreground">Return to sign in</Link>
                    </div>
                ) : (
                    <form onSubmit={submit} className="mt-5 space-y-3">
                        <label className="block">
                            <span className="label">New password</span>
                            <input
                                type="password"
                                required
                                minLength={8}
                                autoComplete="new-password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                className="edge mt-1 w-full bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                        </label>
                        <button type="submit" disabled={busy} className="press edge w-full bg-foreground px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em] text-background disabled:opacity-60">
                            {busy ? "Updating…" : "Update password"}
                        </button>
                    </form>
                )}
                {message && <p role="alert" className="mt-3 text-sm text-destructive">{message}</p>}
            </div>
        </main>
    );
}
