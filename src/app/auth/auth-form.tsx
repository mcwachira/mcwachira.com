
"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";

import { supabase } from "@/integrations/supabase/client";
import { getPasswordRecoveryRedirectUrl } from "./recovery";

export default function AuthForm({ callbackError = false, passwordUpdated = false, returnTo = "/admin" }: { callbackError?: boolean; passwordUpdated?: boolean; returnTo?: string }) {
    const router = useRouter();

    const [mode, setMode] = useState<"in" | "recover">("in");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<string | null>(callbackError ? "Sign-in could not be completed. Please try signing in again." : passwordUpdated ? "Your password has been updated. Sign in with your new password." : null);

    useEffect(() => {
        let active = true;

        async function checkSession() {
            const { data, error } = await supabase.auth.getSession();

            if (active && !error && data.session) {
                router.replace(returnTo);
            }
        }

        void checkSession();

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session) {
                router.replace(returnTo);
            }
        });

        return () => {
            active = false;
            subscription.unsubscribe();
        };
    }, [router, returnTo]);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;

        setBusy(true);
        setMsg(null);

        try {
            if (mode === "recover") {
                await supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: getPasswordRecoveryRedirectUrl(window.location.origin),
                });
                // Keep the response identical for known and unknown email addresses.
                setMsg("If an account exists for that email, a password reset link will arrive shortly.");
                return;
            }

            const result = await supabase.auth.signInWithPassword({
                email,
                password,
            });

            if (result.error) {
                setMsg(result.error.message);
                return;
            }

        } catch (error) {
            setMsg(mode === "recover"
                ? "If an account exists for that email, a password reset link will arrive shortly."
                : error instanceof Error
                    ? error.message
                    : "Something went wrong. Please try again.");
        } finally {
            setBusy(false);
        }
    }

    async function google() {
        setBusy(true);
        setMsg(null);

        try {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: "google",
                options: {
                    redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(returnTo)}`,
                },
            });

            if (error) {
                setMsg(error.message);
                setBusy(false);
            }
        } catch (error) {
            setMsg(
                error instanceof Error
                    ? error.message
                    : "Google sign-in could not be started.",
            );
            setBusy(false);
        }
    }

    return (
        <main className="rule-field flex min-h-screen items-center justify-center px-4">
            <div className="edge shadow-hard w-full max-w-sm bg-background p-6">
                <p className="label">CW / Admin</p>

                <h1 className="mt-2 font-display text-3xl font-bold">
                        {mode === "in" ? "Sign in" : "Reset password"}
                </h1>

                <p className="mt-2 text-sm text-muted-foreground">
                    Content management for this site. Owner access only.
                </p>

                {mode !== "recover" && <button
                    type="button"
                    onClick={google}
                    disabled={busy}
                    className="press edge mt-6 w-full px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em] disabled:opacity-60"
                >
                    Continue with Google
                </button>}

                {mode !== "recover" && <p className="label my-4 text-center">or</p>}

                <form onSubmit={submit} className="space-y-3">
                    <label className="block">
                        <span className="label">Email</span>
                        <input
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(event) =>
                                setEmail(event.target.value)
                            }
                            className="edge mt-1 w-full bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                    </label>

                    {mode !== "recover" && <label className="block">
                        <span className="label">Password</span>
                        <input
                                type="password"
                                required
                                minLength={8}
                                autoComplete="current-password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                className="edge mt-1 w-full bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                    </label>}

                    <button
                        type="submit"
                        disabled={busy}
                        className="press edge w-full bg-foreground px-4 py-2.5 font-mono text-xs uppercase tracking-[0.14em] text-background disabled:opacity-60"
                    >
                        {busy
                            ? "Working..."
                            : mode === "recover"
                                ? "Send reset link"
                            : "Sign in"}
                    </button>
                </form>

                {msg && (
                    <p
                        role="status"
                        aria-live="polite"
                        className="mt-3 text-sm text-destructive"
                    >
                        {msg}
                    </p>
                )}

                <p className="label mt-5 text-muted-foreground">Administrator accounts are provisioned by the site owner. Self-registration is disabled.</p>
                {mode === "in" && <button
                    type="button"
                    onClick={() => { setMode("recover"); setMsg(null); }}
                    className="label mt-4 block border-b border-accent pb-0.5 text-foreground"
                >
                    Forgot password?
                </button>}
                {mode === "recover" && <button
                    type="button"
                    onClick={() => { setMode("in"); setMsg(null); }}
                    className="label mt-4 block border-b border-accent pb-0.5 text-foreground"
                >
                    Back to sign in
                </button>}
            </div>
        </main>
    );
}
