import "server-only";

import { createClient } from "./server";
import { redirect } from "next/navigation";

/** Protect each read and mutation; layouts alone do not protect nested renders. */
export async function getAdminClient(redirectUnauthenticated = false) {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
        if (redirectUnauthenticated) redirect("/auth");
        throw new Error("Authentication required.");
    }

    const { data: isAdmin, error: roleError } = await supabase.rpc("has_role", {
        _user_id: user.id,
        _role: "admin",
    });
    if (roleError || isAdmin !== true) throw new Error("Administrator access required.");
    return supabase;
}
