"use client";

import { useEffect, useState } from "react";
import type { ArticleHeading } from "@/lib/writing/article-headings";

interface ArticleTableOfContentsProps {
    headings: ArticleHeading[];
}

export function ArticleTableOfContents({ headings }: ArticleTableOfContentsProps) {
    const [activeId, setActiveId] = useState(headings[0]?.id ?? "");
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        const elements = headings.map(({ id }) => document.getElementById(id)).filter((element): element is HTMLElement => element instanceof HTMLElement);
        if (!elements.length) return;

        let frame = 0;
        const updateActiveHeading = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const passed = elements.filter((element) => element.getBoundingClientRect().top <= 160);
                setActiveId((passed.at(-1) ?? elements[0]).id);
            });
        };

        updateActiveHeading();
        window.addEventListener("scroll", updateActiveHeading, { passive: true });
        window.addEventListener("resize", updateActiveHeading);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("scroll", updateActiveHeading);
            window.removeEventListener("resize", updateActiveHeading);
        };
    }, [headings]);

    return (
        <div className="min-w-0">
            <button
                type="button"
                className="flex min-h-10 w-full items-center justify-between border-y border-rule py-2 text-left text-sm font-medium text-foreground lg:hidden"
                aria-expanded={expanded}
                aria-controls="article-contents-list"
                onClick={() => setExpanded((current) => !current)}
            >
                <span>On this page</span>
                <span aria-hidden="true">{expanded ? "−" : "+"}</span>
            </button>
            <nav
                id="article-contents-list"
                aria-label="On this page"
                className={`${expanded ? "block" : "hidden"} max-h-[calc(100vh-7rem)] overflow-y-auto py-3 lg:block lg:max-h-[calc(100vh-7rem)] lg:border-l lg:border-rule lg:py-1 lg:pl-4`}
            >
                <p className="mb-3 hidden text-sm font-medium text-foreground lg:block">On this page</p>
                <ol className="space-y-2">
                    {headings.map((heading) => (
                        <li key={heading.id} className={heading.level > 2 ? "pl-3" : undefined}>
                            <a
                                href={`#${heading.id}`}
                                aria-current={activeId === heading.id ? "location" : undefined}
                                onClick={() => setExpanded(false)}
                                className="block border-l-2 border-transparent py-0.5 pl-2 text-sm leading-snug text-muted-foreground transition-colors hover:text-foreground aria-[current=location]:border-accent aria-[current=location]:text-foreground"
                            >
                                {heading.title}
                            </a>
                        </li>
                    ))}
                </ol>
            </nav>
        </div>
    );
}
