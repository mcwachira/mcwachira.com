
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { nav, profile } from "@/data/site";
import { ThemeToggle } from "@/components/theme";

export function SiteNav() {
    const pathname = usePathname();

    // A route change resets the disclosure, including browser back/forward.
    return <Navigation key={pathname} pathname={pathname} />;
}

function Navigation({ pathname }: { pathname: string }) {
    const [open, setOpen] = useState(false);

    const headerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const closeMenu = useCallback((restoreFocus = false) => {
        setOpen(false);

        if (restoreFocus) {
            requestAnimationFrame(() => triggerRef.current?.focus());
        }
    }, []);

    // Handle mobile menu focus, scrolling and keyboard navigation.
    useEffect(() => {
        if (!open) return;

        const previousOverflow = document.body.style.overflow;
        const previousRootOverflow = document.documentElement.style.overflow;

        document.body.style.overflow = "hidden";
        document.documentElement.style.overflow = "hidden";

        const getFocusableElements = () => {
            return Array.from(
                headerRef.current?.querySelectorAll<HTMLElement>(
                    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
                ) ?? []
            ).filter((element) => element.getClientRects().length > 0);
        };

        const focusFrame = requestAnimationFrame(() => {
            menuRef.current?.querySelector<HTMLElement>('a[href]')?.focus();
        });

        const desktop = window.matchMedia("(min-width: 64rem)");
        const handleBreakpoint = () => {
            if (desktop.matches) closeMenu();
        };
        desktop.addEventListener("change", handleBreakpoint);

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                closeMenu(true);
                return;
            }

            if (event.key !== "Tab") return;

            const focusable = getFocusableElements();

            if (!focusable.length) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (
                !event.shiftKey &&
                document.activeElement === last
            ) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            document.documentElement.style.overflow = previousRootOverflow;
            cancelAnimationFrame(focusFrame);
            desktop.removeEventListener("change", handleBreakpoint);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open, closeMenu]);

    const isActive = (to: string) =>
        to === "/"
            ? pathname === "/"
            : pathname === to || pathname.startsWith(`${to}/`);

    return (
        <div
            ref={headerRef}
            data-site-navigation
            role={open ? "dialog" : undefined}
            aria-modal={open ? true : undefined}
            aria-label={open ? "Site navigation" : undefined}
            className="sticky top-0 z-50"
        >
            <header className="border-b border-border bg-background shadow-sm supports-backdrop-filter:bg-background/95 supports-backdrop-filter:backdrop-blur-md">
            <div className="shell flex h-14 items-center justify-between gap-3">
                <Link
                    href="/"
                    onClick={() => closeMenu(pathname === "/")}
                    className="group flex min-w-0 items-baseline gap-2"
                >
                    <span className="truncate font-display text-base font-bold tracking-tight">
                        {profile.name}
                    </span>
                    <span className="label hidden lg:inline">
                        Software Engineer
                    </span>
                    <span className="sr-only"> home</span>
                </Link>

                {/* Desktop navigation */}
                <nav
                    aria-label="Primary"
                    className="hidden items-center gap-5 lg:flex"
                >
                    {nav.map((item) => {
                        const active = isActive(item.to);

                        return (
                            <Link
                                key={item.to}
                                href={item.to}
                                aria-current={active ? "page" : undefined}
                                className="relative rounded-sm py-2 font-mono text-xs uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-foreground focus-visible:text-foreground aria-[current=page]:text-foreground"
                            >
                                {item.label}
                                <span
                                    className={`absolute inset-x-0 -bottom-px h-px bg-accent transition-transform ${
                                        active ? "scale-x-100" : "scale-x-0"
                                    }`}
                                />
                            </Link>
                        );
                    })}

                    <ThemeToggle />
                </nav>

                {/* Mobile controls */}
                <div className="flex shrink-0 items-center gap-2 lg:hidden">
                    <ThemeToggle />

                    <button
                        ref={triggerRef}
                        type="button"
                        onClick={() => setOpen((previous) => !previous)}
                        aria-expanded={open}
                        aria-controls="mobile-menu"
                        aria-label={
                            open
                                ? "Close navigation menu"
                                : "Open navigation menu"
                        }
                        className="edge min-h-10 px-3 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {open ? "Close" : "Menu"}
                    </button>
                </div>
            </div>

            </header>
            {/* Keep the fixed panel outside the header's backdrop-filter containing block. */}
            {open && (
                <div
                    ref={menuRef}
                    id="mobile-menu"
                    className="fixed inset-x-0 bottom-0 top-14 z-50 overflow-y-auto border-t border-border bg-background shadow-lg lg:hidden"
                >
                    <nav
                        aria-label="Mobile"
                        className="flex min-h-full flex-col px-4"
                    >
                        <Link
                            href="/"
                            onClick={() => closeMenu(pathname === "/")}
                            aria-current={
                                pathname === "/" ? "page" : undefined
                            }
                            className="hairline flex min-h-16 items-center justify-between gap-3 py-4 font-display text-2xl font-bold aria-[current=page]:bg-muted focus-visible:outline-offset-[-2px]"
                        >
                            Home
                            <span className="label">00</span>
                        </Link>

                        {nav.map((item, index) => (
                            <Link
                                key={item.to}
                                href={item.to}
                                onClick={() => closeMenu(pathname === item.to)}
                                aria-current={
                                    isActive(item.to) ? "page" : undefined
                                }
                                className="hairline flex min-h-16 items-center justify-between gap-3 py-4 font-display text-2xl font-bold aria-[current=page]:bg-muted focus-visible:outline-offset-[-2px]"
                            >
                                {item.label}
                                <span className="label">
                                    {String(index + 1).padStart(2, "0")}
                                </span>
                            </Link>
                        ))}

                        <div className="hairline mt-auto space-y-1 py-6">
                            <p className="label">{profile.location}</p>

                            <a
                                href={`mailto:${profile.email}`}
                                className="block break-all py-2 font-mono text-sm underline underline-offset-4"
                            >
                                {profile.email}
                            </a>
                        </div>
                    </nav>
                </div>
            )}
        </div>
    );
}
