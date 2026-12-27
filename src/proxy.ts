import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/integrations/supabase/types";

// Persist refreshed sessions before Server Components read them.
export async function proxy(request: NextRequest) {
    let response = NextResponse.next({ request });
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return response;

    // The modern publishable key is opaque rather than a JWT. Remove only
    // the SDK's key-as-Bearer fallback while retaining a real session token.
    const publicKeyFetch: typeof fetch = (input, init) => {
        const headers = new Headers(
            typeof Request !== "undefined" && input instanceof Request
                ? input.headers
                : undefined,
        );
        if (init?.headers) {
            new Headers(init.headers).forEach((value, name) => headers.set(name, value));
        }
        if (
            key.startsWith("sb_publishable_") &&
            headers.get("Authorization") === `Bearer ${key}`
        ) {
            headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
    };

    const supabase = createServerClient<Database>(url, key, {
        global: { fetch: publicKeyFetch },
        cookies: {
            getAll: () => request.cookies.getAll(),
            setAll(cookies, headers) {
                cookies.forEach(({ name, value }) => request.cookies.set(name, value));
                response = NextResponse.next({ request });
                cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
                Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
            },
        },
    });
    const { data } = await supabase.auth.getClaims();
    if (request.nextUrl.pathname.startsWith("/admin") && !data?.claims?.sub) {
        const signIn = new URL("/auth", request.url);
        signIn.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
        const redirect = NextResponse.redirect(signIn);
        redirect.headers.set("Cache-Control", "private, no-store");
        return redirect;
    }
    response.headers.set("Cache-Control", "private, no-store");
    return response;
}

export const config = { matcher: ["/admin/:path*", "/auth/:path*"] };
