"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { cookies, headers } from "next/headers";
import { createClient } from "@/integrations/supabase/server";
import { consumeRateLimit } from "@/lib/rate-limit";

type ContactInput = {
    name: string; email: string; message: string; website?: string;
    csrfToken?: string; submissionId: string;
};
type FieldErrors = { name?: string; email?: string; message?: string };
type ContactResult = { ok: true; emailSent: boolean } | { ok: false; message: string; fieldErrors?: FieldErrors };
const CSRF_COOKIE_NAME = "csrf_token";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function getContactCsrfToken(): Promise<string> {
    const store = await cookies();
    const current = store.get(CSRF_COOKIE_NAME)?.value;
    if (current && /^[\da-f-]{36}$/i.test(current)) return current;
    const token = crypto.randomUUID();
    store.set(CSRF_COOKIE_NAME, token, {
        httpOnly: true, secure: process.env.NODE_ENV === "production",
        sameSite: "strict", maxAge: 86400, path: "/",
    });
    return token;
}

export async function submitContactMessage(input: ContactInput): Promise<ContactResult> {
    try {
        const store = await cookies();
        const token = store.get(CSRF_COOKIE_NAME)?.value;
        const submitted = input?.csrfToken;
        if (!token || typeof submitted !== "string" || Buffer.byteLength(submitted) !== Buffer.byteLength(token)
            || !timingSafeEqual(Buffer.from(submitted), Buffer.from(token))) {
            return { ok: false, message: "Invalid request. Please refresh the page and try again." };
        }
        const name = typeof input.name === "string" ? input.name.trim() : "";
        const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
        const message = typeof input.message === "string" ? input.message.trim() : "";
        const fieldErrors: FieldErrors = {};
        if (!name || name.length > 120) fieldErrors.name = "Please provide a name of up to 120 characters.";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) fieldErrors.email = "Please provide a valid email address.";
        if (message.length < 20 || message.length > 10000) fieldErrors.message = "Your message must be between 20 and 10,000 characters.";
        if (Object.keys(fieldErrors).length) return { ok: false, message: "Please correct the highlighted fields.", fieldErrors };
        if (input.website) return { ok: true, emailSent: false };
        if (typeof input.submissionId !== "string" || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(input.submissionId)) {
            return { ok: false, message: "Please refresh the page and try again." };
        }
        const requestHeaders = await headers();
        const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || token;
        const limits = [consumeRateLimit(`contact-ip:${hash(ip)}`, 20, 3600000), consumeRateLimit(`contact-email:${hash(email)}`, 5, 3600000)];
        const blocked = limits.find(limit => !limit.allowed);
        if (blocked) return { ok: false, message: `Too many submissions. Please try again in ${Math.ceil(blocked.retryAfter / 60)} minutes.` };

        // Stable per visitor and attempt: retries cannot create another database row.
        const digest = hash(JSON.stringify([token, input.submissionId, name, email, message]));
        const id = `${digest.slice(0,8)}-${digest.slice(8,12)}-4${digest.slice(13,16)}-a${digest.slice(17,20)}-${digest.slice(20,32)}`;
        const supabase = await createClient();
        // Do not SELECT the private inbox as an anonymous visitor.
        const { error } = await supabase.from("contact_messages").insert({ id, name, email, message, status: "new" });
        if (error) {
            if (error.code === "23505" && /\(id\)/.test(error.details ?? "")) return { ok: true, emailSent: false };
            console.error("Contact message could not be stored:", error.code);
            return { ok: false, message: "Your message could not be saved. Please try again, or contact me by email." };
        }
        const apiKey = process.env.RESEND_API_KEY;
        const recipient = process.env.CONTACT_NOTIFICATION_EMAIL;
        const from = process.env.RESEND_FROM_EMAIL;
        if (!apiKey || !recipient || !from) return { ok: true, emailSent: false };
        try {
            const { error: emailError } = await new Resend(apiKey).emails.send({
                from, to: recipient, replyTo: email, subject: `New website enquiry from ${name.replace(/[\r\n]/g, " ")}`,
                text: `New contact form submission\n\nName: ${name}\nEmail: ${email}\n\nMessage:\n${message}\n\nMessage ID: ${id}`,
            });
            if (emailError) console.error("Contact notification could not be delivered.");
            return { ok: true, emailSent: !emailError };
        } catch {
            console.error("Contact notification service is unavailable.");
            return { ok: true, emailSent: false };
        }
    } catch {
        console.error("Contact submission service is unavailable.");
        return { ok: false, message: "Your message could not be sent. Please try again, or contact me by email." };
    }
}
