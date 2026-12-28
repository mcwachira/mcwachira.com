import { connection } from "next/server";

export async function GET() {
    await connection();
    const enabled = process.env.INDEXNOW_ENABLED === "true";
    const key = process.env.INDEXNOW_KEY;
    if (!enabled || !key || !/^[A-Za-z0-9-]{8,128}$/.test(key)) {
        return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    return new Response(key, {
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
}
