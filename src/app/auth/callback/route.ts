import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/integrations/supabase/server";
import { getAuthCallbackDestination } from "../recovery";

export async function GET(request: NextRequest) {
    const code = request.nextUrl.searchParams.get("code");
    if (code) {
        try {
            const supabase = await createClient();
            const { error } = await supabase.auth.exchangeCodeForSession(code);
            if (!error) {
                const destination = getAuthCallbackDestination(
                    request.nextUrl.searchParams.get("next"),
                );
                return NextResponse.redirect(new URL(destination, request.url));
            }
        } catch {
            console.error("Authentication callback is unavailable.");
        }
    }
    return NextResponse.redirect(new URL("/auth?error=callback", request.url));
}
