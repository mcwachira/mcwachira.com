export function getPasswordRecoveryRedirectUrl(origin: string): string {
    const callback = new URL("/auth/callback", origin);
    callback.searchParams.set("next", "/auth/reset-password");
    return callback.toString();
}

const messageIdPattern = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export function getAdminReturnDestination(next: string | null): string {
    const match = next?.match(/^\/admin\/messages\?message=([\da-f-]{36})$/i);
    return match && messageIdPattern.test(match[1])
        ? `/admin/messages?message=${match[1]}`
        : "/admin";
}

export function getAuthCallbackDestination(next: string | null): string {
    return next === "/auth/reset-password" ? next : getAdminReturnDestination(next);
}
