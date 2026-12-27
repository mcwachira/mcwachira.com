import "server-only";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

function createSecretKeyFetch(secretKey: string): typeof fetch {
    return (input, init) => {
        const headers = new Headers(
            typeof Request !== "undefined" && input instanceof Request
                ? input.headers
                : undefined,
        );

        if (init?.headers) {
            new Headers(init.headers).forEach((value, key) => {
                headers.set(key, value);
            });
        }

        // A Supabase secret API key is opaque, not a JWT. It must only be sent
        // as `apikey`; never forward a user session or the SDK's key-as-Bearer.
        headers.delete("Authorization");
        headers.delete("Cookie");
        headers.set("apikey", secretKey);

        return fetch(input, { ...init, headers });
    };
}

export function createPrivilegedClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;

    if (!url || !secretKey) {
        const missing = [
            ...(!url ? ["NEXT_PUBLIC_SUPABASE_URL"] : []),
            ...(!secretKey ? ["SUPABASE_SECRET_KEY"] : []),
        ];
        throw new Error(`Missing Supabase environment variable(s): ${missing.join(", ")}`);
    }
    if (!secretKey.startsWith("sb_secret_")) {
        throw new Error("SUPABASE_SECRET_KEY must be a modern Supabase secret API key (sb_secret_...).");
    }

    // This plain supabase-js client has no SSR cookie adapter, and session
    // persistence/refresh is disabled. The fetch boundary strips every
    // Authorization header, so it cannot inherit a request user's session.
    return createSupabaseClient<Database>(url, secretKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
            detectSessionInUrl: false,
        },
        global: { fetch: createSecretKeyFetch(secretKey) },
    });
}
